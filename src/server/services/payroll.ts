import type { AppDb } from './purchases';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, inArray, lte, ne, notExists, sql } from 'drizzle-orm';
import { jalaliMonthKey, startOfJalaliMonth } from '@/lib/purchases/jalali-months';
import { calculateInvoiceProfit, type CostableInvoiceType } from '@/lib/invoice-cost';
import { applyShare, type StaffShare } from '@/lib/invoice-staff';
import {
  banks,
  commissionRules,
  customers,
  employees,
  invoices,
  invoiceStaff,
  payslipLineInvoices,
  payslipLines,
  payslipPayments,
  payslips,
  salaryPlans,
} from '@/server/db/schema';

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type Db = AppDb | Tx;

export const COMMISSION_INVOICE_TYPES = ['sell', 'service', 'repair'] as const;
export type CommissionInvoiceType = (typeof COMMISSION_INVOICE_TYPES)[number];

export interface CommissionRuleInput {
  id: number;
  label: string;
  invoiceTypes: CommissionInvoiceType[];
  rateBp: number;
}

export interface CommissionInvoice {
  id: number;
  type: CostableInvoiceType;
  /** Technicians who worked on the invoice and their shares (empty = unassigned) */
  staff: StaffShare[];
  totalPrice: number;
  costAmount: number | null;
  repairIsConsumable: boolean | null;
}

export interface CommissionLine {
  ruleId: number;
  label: string;
  invoiceTypes: CommissionInvoiceType[];
  rateBp: number;
  basisAmount: number;
  amount: number;
  invoiceCount: number;
  /** profit is the employee's part (profit × share); shareBp is that share */
  invoices: { invoiceId: number; profit: number; shareBp: number }[];
}

export interface CommissionResult {
  lines: CommissionLine[];
  commissionTotal: number;
  /** Invoices whose cost is unknown, so their profit cannot be counted yet. */
  unknownCostInvoiceIds: number[];
}

/** Commission on a basis is floored and never negative: losses do not create a deduction. */
export function commissionAmount(basisAmount: number, rateBp: number): number {
  return Math.floor((Math.max(0, basisAmount) * rateBp) / 10_000);
}

/**
 * Pure commission calculation. `invoices` must already be limited to the pay period and
 * to paid invoices; this function only applies each rule to them.
 */
export function computeCommission(input: {
  employeeId: number;
  rules: CommissionRuleInput[];
  invoices: CommissionInvoice[];
}): CommissionResult {
  const unknown = new Set<number>();
  const lines = input.rules.map((rule): CommissionLine => {
    const matched: { invoiceId: number; profit: number; shareBp: number }[] = [];
    for (const invoice of input.invoices) {
      if (!rule.invoiceTypes.includes(invoice.type as CommissionInvoiceType)) continue;
      // Commission is earned only on jobs this employee worked on, on their share of each
      const share = invoice.staff.find((row) => row.employeeId === input.employeeId);
      if (!share) continue;
      // Consumable repairs are expenses, not income, so they never earn commission.
      if (invoice.type === 'repair' && invoice.repairIsConsumable) continue;
      const profit = calculateInvoiceProfit({
        type: invoice.type,
        repairIsConsumable: invoice.repairIsConsumable,
        totalPrice: invoice.totalPrice,
        costAmount: invoice.costAmount,
      });
      if (profit == null) {
        unknown.add(invoice.id);
        continue;
      }
      matched.push({
        invoiceId: invoice.id,
        profit: applyShare(profit, share.shareBp),
        shareBp: share.shareBp,
      });
    }
    const basisAmount = matched.reduce((sum, row) => sum + row.profit, 0);
    return {
      ruleId: rule.id,
      label: rule.label,
      invoiceTypes: rule.invoiceTypes,
      rateBp: rule.rateBp,
      basisAmount,
      amount: commissionAmount(basisAmount, rule.rateBp),
      invoiceCount: matched.length,
      invoices: matched,
    };
  });
  return {
    lines,
    commissionTotal: lines.reduce((sum, line) => sum + line.amount, 0),
    unknownCostInvoiceIds: [...unknown],
  };
}

/** Pay period: the Jalali month containing `anyDay`, as [start, end). */
export function payPeriodFor(anyDay: Date): { periodKey: string; start: Date; end: Date } {
  const start = startOfJalaliMonth(anyDay);
  // Every Jalali month is 29–31 days, so +32 days always lands in the next month.
  const afterStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 32);
  return { periodKey: jalaliMonthKey(start), start, end: startOfJalaliMonth(afterStart) };
}

/** Latest plan whose effectiveFrom is at or before the period (keys compare as strings). */
export async function resolveActivePlan(db: Db, employeeId: number, periodKey: string) {
  const plan = await db
    .select()
    .from(salaryPlans)
    .where(and(eq(salaryPlans.employeeId, employeeId), lte(salaryPlans.effectiveFrom, periodKey)))
    .orderBy(desc(salaryPlans.effectiveFrom), desc(salaryPlans.id))
    .limit(1)
    .get();
  if (!plan) return null;
  const rules = await db
    .select()
    .from(commissionRules)
    .where(eq(commissionRules.planId, plan.id))
    .orderBy(asc(commissionRules.sortOrder), asc(commissionRules.id));
  return {
    ...plan,
    rules: rules.map((rule) => ({
      id: rule.id,
      label: rule.label,
      invoiceTypes: parseInvoiceTypes(rule.invoiceTypes),
      rateBp: rule.rateBp,
    })),
  };
}

function parseInvoiceTypes(raw: string): CommissionInvoiceType[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid commission invoice types');
  return parsed.filter((t): t is CommissionInvoiceType =>
    (COMMISSION_INVOICE_TYPES as readonly string[]).includes(String(t)),
  );
}

/**
 * The day a job counts for payroll: when it was delivered, or when it was created for older
 * paid invoices that never got a delivery date.
 */
const effectiveDate = sql`coalesce(${invoices.deliveryDate}, ${invoices.createdDate})`;
const inPeriod = (start: Date, end: Date) =>
  and(
    sql`${effectiveDate} >= ${Math.floor(start.getTime() / 1000)}`,
    sql`${effectiveDate} < ${Math.floor(end.getTime() / 1000)}`,
  );

/** Paid invoices delivered in the period. Scope filtering happens in computeCommission. */
async function loadPeriodInvoices(db: Db, start: Date, end: Date): Promise<CommissionInvoice[]> {
  const rows = await db
    .select({
      id: invoices.id,
      type: invoices.type,
      totalPrice: invoices.totalPrice,
      costAmount: invoices.costAmount,
      repairIsConsumable: invoices.repairIsConsumable,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.status, 'paid'),
        inArray(invoices.type, [...COMMISSION_INVOICE_TYPES]),
        inPeriod(start, end),
      ),
    );
  const staffRows = rows.length
    ? await db
        .select({
          invoiceId: invoiceStaff.invoiceId,
          employeeId: invoiceStaff.employeeId,
          shareBp: invoiceStaff.shareBp,
        })
        .from(invoiceStaff)
        .where(
          inArray(
            invoiceStaff.invoiceId,
            rows.map((row) => row.id),
          ),
        )
    : [];
  const staffByInvoice = new Map<number, StaffShare[]>();
  for (const row of staffRows) {
    const list = staffByInvoice.get(row.invoiceId) ?? [];
    list.push({ employeeId: row.employeeId, shareBp: row.shareBp });
    staffByInvoice.set(row.invoiceId, list);
  }
  return rows.map((row) => ({
    ...row,
    type: row.type as CostableInvoiceType,
    repairIsConsumable: row.repairIsConsumable ?? false,
    staff: staffByInvoice.get(row.id) ?? [],
  }));
}

export interface PayslipPreview {
  employeeId: number;
  periodKey: string;
  periodStart: Date;
  periodEnd: Date;
  baseSalary: number;
  planId: number | null;
  commission: CommissionResult;
  netAmount: number;
}

/**
 * Employees who belong on a month's payroll: everyone active, plus inactive staff who worked
 * on a paid job of the month or already have a payslip for it.
 */
export async function employeesInPeriod(db: Db, periodKey: string, start: Date, end: Date) {
  const active = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.isActive, true));
  const worked = await db
    .selectDistinct({ id: invoiceStaff.employeeId })
    .from(invoiceStaff)
    .innerJoin(invoices, eq(invoices.id, invoiceStaff.invoiceId))
    .where(and(eq(invoices.status, 'paid'), inPeriod(start, end)));
  const slipped = await db
    .select({ id: payslips.employeeId })
    .from(payslips)
    .where(and(eq(payslips.periodKey, periodKey), ne(payslips.status, 'voided')));
  return [...new Set([...active, ...worked, ...slipped].map((row) => row.id))];
}

/** Live preview for one employee and month. Writes nothing. */
export async function previewPayslip(
  db: Db,
  employeeId: number,
  anyDay: Date,
): Promise<PayslipPreview> {
  const { periodKey, start, end } = payPeriodFor(anyDay);
  const plan = await resolveActivePlan(db, employeeId, periodKey);
  const invoicesInPeriod = await loadPeriodInvoices(db, start, end);
  const commission = computeCommission({
    employeeId,
    rules: plan?.rules ?? [],
    invoices: invoicesInPeriod,
  });
  const baseSalary = plan?.baseSalary ?? 0;
  return {
    employeeId,
    periodKey,
    periodStart: start,
    periodEnd: end,
    baseSalary,
    planId: plan?.id ?? null,
    commission,
    netAmount: baseSalary + commission.commissionTotal,
  };
}

async function nextFormNumber(db: Db): Promise<number> {
  const row = await db
    .select({ max: sql<number>`coalesce(max(${payslips.formNumber}), 0)` })
    .from(payslips)
    .get();
  return (row?.max ?? 0) + 1;
}

async function replacePayslipLines(tx: Db, payslipId: number, lines: CommissionLine[]) {
  const existingLines = await tx
    .select({ id: payslipLines.id })
    .from(payslipLines)
    .where(eq(payslipLines.payslipId, payslipId));
  if (existingLines.length) {
    await tx.delete(payslipLineInvoices).where(
      inArray(
        payslipLineInvoices.payslipLineId,
        existingLines.map((line) => line.id),
      ),
    );
    await tx.delete(payslipLines).where(eq(payslipLines.payslipId, payslipId));
  }

  for (const line of lines) {
    const [saved] = await tx
      .insert(payslipLines)
      .values({
        payslipId,
        ruleId: line.ruleId,
        label: line.label,
        invoiceTypes: JSON.stringify(line.invoiceTypes),
        rateBp: line.rateBp,
        basisAmount: line.basisAmount,
        amount: line.amount,
        invoiceCount: line.invoiceCount,
      })
      .returning({ id: payslipLines.id });
    if (line.invoices.length) {
      await tx.insert(payslipLineInvoices).values(
        line.invoices.map((row) => ({
          payslipLineId: saved.id,
          invoiceId: row.invoiceId,
          profit: row.profit,
          shareBp: row.shareBp,
        })),
      );
    }
  }
}

export interface PayslipSyncStatus {
  isOutdated: boolean;
  addedInvoiceIds: number[];
  removedInvoiceIds: number[];
  liveBaseSalary: number;
  liveCommissionTotal: number;
  liveNetAmount: number;
  commissionDelta: number;
  netDelta: number;
}

/**
 * Compares a saved payslip snapshot and its line invoices with a live preview of the same month
 * so finalized/paid slips can surface new or changed paid invoices in the period.
 */
export function comparePayslipWithPreview(
  slip: {
    baseSalary: number;
    commissionTotal: number;
    bonus: number;
    deductions: number;
    netAmount: number;
  },
  savedLineInvoices: { invoiceId: number; profit: number; shareBp: number }[],
  preview: PayslipPreview,
): PayslipSyncStatus {
  const liveBaseSalary = preview.baseSalary;
  const liveCommissionTotal = preview.commission.commissionTotal;
  const liveNetAmount = liveBaseSalary + liveCommissionTotal + slip.bonus - slip.deductions;

  const liveInvoices = preview.commission.lines.flatMap((line) => line.invoices);
  const savedInvoiceIds = new Set(savedLineInvoices.map((row) => row.invoiceId));
  const liveInvoiceIds = new Set(liveInvoices.map((row) => row.invoiceId));

  const addedInvoiceIds = [...liveInvoiceIds]
    .filter((id) => !savedInvoiceIds.has(id))
    .sort((a, b) => a - b);
  const removedInvoiceIds = [...savedInvoiceIds]
    .filter((id) => !liveInvoiceIds.has(id))
    .sort((a, b) => a - b);

  const savedSnapshot = savedLineInvoices
    .map((row) => `${row.invoiceId}:${row.profit}:${row.shareBp}`)
    .sort();
  const liveSnapshot = liveInvoices
    .map((row) => `${row.invoiceId}:${row.profit}:${row.shareBp}`)
    .sort();
  const snapshotDiffers =
    savedSnapshot.length !== liveSnapshot.length ||
    savedSnapshot.some((entry, idx) => entry !== liveSnapshot[idx]);

  const isOutdated =
    slip.baseSalary !== liveBaseSalary ||
    slip.commissionTotal !== liveCommissionTotal ||
    slip.netAmount !== liveNetAmount ||
    addedInvoiceIds.length > 0 ||
    removedInvoiceIds.length > 0 ||
    snapshotDiffers;

  return {
    isOutdated,
    addedInvoiceIds,
    removedInvoiceIds,
    liveBaseSalary,
    liveCommissionTotal,
    liveNetAmount,
    commissionDelta: liveCommissionTotal - slip.commissionTotal,
    netDelta: liveNetAmount - slip.netAmount,
  };
}

/**
 * Creates or refreshes the draft payslip for an employee and month.
 * Finalized, paid or voided payslips are frozen and are never rebuilt.
 */
export async function generatePayslipDraft(db: AppDb, employeeId: number, anyDay: Date) {
  const preview = await previewPayslip(db, employeeId, anyDay);
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(payslips)
      .where(
        and(
          eq(payslips.employeeId, employeeId),
          eq(payslips.periodKey, preview.periodKey),
          ne(payslips.status, 'voided'),
        ),
      )
      .get();
    if (existing && existing.status !== 'draft') {
      throw new ORPCError('BAD_REQUEST', { message: 'این فیش قبلاً نهایی شده و قابل بازسازی نیست' });
    }

    const values = {
      periodStart: preview.periodStart,
      periodEnd: preview.periodEnd,
      baseSalary: preview.baseSalary,
      commissionTotal: preview.commission.commissionTotal,
      netAmount: preview.netAmount + (existing?.bonus ?? 0) - (existing?.deductions ?? 0),
      updatedAt: new Date(),
    };
    if (values.netAmount < 0) {
      throw new ORPCError('BAD_REQUEST', { message: 'مجموع کسورات بیشتر از مبلغ قابل پرداخت است' });
    }

    let payslipId: number;
    if (existing) {
      payslipId = existing.id;
      await tx.update(payslips).set(values).where(eq(payslips.id, payslipId));
    } else {
      const [created] = await tx
        .insert(payslips)
        .values({
          ...values,
          formNumber: await nextFormNumber(tx),
          employeeId,
          periodKey: preview.periodKey,
        })
        .returning({ id: payslips.id });
      payslipId = created.id;
    }

    await replacePayslipLines(tx, payslipId, preview.commission.lines);
    return { payslipId, preview };
  });
}

/**
 * Recalculates a draft, finalized, or paid payslip from current paid invoices in the period
 * while preserving adjustments, form number, finalization metadata, and existing active payments.
 */
export async function recalculatePayslip(db: AppDb, payslipId: number) {
  return db.transaction(async (tx) => {
    const slip = await tx.select().from(payslips).where(eq(payslips.id, payslipId)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    if (slip.status === 'voided') {
      throw new ORPCError('BAD_REQUEST', { message: 'فیش باطل‌شده قابل بازمحاسبه نیست' });
    }

    const preview = await previewPayslip(tx, slip.employeeId, slip.periodStart);
    const newNetAmount =
      preview.baseSalary + preview.commission.commissionTotal + slip.bonus - slip.deductions;
    if (newNetAmount < 0) {
      throw new ORPCError('BAD_REQUEST', { message: 'مجموع کسورات بیشتر از مبلغ قابل پرداخت است' });
    }

    const now = new Date();
    if (slip.status === 'draft') {
      await tx
        .update(payslips)
        .set({
          periodStart: preview.periodStart,
          periodEnd: preview.periodEnd,
          baseSalary: preview.baseSalary,
          commissionTotal: preview.commission.commissionTotal,
          netAmount: newNetAmount,
          updatedAt: now,
        })
        .where(eq(payslips.id, slip.id));
      await replacePayslipLines(tx, slip.id, preview.commission.lines);
      return {
        payslipId: slip.id,
        status: 'draft' as const,
        previousNetAmount: slip.netAmount,
        netAmount: newNetAmount,
        commissionDelta: preview.commission.commissionTotal - slip.commissionTotal,
        preview,
      };
    }

    assertKnownCosts(preview);

    const paidRow = await tx
      .select({ total: sql<number>`coalesce(sum(${payslipPayments.amount}), 0)` })
      .from(payslipPayments)
      .where(
        and(
          eq(payslipPayments.payslipId, slip.id),
          eq(payslipPayments.status, 'active'),
          eq(payslipPayments.kind, 'salary'),
        ),
      )
      .get();
    const alreadyPaidSalary = paidRow?.total ?? 0;

    if (newNetAmount < alreadyPaidSalary) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'مبلغ خالص جدید کمتر از مبلغ حقوق پرداخت‌شده است؛ ابتدا پرداخت اضافه را باطل کنید',
      });
    }

    const nextStatus: 'finalized' | 'paid' =
      alreadyPaidSalary === newNetAmount ? 'paid' : 'finalized';
    await tx
      .update(payslips)
      .set({
        periodStart: preview.periodStart,
        periodEnd: preview.periodEnd,
        baseSalary: preview.baseSalary,
        commissionTotal: preview.commission.commissionTotal,
        netAmount: newNetAmount,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(payslips.id, slip.id));
    await replacePayslipLines(tx, slip.id, preview.commission.lines);

    return {
      payslipId: slip.id,
      status: nextStatus,
      previousNetAmount: slip.netAmount,
      netAmount: newNetAmount,
      commissionDelta: preview.commission.commissionTotal - slip.commissionTotal,
      preview,
    };
  });
}

/** Updates bonus / deductions on a draft payslip and recalculates the net amount. */
export async function updatePayslipAdjustments(
  db: AppDb,
  payslipId: number,
  adjustments: {
    bonus: number;
    bonusNote?: string | null;
    deductions: number;
    deductionNote?: string | null;
  },
) {
  return db.transaction(async (tx) => {
    const slip = await tx.select().from(payslips).where(eq(payslips.id, payslipId)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    if (slip.status !== 'draft') {
      throw new ORPCError('BAD_REQUEST', { message: 'فقط فیش پیش‌نویس قابل ویرایش است' });
    }
    const net = slip.baseSalary + slip.commissionTotal + adjustments.bonus - adjustments.deductions;
    if (net < 0)
      throw new ORPCError('BAD_REQUEST', { message: 'مجموع کسورات بیشتر از مبلغ قابل پرداخت است' });
    await tx
      .update(payslips)
      .set({
        bonus: adjustments.bonus,
        bonusNote: adjustments.bonusNote ?? null,
        deductions: adjustments.deductions,
        deductionNote: adjustments.deductionNote ?? null,
        netAmount: net,
        updatedAt: new Date(),
      })
      .where(eq(payslips.id, payslipId));
  });
}

/**
 * Rebuilds the draft from current invoices, then freezes it. Refuses while a sale in the month
 * has no cost, because its commission could not be counted later.
 */
export async function finalizePayslip(db: AppDb, payslipId: number, userId: number) {
  const slip = await db.select().from(payslips).where(eq(payslips.id, payslipId)).get();
  if (!slip || slip.status !== 'draft') {
    throw new ORPCError('BAD_REQUEST', { message: 'فقط فیش پیش‌نویس قابل نهایی‌سازی است' });
  }
  const { preview } = await generatePayslipDraft(db, slip.employeeId, slip.periodStart);
  assertKnownCosts(preview);
  const updated = await db
    .update(payslips)
    .set({
      // Nothing to pay means nothing left to settle
      status: sql`case when ${payslips.netAmount} = 0 then 'paid' else 'finalized' end`,
      finalizedAt: new Date(),
      finalizedByUserId: userId,
      updatedAt: new Date(),
    })
    .where(and(eq(payslips.id, payslipId), eq(payslips.status, 'draft')))
    .returning({ id: payslips.id });
  if (!updated.length) {
    throw new ORPCError('BAD_REQUEST', { message: 'فقط فیش پیش‌نویس قابل نهایی‌سازی است' });
  }
}

/** Reopens frozen slips without changing their amounts, adjustments or payment history. */
export async function reopenPayslips(db: AppDb, target: { id: number } | { day: Date }) {
  return db.transaction(async (tx) => {
    const slips = await tx
      .select()
      .from(payslips)
      .where(
        'id' in target
          ? eq(payslips.id, target.id)
          : and(
              eq(payslips.periodKey, payPeriodFor(target.day).periodKey),
              inArray(payslips.status, ['finalized', 'paid']),
            ),
      );
    if ('id' in target && !slips.length) {
      throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    }
    let count = 0;
    const skipped: { id: number; formNumber: number; reason: string }[] = [];
    for (const slip of slips) {
      if (slip.status !== 'finalized' && slip.status !== 'paid') {
        throw new ORPCError('BAD_REQUEST', {
          message: 'فقط فیش نهایی‌شده قابل بازگشت به پیش‌نویس است',
        });
      }
      const activePayment = await tx
        .select({ id: payslipPayments.id })
        .from(payslipPayments)
        .where(and(eq(payslipPayments.payslipId, slip.id), eq(payslipPayments.status, 'active')))
        .get();
      if (activePayment) {
        const reason = 'دارای پرداخت فعال است؛ ابتدا پرداخت‌های فیش را بررسی کنید';
        if ('id' in target) throw new ORPCError('BAD_REQUEST', { message: reason });
        skipped.push({ id: slip.id, formNumber: slip.formNumber, reason });
        continue;
      }
      await tx
        .update(payslips)
        .set({ status: 'draft', finalizedAt: null, finalizedByUserId: null, updatedAt: new Date() })
        .where(eq(payslips.id, slip.id));
      count++;
    }
    return { count, skipped };
  });
}

export function assertKnownCosts(preview: PayslipPreview) {
  const ids = preview.commission.unknownCostInvoiceIds;
  if (ids.length) {
    throw new ORPCError('BAD_REQUEST', {
      message: `هزینه فاکتورهای فروش ${ids.map((id) => `#${id}`).join('، ')} ثبت نشده؛ ابتدا هزینه را وارد کنید`,
    });
  }
}

/**
 * Commission already frozen in a finalized or paid payslip depends on these invoices, so they
 * must not change (staff, amounts, dates, cancel) until that payslip is voided.
 */
export async function assertNotOnFinalizedPayslip(db: Db, invoiceIds: number[]) {
  if (!invoiceIds.length) return;
  const row = await db
    .select({ invoiceId: payslipLineInvoices.invoiceId, formNumber: payslips.formNumber })
    .from(payslipLineInvoices)
    .innerJoin(payslipLines, eq(payslipLines.id, payslipLineInvoices.payslipLineId))
    .innerJoin(payslips, eq(payslips.id, payslipLines.payslipId))
    .where(
      and(
        inArray(payslipLineInvoices.invoiceId, invoiceIds),
        inArray(payslips.status, ['finalized', 'paid']),
      ),
    )
    .get();
  if (row) {
    throw new ORPCError('BAD_REQUEST', {
      message: `فاکتور #${row.invoiceId} در فیش حقوق شماره ${row.formNumber} نهایی شده است؛ ابتدا آن فیش را باطل کنید`,
    });
  }
}

export const PAYSLIP_PAYMENT_KINDS = ['salary', 'bonus'] as const;
export type PayslipPaymentKind = (typeof PAYSLIP_PAYMENT_KINDS)[number];

export interface PayslipPaymentInput {
  payslipId: number;
  amount: number;
  bankId: number;
  method: 'bank_transfer' | 'cash' | 'other';
  kind?: PayslipPaymentKind;
  paidAt: Date;
  reference?: string | null;
  notes?: string | null;
  clientRequestId: string;
  userId: number;
}

export interface PayslipBatchPaymentItem {
  amount: number;
  bankId: number;
  method: 'bank_transfer' | 'cash' | 'other';
  kind?: PayslipPaymentKind;
  paidAt: Date;
  reference?: string | null;
  notes?: string | null;
  clientRequestId: string;
}

export interface PayslipBatchPaymentInput {
  payslipId: number;
  payments: PayslipBatchPaymentItem[];
  userId: number;
}

/**
 * Records a salary or optional bonus payment and deducts it from the chosen bank.
 * Idempotent on clientRequestId: a retried request returns the original payment.
 */
export async function payPayslip(db: AppDb, input: PayslipPaymentInput) {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: payslipPayments.id, payslipId: payslipPayments.payslipId })
      .from(payslipPayments)
      .where(eq(payslipPayments.clientRequestId, input.clientRequestId))
      .get();
    if (existing) return { paymentId: existing.id, duplicate: true };

    const slip = await tx.select().from(payslips).where(eq(payslips.id, input.payslipId)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    if (slip.status !== 'finalized' && slip.status !== 'paid') {
      throw new ORPCError('BAD_REQUEST', { message: 'پرداخت فقط برای فیش نهایی‌شده ثبت می‌شود' });
    }

    const kind: PayslipPaymentKind = input.kind ?? 'salary';
    const paidRow = await tx
      .select({ total: sql<number>`coalesce(sum(${payslipPayments.amount}), 0)` })
      .from(payslipPayments)
      .where(
        and(
          eq(payslipPayments.payslipId, slip.id),
          eq(payslipPayments.status, 'active'),
          eq(payslipPayments.kind, 'salary'),
        ),
      )
      .get();
    const alreadyPaidSalary = paidRow?.total ?? 0;

    if (kind === 'salary' && alreadyPaidSalary + input.amount > slip.netAmount) {
      throw new ORPCError('BAD_REQUEST', { message: 'مبلغ پرداخت از مانده فیش بیشتر است' });
    }

    const bank = await tx.select().from(banks).where(eq(banks.id, input.bankId)).get();
    if (!bank) throw new ORPCError('NOT_FOUND', { message: 'بانک یافت نشد' });

    const [created] = await tx
      .insert(payslipPayments)
      .values({
        payslipId: slip.id,
        amount: input.amount,
        kind,
        method: input.method,
        bankId: input.bankId,
        paidAt: input.paidAt,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        createdByUserId: input.userId,
        clientRequestId: input.clientRequestId,
      })
      .returning({ id: payslipPayments.id });

    await tx
      .update(banks)
      .set({ balance: sql`${banks.balance} - ${input.amount}`, updatedAt: new Date() })
      .where(eq(banks.id, input.bankId));

    if (kind === 'salary' && alreadyPaidSalary + input.amount === slip.netAmount) {
      await tx
        .update(payslips)
        .set({ status: 'paid', updatedAt: new Date() })
        .where(eq(payslips.id, slip.id));
    }
    return { paymentId: created.id, duplicate: false };
  });
}

/**
 * Atomically records multiple salary stages and/or optional bonus payouts for a payslip.
 * Idempotent per item via clientRequestId; rolls back completely if any validation fails.
 */
export async function payPayslipBatch(db: AppDb, input: PayslipBatchPaymentInput) {
  return db.transaction(async (tx) => {
    if (!input.payments.length) {
      throw new ORPCError('BAD_REQUEST', { message: 'حداقل یک مرحله پرداخت وارد کنید' });
    }

    const slip = await tx.select().from(payslips).where(eq(payslips.id, input.payslipId)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    if (slip.status !== 'finalized' && slip.status !== 'paid') {
      throw new ORPCError('BAD_REQUEST', { message: 'پرداخت فقط برای فیش نهایی‌شده ثبت می‌شود' });
    }

    const seenInPayload = new Set<string>();
    const uniqueItems: PayslipBatchPaymentItem[] = [];
    for (const item of input.payments) {
      if (seenInPayload.has(item.clientRequestId)) continue;
      seenInPayload.add(item.clientRequestId);
      uniqueItems.push(item);
    }

    const existingRows = await tx
      .select({
        id: payslipPayments.id,
        payslipId: payslipPayments.payslipId,
        clientRequestId: payslipPayments.clientRequestId,
      })
      .from(payslipPayments)
      .where(
        inArray(
          payslipPayments.clientRequestId,
          uniqueItems.map((item) => item.clientRequestId),
        ),
      );
    const existingByRequestId = new Map(existingRows.map((row) => [row.clientRequestId, row]));

    const toInsert: PayslipBatchPaymentItem[] = [];
    const paymentIds: number[] = [];
    let duplicateCount = 0;

    for (const item of uniqueItems) {
      const existing = existingByRequestId.get(item.clientRequestId);
      if (existing) {
        if (existing.payslipId !== slip.id) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'شناسه درخواست پرداخت متعلق به فیش دیگری است',
          });
        }
        paymentIds.push(existing.id);
        duplicateCount++;
      } else {
        toInsert.push(item);
      }
    }

    const paidRow = await tx
      .select({ total: sql<number>`coalesce(sum(${payslipPayments.amount}), 0)` })
      .from(payslipPayments)
      .where(
        and(
          eq(payslipPayments.payslipId, slip.id),
          eq(payslipPayments.status, 'active'),
          eq(payslipPayments.kind, 'salary'),
        ),
      )
      .get();
    const alreadyPaidSalary = paidRow?.total ?? 0;

    if (!toInsert.length) {
      return {
        paymentIds,
        createdCount: 0,
        duplicateCount,
        salaryPaidTotal: alreadyPaidSalary,
        remainingAmount: Math.max(0, slip.netAmount - alreadyPaidSalary),
        status: slip.status,
      };
    }

    for (const item of toInsert) {
      if (!Number.isInteger(item.amount) || item.amount <= 0) {
        throw new ORPCError('BAD_REQUEST', { message: 'مبلغ پرداخت باید بیشتر از صفر باشد' });
      }
    }

    const distinctBankIds = [...new Set(toInsert.map((item) => item.bankId))];
    const bankRows = await tx
      .select({ id: banks.id })
      .from(banks)
      .where(inArray(banks.id, distinctBankIds));
    if (bankRows.length !== distinctBankIds.length) {
      throw new ORPCError('NOT_FOUND', { message: 'بانک یافت نشد' });
    }

    const newSalaryTotal = toInsert.reduce(
      (sum, item) => ((item.kind ?? 'salary') === 'salary' ? sum + item.amount : sum),
      0,
    );
    if (alreadyPaidSalary + newSalaryTotal > slip.netAmount) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'مجموع مبالغ مراحل از مانده فیش بیشتر است',
      });
    }

    const deductionsByBank = new Map<number, number>();
    for (const item of toInsert) {
      const kind: PayslipPaymentKind = item.kind ?? 'salary';
      const [created] = await tx
        .insert(payslipPayments)
        .values({
          payslipId: slip.id,
          amount: item.amount,
          kind,
          method: item.method,
          bankId: item.bankId,
          paidAt: item.paidAt,
          reference: item.reference ?? null,
          notes: item.notes ?? null,
          createdByUserId: input.userId,
          clientRequestId: item.clientRequestId,
        })
        .returning({ id: payslipPayments.id });
      paymentIds.push(created.id);
      deductionsByBank.set(item.bankId, (deductionsByBank.get(item.bankId) ?? 0) + item.amount);
    }

    const now = new Date();
    for (const [bankId, totalDeduction] of deductionsByBank) {
      await tx
        .update(banks)
        .set({ balance: sql`${banks.balance} - ${totalDeduction}`, updatedAt: now })
        .where(eq(banks.id, bankId));
    }

    let nextStatus = slip.status;
    if (newSalaryTotal > 0 && alreadyPaidSalary + newSalaryTotal === slip.netAmount) {
      nextStatus = 'paid';
      await tx
        .update(payslips)
        .set({ status: 'paid', updatedAt: now })
        .where(eq(payslips.id, slip.id));
    }

    const salaryPaidTotal = alreadyPaidSalary + newSalaryTotal;
    return {
      paymentIds,
      createdCount: toInsert.length,
      duplicateCount,
      salaryPaidTotal,
      remainingAmount: Math.max(0, slip.netAmount - salaryPaidTotal),
      status: nextStatus,
    };
  });
}

/** Reverses a salary or bonus payment: the amount returns to its bank and the payslip reopens if needed. */
export async function voidPayslipPayment(db: AppDb, paymentId: number, userId: number) {
  return db.transaction(async (tx) => {
    const payment = await tx
      .select()
      .from(payslipPayments)
      .where(eq(payslipPayments.id, paymentId))
      .get();
    if (!payment) throw new ORPCError('NOT_FOUND', { message: 'پرداخت یافت نشد' });
    if (payment.status !== 'active')
      throw new ORPCError('BAD_REQUEST', { message: 'این پرداخت قبلاً باطل شده' });

    await tx
      .update(payslipPayments)
      .set({ status: 'voided', voidedAt: new Date(), voidedByUserId: userId })
      .where(eq(payslipPayments.id, paymentId));
    if (payment.bankId) {
      await tx
        .update(banks)
        .set({ balance: sql`${banks.balance} + ${payment.amount}`, updatedAt: new Date() })
        .where(eq(banks.id, payment.bankId));
    }
    if (payment.kind === 'salary') {
      await tx
        .update(payslips)
        .set({ status: 'finalized', updatedAt: new Date() })
        .where(and(eq(payslips.id, payment.payslipId), eq(payslips.status, 'paid')));
    }
  });
}

export async function voidPayslip(db: AppDb, payslipId: number, userId: number) {
  return db.transaction(async (tx) => {
    const slip = await tx.select().from(payslips).where(eq(payslips.id, payslipId)).get();
    if (!slip) throw new ORPCError('NOT_FOUND', { message: 'فیش حقوق یافت نشد' });
    const active = await tx
      .select({ id: payslipPayments.id })
      .from(payslipPayments)
      .where(and(eq(payslipPayments.payslipId, payslipId), eq(payslipPayments.status, 'active')))
      .get();
    if (active)
      throw new ORPCError('BAD_REQUEST', { message: 'ابتدا پرداخت‌های این فیش را باطل کنید' });
    await tx
      .update(payslips)
      .set({
        status: 'voided',
        voidedAt: new Date(),
        voidedByUserId: userId,
        updatedAt: new Date(),
      })
      .where(eq(payslips.id, payslipId));
  });
}

/** Ensures the employee exists before writing plans or payslips. */
export async function assertEmployee(db: Db, employeeId: number) {
  const row = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .get();
  if (!row) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });
}

/** Staff can only be attached to invoices while active (deactivated people stay on old invoices). */
export async function assertActiveEmployee(db: Db, employeeId: number) {
  const row = await db
    .select({ isActive: employees.isActive })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .get();
  if (!row) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });
  if (!row.isActive) throw new ORPCError('BAD_REQUEST', { message: 'این کارمند غیرفعال است' });
}

/**
 * Paid sell/service/repair invoices delivered in the period that nobody is responsible for.
 * They earn no "own" commission, so payroll surfaces them for assignment.
 */
export async function listUnassignedPaidInvoices(db: Db, start: Date, end: Date) {
  return db
    .select({
      id: invoices.id,
      type: invoices.type,
      status: invoices.status,
      totalPrice: invoices.totalPrice,
      deliveryDate: invoices.deliveryDate,
      customerFirstName: customers.firstName,
      customerLastName: customers.lastName,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(
      and(
        eq(invoices.status, 'paid'),
        inArray(invoices.type, [...COMMISSION_INVOICE_TYPES]),
        notExists(
          db
            .select({ one: sql`1` })
            .from(invoiceStaff)
            .where(eq(invoiceStaff.invoiceId, invoices.id)),
        ),
        inPeriod(start, end),
      ),
    )
    .orderBy(desc(invoices.id));
}
