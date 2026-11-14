import { describe, expect, it } from 'bun:test';
import { getApiHarness } from '@/server/test-utils/api-harness';

const harness = await getApiHarness();
const { admin, accountant, technician } = harness.clients;

let seq = 0;
const uniquePhone = () =>
  `09${String(Date.now()).slice(-8)}${String(++seq).padStart(1, '0')}`.slice(0, 11);

describe('customers API (real procedures, test DB)', () => {
  it('creates, lists, fetches, updates and deletes a customer', async () => {
    const phone = uniquePhone();
    const created = await admin.customers.createOrUpdateCustomer({
      firstName: 'رضا',
      lastName: 'تستی',
      phone,
      address: 'تهران',
      gender: 'male',
      isPartner: false,
    });
    expect(created.success).toBe(true);
    expect(created.customer.id).toBeGreaterThan(0);
    expect(created.customer.firstName).toBe('رضا');
    expect(created.customer.phone).toBe(phone);

    const list = await admin.customers.getCustomers({
      page: 1,
      pageSize: 50,
      search: 'رضا',
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.data.some((c) => c.id === created.customer.id)).toBe(true);

    const byPhone = await admin.customers.getCustomers({
      page: 1,
      pageSize: 50,
      search: phone,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(byPhone.data.some((c) => c.id === created.customer.id)).toBe(true);

    // An exact phone filter keeps the leading zero (it is text, not a date or number)
    const exact = await admin.customers.getCustomers({
      page: 1,
      pageSize: 50,
      filters: { phone: { eq: phone } },
    });
    expect(exact.data.map((c) => c.id)).toEqual([created.customer.id]);

    const one = await admin.customers.getCustomer({ id: created.customer.id });
    expect(one.customer.lastName).toBe('تستی');

    const updated = await admin.customers.createOrUpdateCustomer({
      id: created.customer.id,
      firstName: 'رضا',
      lastName: 'به‌روز',
      phone,
      address: 'اصفهان',
      isPartner: true,
    });
    expect(updated.customer.lastName).toBe('به‌روز');
    expect(updated.customer.isPartner).toBe(true);
    expect(updated.customer.address).toBe('اصفهان');

    const deleted = await admin.customers.deleteCustomer({ id: created.customer.id });
    expect(deleted.success).toBe(true);
    await expect(admin.customers.getCustomer({ id: created.customer.id })).rejects.toThrow();
  });

  it('rejects duplicate phone numbers', async () => {
    const phone = uniquePhone();
    await admin.customers.createOrUpdateCustomer({
      firstName: 'اول',
      lastName: 'مشتری',
      phone,
    });
    await expect(
      admin.customers.createOrUpdateCustomer({
        firstName: 'دوم',
        lastName: 'مشتری',
        phone,
      }),
    ).rejects.toThrow(/شماره تماس/);
  });

  it('getCustomer returns not-found for missing id', async () => {
    await expect(admin.customers.getCustomer({ id: 999_999_999 })).rejects.toThrow();
  });

  it('accountant manages customers; technician can read but not write or delete', async () => {
    const created = await accountant.customers.createOrUpdateCustomer({
      firstName: 'حسابدار',
      lastName: 'مشتری',
      phone: uniquePhone(),
    });
    expect(created.customer.id).toBeGreaterThan(0);

    await expect(
      technician.customers.createOrUpdateCustomer({
        firstName: 'تکنسین',
        lastName: 'مشتری',
        phone: uniquePhone(),
      }),
    ).rejects.toThrow();
    await expect(
      technician.customers.deleteCustomer({ id: created.customer.id }),
    ).rejects.toThrow();
    // Technicians still read customers: their repair-request form needs the picker
    const read = await technician.customers.getCustomer({ id: created.customer.id });
    expect(read.customer.id).toBe(created.customer.id);

    await accountant.customers.deleteCustomer({ id: created.customer.id });
  });

  it('can mark a customer as supplier', async () => {
    const phone = uniquePhone();
    const created = await admin.customers.createOrUpdateCustomer({
      firstName: 'تأمین‌کننده',
      lastName: 'تست',
      phone,
      isSupplier: true,
    });
    expect(created.customer.isSupplier).toBe(true);

    const updated = await admin.customers.createOrUpdateCustomer({
      id: created.customer.id,
      firstName: 'تأمین‌کننده',
      lastName: 'تست',
      phone,
      isSupplier: false,
    });
    expect(updated.customer.isSupplier).toBe(false);

    await admin.customers.deleteCustomer({ id: created.customer.id });
  });
});
