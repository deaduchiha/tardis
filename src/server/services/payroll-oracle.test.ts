import type { AppDb } from './purchases';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { equalShares, type StaffShare } from '@/lib/invoice-staff';
import {
  commissionRules,
  employees,
  invoices,
  invoiceStaff,
  salaryPlans,
} from '@/server/db/schema';
import { createTestDb } from '@/server/test-utils/test-db';
import { listUnassignedPaidInvoices, payPeriodFor, previewPayslip } from './payroll';

/**
 * Randomized cross-check: the payroll service must agree with a straightforward re-implementation
 * of the rules written from raw rows, for every employee and month. Seeded, so failures reproduce.
 */
let db: AppDb;
let cleanup: () => void;
let seed = 987_654_321;
const rnd = () => (seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) / 0x7fffffff;
const int = (max: number) => Math.floor(rnd() * max);

const TYPES = ['sell', 'service', 'repair'] as const;
const RULE_SPECS = [
  [
    { types: ['service'], rate: 5000 },
    { types: ['sell'], rate: 3000 },
  ],
  [{ types: ['service', 'repair'], rate: 1000 }],
  [{ types: ['sell'], rate: 700 }],
  [
    { types: ['repair'], rate: 2500 },
    { types: ['service'], rate: 1500 },
  ],
  [],
  [{ types: ['sell', 'service', 'repair'], rate: 333 }],
] as const;

const empIds: number[] = [];
const baseOf = (index: number) => 1_000_000 * (index + 1);
const now = new Date();
const thisMonth = payPeriodFor(now);
const lastMonth = payPeriodFor(new Date(thisMonth.start.getTime() - 3 * 86_400_000));

interface Row {
  id: number;
  type: string;
  totalPrice: number;
  costAmount: number | null;
  repairIsConsumable: boolean;
  staff: StaffShare[];
  month: 'this' | 'last';
}
const model: Row[] = [];

beforeAll(async () => {
  ({ db, cleanup } = await createTestDb());
  for (const [index, spec] of RULE_SPECS.entries()) {
    const employee = (
      await db
        .insert(employees)
        .values({ firstName: `emp${index}`, lastName: 'x' })
        .returning()
    )[0]!;
    empIds.push(employee.id);
    const plan = (
      await db
        .insert(salaryPlans)
        .values({ employeeId: employee.id, baseSalary: baseOf(index), effectiveFrom: '1300-01' })
        .returning()
    )[0]!;
    for (const [order, rule] of spec.entries()) {
      await db.insert(commissionRules).values({
        planId: plan.id,
        label: `r${order}`,
        invoiceTypes: JSON.stringify(rule.types),
        scope: 'own',
        rateBp: rule.rate,
        sortOrder: order,
      });
    }
  }

  for (let i = 0; i < 300; i++) {
    const type = TYPES[int(3)]!;
    const month = rnd() < 0.5 ? 'this' : 'last';
    const period = month === 'this' ? thisMonth : lastMonth;
    const totalPrice = 100_000 + int(9_000_000);
    const costKnown = rnd() > 0.1;
    const costAmount = costKnown ? int(totalPrice + 2_000_000) : null; // some jobs lose money
    const repairIsConsumable = type === 'repair' && rnd() < 0.1;
    const paid = rnd() > 0.15;
    const [row] = await db
      .insert(invoices)
      .values({
        type,
        status: paid ? 'paid' : 'draft',
        totalPrice,
        costAmount,
        costSource: 'manual',
        repairIsConsumable,
        // Some older paid invoices never got a delivery date
        deliveryDate: rnd() < 0.1 ? null : new Date(period.start.getTime() + int(20) * 86_400_000),
        createdDate: new Date(period.start.getTime() + 3600_000),
      })
      .returning();
    let staff: StaffShare[] = [];
    if (rnd() > 0.25) {
      const count = 1 + int(3);
      const people = [...empIds].sort(() => rnd() - 0.5).slice(0, count);
      staff = equalShares(people);
      if (count > 1 && rnd() < 0.5) {
        const lead = 2000 + int(6000);
        const others = equalShares(people.slice(1)).map((s) => ({
          employeeId: s.employeeId,
          shareBp: Math.floor(((10_000 - lead) * s.shareBp) / 10_000),
        }));
        const drift = 10_000 - lead - others.reduce((sum, s) => sum + s.shareBp, 0);
        others[0]!.shareBp += drift;
        staff = [{ employeeId: people[0]!, shareBp: lead }, ...others];
      }
      await db.insert(invoiceStaff).values(staff.map((s) => ({ invoiceId: row!.id, ...s })));
    }
    model.push({ id: row!.id, type, totalPrice, costAmount, repairIsConsumable, staff, month });
    // delivery date null → counts by creation date, which is in the same month by construction
    void paid;
  }
});

afterAll(() => cleanup());

const paidIds = new Set<number>();
async function loadPaid() {
  if (paidIds.size) return;
  for (const row of await db.select({ id: invoices.id, status: invoices.status }).from(invoices)) {
    if (row.status === 'paid') paidIds.add(row.id);
  }
}

function oracle(employeeIndex: number, month: 'this' | 'last') {
  const employeeId = empIds[employeeIndex]!;
  let net = baseOf(employeeIndex);
  for (const rule of RULE_SPECS[employeeIndex]!) {
    let basis = 0;
    for (const row of model) {
      if (row.month !== month || !paidIds.has(row.id)) continue;
      if (!(rule.types as readonly string[]).includes(row.type)) continue;
      if (row.type === 'repair' && row.repairIsConsumable) continue;
      // Only a sale needs a known cost; an empty job cost is 0
      if (row.costAmount === null && row.type === 'sell') continue;
      const share = row.staff.find((s) => s.employeeId === employeeId);
      if (!share) continue;
      basis += Math.trunc(((row.totalPrice - (row.costAmount ?? 0)) * share.shareBp) / 10_000);
    }
    net += Math.floor((Math.max(0, basis) * rule.rate) / 10_000);
  }
  return net;
}

describe('payroll vs an independent oracle (300 random invoices, 6 employees, 2 months)', () => {
  it('every employee-month matches exactly', async () => {
    await loadPaid();
    let withCommission = 0;
    for (const month of ['this', 'last'] as const) {
      const day = (month === 'this' ? thisMonth : lastMonth).start;
      for (const [index, employeeId] of empIds.entries()) {
        const got = await previewPayslip(db, employeeId, day);
        expect(got.netAmount).toBe(oracle(index, month));
        if (got.netAmount > baseOf(index)) withCommission++;
      }
    }
    // The data really exercises commissions (not a vacuous pass)
    expect(withCommission).toBeGreaterThan(5);
  });

  it('the unassigned list is exactly the paid jobs nobody worked on', async () => {
    await loadPaid();
    for (const month of ['this', 'last'] as const) {
      const period = month === 'this' ? thisMonth : lastMonth;
      const expected = model
        .filter((row) => row.month === month && paidIds.has(row.id) && row.staff.length === 0)
        .map((row) => row.id)
        .sort((a, b) => a - b);
      const got = (await listUnassignedPaidInvoices(db, period.start, period.end))
        .map((row) => row.id)
        .sort((a, b) => a - b);
      expect(got).toEqual(expected);
    }
  });

  it('shares of every assigned invoice add up to exactly 100%', () => {
    for (const row of model) {
      if (!row.staff.length) continue;
      expect(row.staff.reduce((sum, s) => sum + s.shareBp, 0)).toBe(10_000);
    }
  });

  it('a 100% rule can never pay out more than the jobs earned, however they are split', async () => {
    await loadPaid();
    // Employee 5 has a 3.33% rule on everything; re-check the invariant on the model itself:
    // summing each person's truncated share never exceeds the invoice profit
    for (const row of model) {
      if (!row.staff.length || row.costAmount === null) continue;
      const profit = row.totalPrice - row.costAmount;
      const paidOut = row.staff.reduce(
        (sum, s) => sum + Math.trunc((profit * s.shareBp) / 10_000),
        0,
      );
      if (profit >= 0) expect(paidOut).toBeLessThanOrEqual(profit);
      else expect(paidOut).toBeGreaterThanOrEqual(profit);
    }
  });
});
