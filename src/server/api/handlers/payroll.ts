import { ORPCError } from '@orpc/server';
import { jalaliMonthLabel } from '@/lib/purchases/jalali-months';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import {
  banks,
  employees,
  invoices,
  payslipLineInvoices,
  payslipLines,
  payslipPayments,
  payslips,
} from '@/server/db/schema';
import {
  assertKnownCosts,
  comparePayslipWithPreview,
  employeesInPeriod,
  finalizePayslip,
  generatePayslipDraft,
  listUnassignedPaidInvoices,
  payPayslip,
  payPayslipBatch,
  payPeriodFor,
  previewPayslip,
  recalculatePayslip,
  reopenPayslips,
  updatePayslipAdjustments,
  voidPayslip,
  voidPayslipPayment,
} from '@/server/services/payroll';

async function loadSavedLineInvoicesBySlip(payslipIds: number[]) {
  const bySlip = new Map<number, { invoiceId: number; profit: number; shareBp: number }[]>();
  if (!payslipIds.length) return bySlip;
  const rows = await db
    .select({
      payslipId: payslipLines.payslipId,
      invoiceId: payslipLineInvoices.invoiceId,
      profit: payslipLineInvoices.profit,
      shareBp: payslipLineInvoices.shareBp,
    })
    .from(payslipLineInvoices)
    .innerJoin(payslipLines, eq(payslipLines.id, payslipLineInvoices.payslipLineId))
    .where(inArray(payslipLines.payslipId, payslipIds));
  for (const row of rows) {
    const list = bySlip.get(row.payslipId) ?? [];
    list.push({ invoiceId: row.invoiceId, profit: row.profit, shareBp: row.shareBp });
    bySlip.set(row.payslipId, list);
  }
  return bySlip;
}

const id = z.coerce.number().int().min(1);
const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const optionalText = z.string().trim().max(500).nullish();
const requestId = z.string().trim().min(8).max(100);

/** Any day inside the wanted Jalali month. The client sends the day it has selected. */
const anyDay = z.coerce.date();

/** Month overview: every employee who is active or has pay in the month, with a preview or their saved payslip. */
const monthOverview = requirePermission('page:payroll')
  .input(z.object({ day: anyDay }))
  .handler(async ({ input }) => {
    const { periodKey, start, end } = payPeriodFor(input.day);
    const staff = await db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        department: employees.department,
      })
      .from(employees)
      .where(inArray(employees.id, await employeesInPeriod(db, periodKey, start, end)))
      .orderBy(employees.firstName, employees.id);

    const saved = await db
      .select()
      .from(payslips)
      .where(and(eq(payslips.periodKey, periodKey), ne(payslips.status, 'voided')));
    const savedByEmployee = new Map(saved.map((slip) => [slip.employeeId, slip]));

    const activePayments = saved.length
      ? await db
          .select({
            payslipId: payslipPayments.payslipId,
            amount: payslipPayments.amount,
            kind: payslipPayments.kind,
            paidAt: payslipPayments.paidAt,
          })
          .from(payslipPayments)
          .where(
            and(
              inArray(
                payslipPayments.payslipId,
                saved.map((s) => s.id),
              ),
              eq(payslipPayments.status, 'active'),
            ),
          )
          .orderBy(asc(payslipPayments.paidAt), asc(payslipPayments.id))
      : [];

    const statsBySlip = new Map<
      number,
      {
        paidAmount: number;
        bonusPaidAmount: number;
        paymentCount: number;
        salaryPaymentCount: number;
        bonusPaymentCount: number;
        lastPaidAt: Date | null;
      }
    >();
    for (const p of activePayments) {
      const current = statsBySlip.get(p.payslipId) ?? {
        paidAmount: 0,
        bonusPaidAmount: 0,
        paymentCount: 0,
        salaryPaymentCount: 0,
        bonusPaymentCount: 0,
        lastPaidAt: null,
      };
      if (p.kind === 'bonus') {
        current.bonusPaidAmount += p.amount;
        current.bonusPaymentCount += 1;
      } else {
        current.paidAmount += p.amount;
        current.salaryPaymentCount += 1;
      }
      current.paymentCount += 1;
      if (!current.lastPaidAt || p.paidAt.getTime() >= current.lastPaidAt.getTime()) {
        current.lastPaidAt = p.paidAt;
      }
      statsBySlip.set(p.payslipId, current);
    }

    const savedLineInvoicesBySlip = await loadSavedLineInvoicesBySlip(saved.map((s) => s.id));

    const rows = await Promise.all(
      staff.map(async (person) => {
        const preview = await previewPayslip(db, person.id, input.day);
        const slip = savedByEmployee.get(person.id) ?? null;
        const sync = slip
          ? comparePayslipWithPreview(slip, savedLineInvoicesBySlip.get(slip.id) ?? [], preview)
          : null;
        const netAmount = slip?.netAmount ?? preview.netAmount;
        const stats = slip ? statsBySlip.get(slip.id) : undefined;
        const paidAmount = stats?.paidAmount ?? 0;
        const bonusPaidAmount = stats?.bonusPaidAmount ?? 0;
        return {
          employee: person,
          payslipId: slip?.id ?? null,
          status: slip?.status ?? 'none',
          baseSalary: slip?.baseSalary ?? preview.baseSalary,
          commissionTotal: slip?.commissionTotal ?? preview.commission.commissionTotal,
          bonus: slip?.bonus ?? 0,
          deductions: slip?.deductions ?? 0,
          netAmount,
          paidAmount,
          bonusPaidAmount,
          totalPaidAmount: paidAmount + bonusPaidAmount,
          remainingAmount: Math.max(0, netAmount - paidAmount),
          paymentCount: stats?.paymentCount ?? 0,
          salaryPaymentCount: stats?.salaryPaymentCount ?? 0,
          bonusPaymentCount: stats?.bonusPaymentCount ?? 0,
          lastPaidAt: stats?.lastPaidAt ?? null,
          unknownCostCount: preview.commission.unknownCostInvoiceIds.length,
          hasPlan: preview.planId != null,
          isOutdated: sync?.isOutdated ?? false,
          addedInvoiceCount: sync?.addedInvoiceIds.length ?? 0,
          removedInvoiceCount: sync?.removedInvoiceIds.length ?? 0,
          commissionDelta: sync?.commissionDelta ?? 0,
          liveCommissionTotal: preview.commission.commissionTotal,
          liveNetAmount: sync?.liveNetAmount ?? preview.netAmount,
        };
      }),
    );
    const unassigned = await listUnassignedPaidInvoices(db, start, end);
    const outdatedCount = rows.filter((r) => r.isOutdated).length;
    const outdatedFinalizedCount = rows.filter(
      (r) => r.isOutdated && (r.status === 'finalized' || r.status === 'paid'),
    ).length;
    const outdatedPaidCount = rows.filter((r) => r.isOutdated && r.status === 'paid').length;
    return {
      success: true as const,
      periodKey,
      periodStart: start,
      periodEnd: end,
      unassignedCount: unassigned.length,
      outdatedCount,
      outdatedFinalizedCount,
      outdatedPaidCount,
      rows,
    };
  });

/** Paid jobs of the month with no responsible staff member (they earn nobody commission). */
const unassignedInvoices = requirePermission('page:payroll')
  .input(z.object({ day: anyDay }))
  .handler(async ({ input }) => {
    const { start, end } = payPeriodFor(input.day);
    const rows = await listUnassignedPaidInvoices(db, start, end);
    return {
      success: true as const,
      data: rows.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        totalPrice: row.totalPrice,
        deliveryDate: row.deliveryDate,
        customerName: `${row.customerFirstName ?? ''} ${row.customerLastName ?? ''}`.trim() || null,
      })),
    };
  });

/** Creates or refreshes draft payslips for the given employees (default: all active). */
const generateDrafts = requirePermission('api:payroll:pay')
  .input(z.object({ day: anyDay, employeeIds: z.array(id).max(500).optional() }))
  .handler(async ({ input }) => {
    const { periodKey, start, end } = payPeriodFor(input.day);
    const targets = input.employeeIds?.length
      ? input.employeeIds
      : await employeesInPeriod(db, periodKey, start, end);

    const existingSlips = targets.length
      ? await db
          .select()
          .from(payslips)
          .where(
            and(
              inArray(payslips.employeeId, targets),
              eq(payslips.periodKey, periodKey),
              ne(payslips.status, 'voided'),
            ),
          )
      : [];
    const slipByEmployee = new Map(existingSlips.map((s) => [s.employeeId, s]));
    const skippedFinalized = existingSlips.filter((s) => s.status !== 'draft');
    const savedLineInvoicesBySlip = await loadSavedLineInvoicesBySlip(
      skippedFinalized.map((s) => s.id),
    );

    const results: { employeeId: number; ok: boolean; payslipId?: number; message?: string }[] = [];
    let skippedOutdatedCount = 0;
    for (const employeeId of targets) {
      const existing = slipByEmployee.get(employeeId);
      if (existing && existing.status !== 'draft') {
        // Finalized or paid payslips are preserved and safely kept during draft generation,
        // but we report how many of them are behind live paid invoices in the period.
        const preview = await previewPayslip(db, employeeId, existing.periodStart);
        const sync = comparePayslipWithPreview(
          existing,
          savedLineInvoicesBySlip.get(existing.id) ?? [],
          preview,
        );
        if (sync.isOutdated) skippedOutdatedCount++;
        results.push({ employeeId, ok: true, payslipId: existing.id });
        continue;
      }

      try {
        const { payslipId } = await generatePayslipDraft(db, employeeId, input.day);
        results.push({ employeeId, ok: true, payslipId });
      } catch (err) {
        results.push({
          employeeId,
          ok: false,
          message: err instanceof Error ? err.message : 'خطای ناشناخته',
        });
      }
    }
    return { success: true as const, results, skippedOutdatedCount };
  });

const getPayslip = requirePermission('page:payroll')
  .input(z.object({ id }))
  .handler(async ({ input }) => {
    const slip = await db.select().from(payslips).where(eq(payslips.id, input.id)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });

    const employee = await db
      .select()
      .from(employees)
      .where(eq(employees.id, slip.employeeId))
      .get();
    const lines = await db
      .select()
      .from(payslipLines)
      .where(eq(payslipLines.payslipId, slip.id))
      .orderBy(payslipLines.id);
    const lineInvoices = lines.length
      ? await db
          .select({
            payslipLineId: payslipLineInvoices.payslipLineId,
            invoiceId: payslipLineInvoices.invoiceId,
            profit: payslipLineInvoices.profit,
            shareBp: payslipLineInvoices.shareBp,
            type: invoices.type,
            totalPrice: invoices.totalPrice,
            deliveryDate: invoices.deliveryDate,
          })
          .from(payslipLineInvoices)
          .innerJoin(invoices, eq(invoices.id, payslipLineInvoices.invoiceId))
          .where(
            inArray(
              payslipLineInvoices.payslipLineId,
              lines.map((line) => line.id),
            ),
          )
          .orderBy(asc(payslipLineInvoices.invoiceId))
      : [];
    const payments = await db
      .select({
        id: payslipPayments.id,
        amount: payslipPayments.amount,
        kind: payslipPayments.kind,
        method: payslipPayments.method,
        bankId: payslipPayments.bankId,
        bankName: banks.name,
        paidAt: payslipPayments.paidAt,
        reference: payslipPayments.reference,
        notes: payslipPayments.notes,
        status: payslipPayments.status,
        createdAt: payslipPayments.createdAt,
        voidedAt: payslipPayments.voidedAt,
      })
      .from(payslipPayments)
      .leftJoin(banks, eq(banks.id, payslipPayments.bankId))
      .where(eq(payslipPayments.payslipId, slip.id))
      .orderBy(asc(payslipPayments.paidAt), asc(payslipPayments.id));

    const preview =
      slip.status !== 'voided' ? await previewPayslip(db, slip.employeeId, slip.periodStart) : null;
    const sync = preview ? comparePayslipWithPreview(slip, lineInvoices, preview) : null;
    const unknownCostInvoiceIds = preview?.commission.unknownCostInvoiceIds ?? [];

    return {
      success: true as const,
      payslip: slip,
      employee,
      unknownCostInvoiceIds,
      sync,
      lines: lines.map((line) => ({
        ...line,
        invoiceTypes: JSON.parse(line.invoiceTypes) as string[],
        invoices: lineInvoices.filter((row) => row.payslipLineId === line.id),
      })),
      payments,
    };
  });

const updateAdjustments = requirePermission('api:payroll:pay')
  .input(
    z.object({
      id,
      bonus: money,
      bonusNote: optionalText,
      deductions: money,
      deductionNote: optionalText,
    }),
  )
  .handler(async ({ input }) => {
    await updatePayslipAdjustments(db, input.id, input);
    return { success: true as const };
  });

const finalize = requirePermission('api:payroll:pay')
  .input(z.object({ id }))
  .handler(async ({ input, context }) => {
    await finalizePayslip(db, input.id, context.user!.id);
    return { success: true as const };
  });

const saveAndFinalize = requirePermission('api:payroll:pay')
  .input(
    z.object({
      id,
      bonus: money,
      bonusNote: optionalText,
      deductions: money,
      deductionNote: optionalText,
    }),
  )
  .handler(async ({ input, context }) => {
    await updatePayslipAdjustments(db, input.id, input);
    await finalizePayslip(db, input.id, context.user!.id);
    return { success: true as const };
  });

const finalizeAll = requirePermission('api:payroll:pay')
  .input(z.object({ day: anyDay }))
  .handler(async ({ input, context }) => {
    const { periodKey } = payPeriodFor(input.day);
    const drafts = await db
      .select({ id: payslips.id })
      .from(payslips)
      .where(and(eq(payslips.periodKey, periodKey), eq(payslips.status, 'draft')));

    // Check every draft first so one bad payslip doesn't leave the month half finalized
    for (const draft of drafts) {
      const slip = await db.select().from(payslips).where(eq(payslips.id, draft.id)).get();
      if (slip) assertKnownCosts(await previewPayslip(db, slip.employeeId, slip.periodStart));
    }
    const userId = context.user!.id;
    for (const draft of drafts) await finalizePayslip(db, draft.id, userId);
    return { success: true as const, count: drafts.length };
  });

const reopen = requirePermission('api:payroll:void')
  .input(z.object({ id }))
  .handler(async ({ input }) => ({ success: true as const, ...(await reopenPayslips(db, input)) }));

const reopenAll = requirePermission('api:payroll:void')
  .input(z.object({ day: anyDay }))
  .handler(async ({ input }) => ({ success: true as const, ...(await reopenPayslips(db, input)) }));

const recalculate = requirePermission('api:payroll:pay')
  .input(z.object({ id }))
  .handler(async ({ input }) => {
    const result = await recalculatePayslip(db, input.id);
    return { success: true as const, ...result };
  });

const recalculateOutdated = requirePermission('api:payroll:pay')
  .input(z.object({ day: anyDay, includePaid: z.boolean().default(false) }))
  .handler(async ({ input }) => {
    const { periodKey } = payPeriodFor(input.day);
    const candidates = await db
      .select()
      .from(payslips)
      .where(
        and(
          eq(payslips.periodKey, periodKey),
          inArray(
            payslips.status,
            input.includePaid ? ['draft', 'finalized', 'paid'] : ['draft', 'finalized'],
          ),
        ),
      )
      .orderBy(asc(payslips.id));

    const savedLineInvoicesBySlip = await loadSavedLineInvoicesBySlip(candidates.map((s) => s.id));
    const results: {
      payslipId: number;
      employeeId: number;
      ok: boolean;
      status?: 'draft' | 'finalized' | 'paid';
      commissionDelta?: number;
      message?: string;
    }[] = [];

    for (const slip of candidates) {
      const preview = await previewPayslip(db, slip.employeeId, slip.periodStart);
      const sync = comparePayslipWithPreview(
        slip,
        savedLineInvoicesBySlip.get(slip.id) ?? [],
        preview,
      );
      if (!sync.isOutdated) continue;
      try {
        const updated = await recalculatePayslip(db, slip.id);
        results.push({
          payslipId: slip.id,
          employeeId: slip.employeeId,
          ok: true,
          status: updated.status,
          commissionDelta: updated.commissionDelta,
        });
      } catch (err) {
        results.push({
          payslipId: slip.id,
          employeeId: slip.employeeId,
          ok: false,
          message: err instanceof Error ? err.message : 'خطای ناشناخته',
        });
      }
    }

    const updatedCount = results.filter((r) => r.ok).length;
    return { success: true as const, updatedCount, results };
  });

const paymentItemSchema = z.object({
  amount: z.coerce.number().int().min(1, 'مبلغ باید بیشتر از صفر باشد').max(1_000_000_000_000),
  bankId: id,
  method: z.enum(['bank_transfer', 'cash', 'other']).default('bank_transfer'),
  kind: z.enum(['salary', 'bonus']).default('salary'),
  paidAt: z.coerce.date().default(() => new Date()),
  reference: optionalText,
  notes: optionalText,
  clientRequestId: requestId,
});

const pay = requirePermission('api:payroll:pay')
  .input(
    paymentItemSchema.extend({
      payslipId: id,
    }),
  )
  .handler(async ({ input, context }) => {
    const result = await payPayslip(db, {
      ...input,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      userId: context.user!.id,
    });
    return { success: true as const, ...result };
  });

const payBatch = requirePermission('api:payroll:pay')
  .input(
    z.object({
      payslipId: id,
      payments: z.array(paymentItemSchema).min(1, 'حداقل یک مرحله پرداخت وارد کنید').max(30),
    }),
  )
  .handler(async ({ input, context }) => {
    const result = await payPayslipBatch(db, {
      payslipId: input.payslipId,
      payments: input.payments.map((item) => ({
        ...item,
        reference: item.reference ?? null,
        notes: item.notes ?? null,
      })),
      userId: context.user!.id,
    });
    return { success: true as const, ...result };
  });

const voidPayment = requirePermission('api:payroll:void')
  .input(z.object({ paymentId: id }))
  .handler(async ({ input, context }) => {
    await voidPayslipPayment(db, input.paymentId, context.user!.id);
    return { success: true as const };
  });

const voidSlip = requirePermission('api:payroll:void')
  .input(z.object({ id }))
  .handler(async ({ input, context }) => {
    await voidPayslip(db, input.id, context.user!.id);
    return { success: true as const };
  });

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'واریز بانکی',
  cash: 'نقدی',
  other: 'سایر',
};

/** Data for the thermal payslip template: one place that decides what a payslip prints. */
export async function buildPayslipPrintPayload(payslipId: number) {
  const slip = await db.select().from(payslips).where(eq(payslips.id, payslipId)).get();
  if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
  const employee = await db.select().from(employees).where(eq(employees.id, slip.employeeId)).get();
  if (!employee) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });

  const lines = await db
    .select()
    .from(payslipLines)
    .where(eq(payslipLines.payslipId, slip.id))
    .orderBy(payslipLines.id);
  const activePayments = await db
    .select({
      amount: payslipPayments.amount,
      kind: payslipPayments.kind,
      method: payslipPayments.method,
      paidAt: payslipPayments.paidAt,
      notes: payslipPayments.notes,
      reference: payslipPayments.reference,
    })
    .from(payslipPayments)
    .where(and(eq(payslipPayments.payslipId, slip.id), eq(payslipPayments.status, 'active')))
    .orderBy(asc(payslipPayments.paidAt), asc(payslipPayments.id));

  const dateFormat = (d: Date) => d.toLocaleDateString('fa-IR', { dateStyle: 'medium' });
  const money = (n: number) => new Intl.NumberFormat('fa-IR').format(n);

  let stageNumber = 0;
  let paidSalaryTotal = 0;
  let paidBonusTotal = 0;
  const formattedPayments = activePayments.map((p) => {
    const isBonus = p.kind === 'bonus';
    if (isBonus) {
      paidBonusTotal += p.amount;
    } else {
      paidSalaryTotal += p.amount;
      stageNumber += 1;
    }
    return {
      stage: isBonus ? null : stageNumber,
      kind: p.kind,
      date: dateFormat(p.paidAt),
      amount: p.amount,
      methodLabel: METHOD_LABELS[p.method] ?? '—',
      note: p.notes ?? '',
      reference: p.reference ?? '',
    };
  });

  const lastPayment = activePayments[activePayments.length - 1];
  const uniqueMethods = [...new Set(activePayments.map((p) => p.method))];
  const paymentMethodLabel =
    uniqueMethods.length === 0
      ? '—'
      : uniqueMethods.length === 1
        ? (METHOD_LABELS[uniqueMethods[0]!] ?? '—')
        : 'چندمرحله‌ای';
  const remainingAmount = Math.max(0, slip.netAmount - paidSalaryTotal);

  return {
    formNumber: slip.formNumber,
    periodLabel: jalaliMonthLabel(slip.periodStart),
    paymentDate: dateFormat(lastPayment?.paidAt ?? slip.finalizedAt ?? new Date()),
    paymentMethodLabel,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    fatherName: employee.fatherName ?? '',
    nationalId: employee.nationalId ?? '',
    department: employee.department ?? '',
    baseSalary: slip.baseSalary,
    commissionLines: lines.map((line) => ({
      label: line.label,
      detail: `${line.rateBp / 100}٪ از سود ${money(line.basisAmount)} تومان`,
      amount: line.amount,
    })),
    bonus: slip.bonus,
    bonusNote: slip.bonusNote ?? '',
    deductions: slip.deductions,
    deductionNote: slip.deductionNote ?? '',
    netAmount: slip.netAmount,
    payments: formattedPayments,
    paidSalaryTotal,
    paidBonusTotal,
    remainingAmount,
  };
}

export default {
  monthOverview,
  unassignedInvoices,
  generateDrafts,
  get: getPayslip,
  updateAdjustments,
  finalize,
  saveAndFinalize,
  finalizeAll,
  reopen,
  reopenAll,
  recalculate,
  recalculateOutdated,
  pay,
  payBatch,
  voidPayment,
  void: voidSlip,
};
