import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import z from 'zod';
import { COMMISSION_INVOICE_TYPES } from '@/server/services/payroll';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { commissionRules, employees, payslipLines, salaryPlans, users } from '@/server/db/schema';

const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const id = z.coerce.number().int().min(1);
/** Jalali month key `YYYY-MM`, e.g. 1405-07 */
const periodKey = z.string().regex(/^\d{4}-\d{2}$/, 'ماه نامعتبر است');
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
  scope: z.enum(['own', 'all']).default('own'),
  /** Percent with up to two decimals, stored as basis points (50 → 5000). */
  percent: z.coerce.number().min(0).max(100),
});

const planInput = z.object({
  employeeId: id,
  baseSalary: money,
  effectiveFrom: periodKey,
  rules: z.array(ruleInput).max(20),
});

function toRateBp(percent: number) {
  return Math.round(percent * 100);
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

    return {
      success: true as const,
      employee,
      plans: plans.map((plan) => ({
        ...plan,
        rules: rules
          .filter((rule) => rule.planId === plan.id)
          .map((rule) => ({
            id: rule.id,
            label: rule.label,
            invoiceTypes: JSON.parse(rule.invoiceTypes) as string[],
            scope: rule.scope,
            percent: rule.rateBp / 100,
          })),
      })),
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
 * Saves the salary plan that takes effect in `effectiveFrom`.
 * Plans for earlier months are never edited, so past payslips keep their terms.
 * Replacing a plan of the same month is refused once a payslip has used its rules.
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

    return db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: salaryPlans.id })
        .from(salaryPlans)
        .where(
          and(
            eq(salaryPlans.employeeId, input.employeeId),
            eq(salaryPlans.effectiveFrom, input.effectiveFrom),
          ),
        )
        .get();

      if (existing) {
        const oldRules = await tx
          .select({ id: commissionRules.id })
          .from(commissionRules)
          .where(eq(commissionRules.planId, existing.id));
        const used = oldRules.length
          ? await tx
              .select({ id: payslipLines.id })
              .from(payslipLines)
              .where(
                inArray(
                  payslipLines.ruleId,
                  oldRules.map((rule) => rule.id),
                ),
              )
              .get()
          : undefined;
        if (used) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'برای این ماه فیش صادر شده؛ طرح جدید را از ماه بعد اعمال کنید',
          });
        }
        await tx.delete(salaryPlans).where(eq(salaryPlans.id, existing.id));
      }

      const [plan] = await tx
        .insert(salaryPlans)
        .values({
          employeeId: input.employeeId,
          baseSalary: input.baseSalary,
          effectiveFrom: input.effectiveFrom,
          createdByUserId: context.user?.id,
        })
        .returning();

      if (input.rules.length) {
        await tx.insert(commissionRules).values(
          input.rules.map((rule, index) => ({
            planId: plan.id,
            label: rule.label,
            invoiceTypes: JSON.stringify(rule.invoiceTypes),
            scope: rule.scope,
            rateBp: toRateBp(rule.percent),
            sortOrder: index,
          })),
        );
      }
      return { success: true as const, planId: plan.id };
    });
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
};
