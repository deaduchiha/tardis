import type { AppDb } from './purchases';
import { ORPCError } from '@orpc/server';
import { eq, inArray } from 'drizzle-orm';
import { validateShares, type StaffShare } from '@/lib/invoice-staff';
import { employees, invoiceStaff } from '@/server/db/schema';
import { assertActiveEmployee } from './payroll';

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type Db = AppDb | Tx;

export interface InvoiceStaffEntry extends StaffShare {
  name: string;
}

/**
 * Replaces who worked on an invoice. Shares must add up to 100%. Only newly added people must be
 * active, so an old invoice keeps saving after one of its technicians is deactivated.
 */
export async function replaceInvoiceStaff(db: Db, invoiceId: number, staff: StaffShare[]) {
  const error = validateShares(staff);
  if (error) throw new ORPCError('BAD_REQUEST', { message: error });

  const current = await db
    .select({ employeeId: invoiceStaff.employeeId })
    .from(invoiceStaff)
    .where(eq(invoiceStaff.invoiceId, invoiceId));
  const already = new Set(current.map((row) => row.employeeId));
  for (const share of staff) {
    if (!already.has(share.employeeId)) await assertActiveEmployee(db, share.employeeId);
  }

  await db.delete(invoiceStaff).where(eq(invoiceStaff.invoiceId, invoiceId));
  if (staff.length) {
    await db.insert(invoiceStaff).values(staff.map((share) => ({ invoiceId, ...share })));
  }
}

/** Technicians (with names and shares) for several invoices at once. */
export async function listInvoiceStaff(db: Db, invoiceIds: number[]) {
  const result = new Map<number, InvoiceStaffEntry[]>();
  if (!invoiceIds.length) return result;
  const rows = await db
    .select({
      invoiceId: invoiceStaff.invoiceId,
      employeeId: invoiceStaff.employeeId,
      shareBp: invoiceStaff.shareBp,
      firstName: employees.firstName,
      lastName: employees.lastName,
    })
    .from(invoiceStaff)
    .innerJoin(employees, eq(employees.id, invoiceStaff.employeeId))
    .where(inArray(invoiceStaff.invoiceId, invoiceIds))
    .orderBy(invoiceStaff.id);
  for (const row of rows) {
    const list = result.get(row.invoiceId) ?? [];
    list.push({
      employeeId: row.employeeId,
      shareBp: row.shareBp,
      name: `${row.firstName} ${row.lastName}`.trim(),
    });
    result.set(row.invoiceId, list);
  }
  return result;
}
