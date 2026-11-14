import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, gte, inArray, lt, ne } from 'drizzle-orm';
import z from 'zod';
import { setJalaliYearMonth } from '@/lib/purchases/jalali-months';
import { COMMISSION_INVOICE_TYPES, generatePayslipDraft } from '@/server/services/payroll';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import {
  commissionRules,
  employees,
  payslipLines,
  payslips,
  salaryPlans,
  users,
} from '@/server/db/schema';

const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const id = z.coerce.number().int().min(1);
/** Jalali month key `YYYY-MM`, e.g. 1405-07 */
const periodKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'ماه نامعتبر است');
const optionalText = z.string().trim().max(500).nullish();

const employeeInput = z.object({
  firstName: z.string().trim().min(1, 'نام لازم است').max(100),
  lastName: z.string().trim().max(100).default(''),
  fatherName: optionalText,
  nationalId: z
    .string()
    .trim()
    .regex(/^(\d{10})?$/, 'کد ملی باید ۱۰ رقم باشد')
    .nullish(),
  phone: optionalText,
  department: optionalText,
  userId: id.nullish(),
  hireDate: z.coerce.date().nullish(),
  notes: optionalText,
});

const ruleInput = z.object({
  label: z.string().trim().min(1, 'عنوان پورسانت لازم است').max(200),
  invoiceTypes: z.array(z.enum(COMMISSION_INVOICE_TYPES)).min(1, 'حداقل یک نوع فاکتور انتخاب کنید'),
  /** Percent with up to two decimals, stored as basis points (50 → 5000). */
  percent: z.coerce.number().min(0).max(100),
});

const planInput = z.object({
  employeeId: id,
  /** When set, updates this plan (may also change its effectiveFrom). */
  planId: id.optional(),
  baseSalary: money,
  effectiveFrom: periodKey,
  // Two rules on the same invoice type would pay commission twice on one job
  rules: z
    .array(ruleInput)
    .max(20)
    .refine(
      (rules) => {
        const types = rules.flatMap((rule) => rule.invoiceTypes);
        return new Set(types).size === types.length;
      },
      { message: 'هر نوع فاکتور فقط در یک قانون پورسانت می‌تواند باشد' },
    ),
});

function toRateBp(percent: number) {
  return Math.round(percent * 100);
}

function periodKeyToDate(key: string): Date {
  const [year, month] = key.split('-').map(Number);
  return setJalaliYearMonth(new Date(), year!, month!);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Nearest later month key among plans, or null when this plan is open-ended. */
function coverageEndOf(plans: { effectiveFrom: string }[], effectiveFrom: string): string | null {
  const later = plans
    .map((p) => p.effectiveFrom)
    .filter((key) => key > effectiveFrom)
    .sort((a, b) => a.localeCompare(b));
  return later[0] ?? null;
}

/**
 * Payslips whose period falls under this plan: from effectiveFrom until the next plan
 * (exclusive), or open-ended when there is no later plan.
 */
async function payslipsForPlanCoverage(
  conn: typeof db | Tx,
  employeeId: number,
  effectiveFrom: string,
  nextEffectiveFrom: string | null,
) {
  return conn
    .select({
      id: payslips.id,
      status: payslips.status,
      periodKey: payslips.periodKey,
    })
    .from(payslips)
    .where(
      and(
        eq(payslips.employeeId, employeeId),
        gte(payslips.periodKey, effectiveFrom),
        nextEffectiveFrom ? lt(payslips.periodKey, nextEffectiveFrom) : undefined,
        ne(payslips.status, 'voided'),
      ),
    );
}

function lockMeta(slips: { id: number; status: string; periodKey: string }[]): {
  isLocked: boolean;
  hasDraftPayslips: boolean;
  payslipsCount: number;
  draftPeriodKeys: string[];
} {
  return {
    isLocked: slips.some((s) => s.status === 'finalized' || s.status === 'paid'),
    hasDraftPayslips: slips.some((s) => s.status === 'draft'),
    payslipsCount: slips.length,
    draftPeriodKeys: [
      ...new Set(slips.filter((s) => s.status === 'draft').map((s) => s.periodKey)),
    ],
  };
}

/** Null `ruleId` on lines so commission rules (and the plan) can be deleted. Call only when unlocked. */
async function unlinkRuleIds(tx: Tx, ruleIds: number[]) {
  if (!ruleIds.length) return;
  await tx.update(payslipLines).set({ ruleId: null }).where(inArray(payslipLines.ruleId, ruleIds));
}

async function insertPlanRules(tx: Tx, planId: number, rules: z.infer<typeof ruleInput>[]) {
  if (!rules.length) return;
  await tx.insert(commissionRules).values(
    rules.map((rule, index) => ({
      planId,
      label: rule.label,
      invoiceTypes: JSON.stringify(rule.invoiceTypes),
      scope: 'own' as const,
      rateBp: toRateBp(rule.percent),
      sortOrder: index,
    })),
  );
}

const list = requirePermission('page:staff')
  .input(z.object({ includeInactive: z.coerce.boolean().optional().default(false) }))
  .handler(async ({ input }) => {
    const rows = await db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        department: employees.department,
        phone: employees.phone,
        nationalId: employees.nationalId,
        userId: employees.userId,
        userName: users.name,
        isActive: employees.isActive,
      })
      .from(employees)
      .leftJoin(users, eq(users.id, employees.userId))
      .where(input.includeInactive ? undefined : eq(employees.isActive, true))
      .orderBy(asc(employees.firstName), asc(employees.id));
    return { success: true as const, data: rows };
  });

const get = requirePermission('page:staff')
  .input(z.object({ id }))
  .handler(async ({ input }) => {
    const employee = await db.select().from(employees).where(eq(employees.id, input.id)).get();
    if (!employee) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });

    const plans = await db
      .select()
      .from(salaryPlans)
      .where(eq(salaryPlans.employeeId, input.id))
      .orderBy(desc(salaryPlans.effectiveFrom), desc(salaryPlans.id));
    const planIds = plans.map((plan) => plan.id);
    const rules = planIds.length
      ? await db
          .select()
          .from(commissionRules)
          .where(inArray(commissionRules.planId, planIds))
          .orderBy(asc(commissionRules.sortOrder), asc(commissionRules.id))
      : [];

    const plansWithMeta = await Promise.all(
      plans.map(async (plan) => {
        const slips = await payslipsForPlanCoverage(
          db,
          input.id,
          plan.effectiveFrom,
          coverageEndOf(plans, plan.effectiveFrom),
        );
        const meta = lockMeta(slips);
        return {
          ...plan,
          isLocked: meta.isLocked,
          hasDraftPayslips: meta.hasDraftPayslips,
          payslipsCount: meta.payslipsCount,
          rules: rules
            .filter((rule) => rule.planId === plan.id)
            .map((rule) => ({
              id: rule.id,
              label: rule.label,
              invoiceTypes: JSON.parse(rule.invoiceTypes) as string[],
              percent: rule.rateBp / 100,
            })),
        };
      }),
    );

    return {
      success: true as const,
      employee,
      plans: plansWithMeta,
    };
  });

const create = requirePermission('page:staff')
  .input(employeeInput)
  .handler(async ({ input }) => {
    const [created] = await db
      .insert(employees)
      .values({ ...input, nationalId: input.nationalId || null })
      .returning();
    return { success: true as const, employee: created };
  });

const update = requirePermission('page:staff')
  .input(employeeInput.extend({ id, isActive: z.coerce.boolean().optional() }))
  .handler(async ({ input }) => {
    const { id: employeeId, isActive, ...fields } = input;
    const [updated] = await db
      .update(employees)
      .set({
        ...fields,
        nationalId: fields.nationalId || null,
        ...(isActive === undefined ? {} : { isActive }),
        updatedAt: new Date(),
      })
      .where(eq(employees.id, employeeId))
      .returning();
    if (!updated) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });
    return { success: true as const, employee: updated };
  });

/**
 * Creates or replaces a salary plan for `effectiveFrom`.
 * Locked when a finalized/paid payslip falls under the plan's coverage; drafts are refreshed.
 */
const savePlan = requirePermission('page:staff')
  .input(planInput)
  .handler(async ({ input, context }) => {
    const employee = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.id, input.employeeId))
      .get();
    if (!employee) throw new ORPCError('NOT_FOUND', { message: 'کارمند یافت نشد' });

    const draftPeriodKeys = new Set<string>();

    const result = await db.transaction(async (tx) => {
      let existing: { id: number; effectiveFrom: string } | undefined;

      if (input.planId != null) {
        const byId = await tx
          .select({ id: salaryPlans.id, effectiveFrom: salaryPlans.effectiveFrom })
          .from(salaryPlans)
          .where(
            and(eq(salaryPlans.id, input.planId), eq(salaryPlans.employeeId, input.employeeId)),
          )
          .get();
        if (!byId) throw new ORPCError('NOT_FOUND', { message: 'طرح حقوق یافت نشد' });
        existing = byId;
      } else {
        existing = await tx
          .select({ id: salaryPlans.id, effectiveFrom: salaryPlans.effectiveFrom })
          .from(salaryPlans)
          .where(
            and(
              eq(salaryPlans.employeeId, input.employeeId),
              eq(salaryPlans.effectiveFrom, input.effectiveFrom),
            ),
          )
          .get();
      }

      // Other plan already occupying the target month (when renaming via planId).
      if (existing && existing.effectiveFrom !== input.effectiveFrom) {
        const conflict = await tx
          .select({ id: salaryPlans.id })
          .from(salaryPlans)
          .where(
            and(
              eq(salaryPlans.employeeId, input.employeeId),
              eq(salaryPlans.effectiveFrom, input.effectiveFrom),
              ne(salaryPlans.id, existing.id),
            ),
          )
          .get();
        if (conflict) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'برای این ماه قبلاً طرح دیگری ثبت شده است',
          });
        }
      }

      const allPlans = await tx
        .select({ id: salaryPlans.id, effectiveFrom: salaryPlans.effectiveFrom })
        .from(salaryPlans)
        .where(eq(salaryPlans.employeeId, input.employeeId))
        .orderBy(desc(salaryPlans.effectiveFrom), desc(salaryPlans.id));

      if (existing) {
        const slips = await payslipsForPlanCoverage(
          tx,
          input.employeeId,
          existing.effectiveFrom,
          coverageEndOf(allPlans, existing.effectiveFrom),
        );
        const meta = lockMeta(slips);
        if (meta.isLocked) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'برای این ماه فیش نهایی شده؛ طرح جدید را از ماه بعد اعمال کنید',
          });
        }
        for (const key of meta.draftPeriodKeys) draftPeriodKeys.add(key);

        // If the effective month moves, also refresh drafts under the new coverage start.
        if (existing.effectiveFrom !== input.effectiveFrom) {
          draftPeriodKeys.add(input.effectiveFrom);
        }

        const oldRules = await tx
          .select({ id: commissionRules.id })
          .from(commissionRules)
          .where(eq(commissionRules.planId, existing.id));
        await unlinkRuleIds(
          tx,
          oldRules.map((rule) => rule.id),
        );
        await tx.delete(salaryPlans).where(eq(salaryPlans.id, existing.id));
      }

      // The months the plan will cover from its (new) start must not be frozen either
      const newSlips = await payslipsForPlanCoverage(
        tx,
        input.employeeId,
        input.effectiveFrom,
        coverageEndOf(
          allPlans.filter((p) => p.id !== existing?.id),
          input.effectiveFrom,
        ),
      );
      const newMeta = lockMeta(newSlips);
      if (newMeta.isLocked) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'برای این ماه فیش نهایی شده؛ طرح جدید را از ماه بعد اعمال کنید',
        });
      }
      for (const key of newMeta.draftPeriodKeys) draftPeriodKeys.add(key);

      const [plan] = await tx
        .insert(salaryPlans)
        .values({
          employeeId: input.employeeId,
          baseSalary: input.baseSalary,
          effectiveFrom: input.effectiveFrom,
          createdByUserId: context.user?.id,
        })
        .returning();

      await insertPlanRules(tx, plan.id, input.rules);
      return { planId: plan.id };
    });

    for (const key of draftPeriodKeys) {
      await generatePayslipDraft(db, input.employeeId, periodKeyToDate(key));
    }

    return { success: true as const, planId: result.planId };
  });

/**
 * Deletes a salary plan that has no finalized/paid payslips in its coverage.
 * Draft payslips are rebuilt against the previous (or next) active plan.
 */
const deletePlan = requirePermission('page:staff')
  .input(z.object({ id }))
  .handler(async ({ input }) => {
    const plan = await db.select().from(salaryPlans).where(eq(salaryPlans.id, input.id)).get();
    if (!plan) throw new ORPCError('NOT_FOUND', { message: 'طرح حقوق یافت نشد' });

    const draftPeriodKeys = await db.transaction(async (tx) => {
      const allPlans = await tx
        .select({ id: salaryPlans.id, effectiveFrom: salaryPlans.effectiveFrom })
        .from(salaryPlans)
        .where(eq(salaryPlans.employeeId, plan.employeeId))
        .orderBy(desc(salaryPlans.effectiveFrom), desc(salaryPlans.id));
      const slips = await payslipsForPlanCoverage(
        tx,
        plan.employeeId,
        plan.effectiveFrom,
        coverageEndOf(allPlans, plan.effectiveFrom),
      );
      const meta = lockMeta(slips);
      if (meta.isLocked) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'این طرح دارای فیش نهایی است و قابل حذف نیست',
        });
      }

      const oldRules = await tx
        .select({ id: commissionRules.id })
        .from(commissionRules)
        .where(eq(commissionRules.planId, plan.id));
      await unlinkRuleIds(
        tx,
        oldRules.map((rule) => rule.id),
      );
      await tx.delete(salaryPlans).where(eq(salaryPlans.id, plan.id));
      return meta.draftPeriodKeys;
    });

    for (const key of draftPeriodKeys) {
      await generatePayslipDraft(db, plan.employeeId, periodKeyToDate(key));
    }

    return { success: true as const };
  });

/** Active staff names for the invoice «کارشناس مسئول» picker — needs invoice access, not staff admin. */
const options = requirePermission('page:invoices').handler(async () => {
  const rows = await db
    .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .where(eq(employees.isActive, true))
    .orderBy(asc(employees.firstName), asc(employees.id));
  return { success: true as const, data: rows };
});

export default {
  options,
  list,
  get,
  create,
  update,
  savePlan,
  deletePlan,
};
