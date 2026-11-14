import { describe, expect, it } from 'bun:test';
import { getApiHarness } from '@/server/test-utils/api-harness';

const harness = await getApiHarness();
const { admin, accountant, technician } = harness.clients;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

describe('banks API (real procedures, test DB)', () => {
  it('admin creates a bank, lists it, fetches it, updates it and deletes it', async () => {
    const name = unique('ملات');
    const cardNumber = `6037${String(seq).padStart(12, '0')}`;

    const created = await admin.banks.createOrUpdateBank({
      name,
      cardNumber,
      balance: 12_500_000,
    });
    expect(created.success).toBe(true);
    expect(created.bank.id).toBeGreaterThan(0);
    expect(created.bank.balance).toBe(12_500_000);
    expect(created.bank.cardNumber).toBe(cardNumber);

    const list = await admin.banks.getBanks({
      page: 1,
      pageSize: 50,
      search: name,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.data.some((b) => b.id === created.bank.id)).toBe(true);

    const one = await admin.banks.getBank({ id: created.bank.id });
    expect(one.bank.name).toBe(name);

    const updated = await admin.banks.createOrUpdateBank({
      id: created.bank.id,
      name: `${name}-به‌روز`,
      cardNumber,
      balance: 20_000_000,
    });
    expect(updated.bank.name).toBe(`${name}-به‌روز`);
    expect(updated.bank.balance).toBe(20_000_000);

    const deleted = await admin.banks.deleteBank({ id: created.bank.id });
    expect(deleted.success).toBe(true);
    await expect(admin.banks.getBank({ id: created.bank.id })).rejects.toThrow();
  });

  it('getBank returns not-found for a missing id', async () => {
    await expect(admin.banks.getBank({ id: 999_999_999 })).rejects.toThrow();
  });

  it('accountant can read banks but cannot create or delete', async () => {
    const list = await accountant.banks.getBanks({
      page: 1,
      pageSize: 20,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.success).toBe(true);
    expect(Array.isArray(list.data)).toBe(true);

    await expect(
      accountant.banks.createOrUpdateBank({
        name: unique('ممنوع'),
        cardNumber: '6219860000000001',
        balance: 1,
      }),
    ).rejects.toThrow(/دسترسی/);

    await expect(accountant.banks.deleteBank({ id: harness.bank.id })).rejects.toThrow(/دسترسی/);
  });

  it('technician can read banks but cannot write', async () => {
    const list = await technician.banks.getBanks({
      page: 1,
      pageSize: 10,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.success).toBe(true);
    // They pick a bank but never see the shop's money
    expect(list.data.length).toBeGreaterThan(0);
    expect(list.data.every((b) => b.balance === null)).toBe(true);
    expect((await technician.banks.getBank({ id: harness.bank.id })).bank.balance).toBeNull();

    await expect(
      technician.banks.createOrUpdateBank({
        name: unique('تکنسین'),
        cardNumber: '6219860000000002',
        balance: 0,
      }),
    ).rejects.toThrow(/دسترسی/);
  });

  it('search matches bank name or card number', async () => {
    const name = unique('سپه-جستجو');
    const cardNumber = `6273${String(Date.now()).slice(-12)}`;
    const created = await admin.banks.createOrUpdateBank({
      name,
      cardNumber,
      balance: 1000,
    });

    const byName = await admin.banks.getBanks({
      page: 1,
      pageSize: 50,
      search: name.slice(0, 8),
      sort: { field: 'id', direction: 'desc' },
    });
    expect(byName.data.some((b) => b.id === created.bank.id)).toBe(true);

    const byCard = await admin.banks.getBanks({
      page: 1,
      pageSize: 50,
      search: cardNumber.slice(0, 8),
      sort: { field: 'id', direction: 'desc' },
    });
    expect(byCard.data.some((b) => b.id === created.bank.id)).toBe(true);

    await admin.banks.deleteBank({ id: created.bank.id });
  });
});
