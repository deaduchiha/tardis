import { describe, expect, it } from 'bun:test';
import { getApiHarness } from '@/server/test-utils/api-harness';

const harness = await getApiHarness();
const { admin, accountant, technician } = harness.clients;

let seq = 0;
const uniqueNote = () => `note-${Date.now()}-${++seq}`;

describe('checks API (real procedures, test DB)', () => {
  it('creates a batch of checks, lists them, updates status, and deletes', async () => {
    const noteA = uniqueNote();
    const noteB = uniqueNote();
    const d1 = new Date('2026-04-01T00:00:00Z');
    const d2 = new Date('2026-05-15T00:00:00Z');

    const created = await admin.checks.createMany({
      checks: [
        { checkDate: d1, amount: 5_000_000, notes: noteA },
        { checkDate: d2, amount: 8_500_000, notes: noteB },
      ],
    });
    expect(created.success).toBe(true);
    expect(created.checks).toHaveLength(2);
    expect(created.checks.every((c) => c.status === 'pending')).toBe(true);
    expect(created.checks.every((c) => c.createdByUserId === harness.people.admin.id)).toBe(true);

    const list = await admin.checks.list({
      status: 'pending',
      page: 1,
      pageSize: 100,
    });
    const ids = new Set(created.checks.map((c) => c.id));
    expect(list.data.filter((r) => ids.has(r.id))).toHaveLength(2);

    const first = created.checks[0]!;
    const cleared = await admin.checks.update({
      id: first.id,
      checkDate: first.checkDate,
      amount: first.amount,
      status: 'cleared',
      notes: first.notes,
    });
    expect(cleared.check.status).toBe('cleared');

    const clearedList = await admin.checks.list({ status: 'cleared', page: 1, pageSize: 100 });
    expect(clearedList.data.some((r) => r.id === first.id)).toBe(true);

    const second = created.checks[1]!;
    const bounced = await admin.checks.update({
      id: second.id,
      checkDate: second.checkDate,
      amount: second.amount,
      status: 'bounced',
      notes: 'برگشت بانکی',
    });
    expect(bounced.check.status).toBe('bounced');

    const bouncedList = await admin.checks.list({ status: 'bounced', page: 1, pageSize: 100 });
    expect(bouncedList.data.some((r) => r.id === second.id)).toBe(true);

    await admin.checks.delete({ id: first.id });
    await admin.checks.delete({ id: second.id });
    await expect(
      admin.checks.update({
        id: first.id,
        checkDate: d1,
        amount: 1,
        status: 'pending',
      }),
    ).rejects.toThrow(/چک/);
  });

  it('filters by date range', async () => {
    const note = uniqueNote();
    const early = new Date('2025-01-10T00:00:00Z');
    const late = new Date('2026-12-20T00:00:00Z');
    const created = await admin.checks.createMany({
      checks: [
        { checkDate: early, amount: 1_000_000, notes: note },
        { checkDate: late, amount: 2_000_000, notes: note },
      ],
    });

    const in2026 = await admin.checks.list({
      status: 'all',
      fromDate: new Date('2026-01-01T00:00:00Z'),
      toDate: new Date('2026-12-31T23:59:59Z'),
      page: 1,
      pageSize: 100,
    });
    const ids = new Set(created.checks.map((c) => c.id));
    const matched = in2026.data.filter((r) => ids.has(r.id));
    expect(matched).toHaveLength(1);
    expect(matched[0]!.amount).toBe(2_000_000);

    await Promise.all(created.checks.map((c) => admin.checks.delete({ id: c.id })));
  });

  it('rejects zero or negative check amounts', async () => {
    await expect(
      admin.checks.createMany({
        checks: [{ checkDate: new Date(), amount: 0 }],
      }),
    ).rejects.toThrow();

    await expect(
      admin.checks.createMany({
        checks: [{ checkDate: new Date(), amount: -100 }],
      }),
    ).rejects.toThrow();
  });

  it('accountant can manage checks; technician cannot', async () => {
    const created = await accountant.checks.createMany({
      checks: [{ checkDate: new Date('2026-06-01T00:00:00Z'), amount: 3_000_000 }],
    });
    expect(created.checks).toHaveLength(1);
    expect(created.checks[0]!.createdByUserId).toBe(harness.people.accountant.id);

    const list = await accountant.checks.list({ status: 'all', page: 1, pageSize: 20 });
    expect(list.success).toBe(true);

    await accountant.checks.delete({ id: created.checks[0]!.id });

    await expect(
      technician.checks.createMany({
        checks: [{ checkDate: new Date(), amount: 1_000 }],
      }),
    ).rejects.toThrow(/دسترسی/);

    await expect(technician.checks.list({ status: 'all', page: 1, pageSize: 10 })).rejects.toThrow(
      /دسترسی/,
    );
  });

  it('deleteCheck returns not-found for missing id', async () => {
    await expect(admin.checks.delete({ id: 999_999_999 })).rejects.toThrow(/چک/);
  });
});
