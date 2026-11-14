import { describe, expect, it } from 'bun:test';
import { getApiHarness } from '@/server/test-utils/api-harness';

const harness = await getApiHarness();
const { admin, accountant, technician } = harness.clients;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

describe('products API (real procedures, test DB)', () => {
  it('creates an ordinary product, lists it, fetches it, updates and deletes', async () => {
    const name = unique('گوشی');
    const created = await admin.products.createOrUpdateProduct({
      name,
      category: 'new',
      hasSubProducts: false,
      qty: 10,
      boughtPrice: 8_000_000,
      price: 10_000_000,
    });
    expect(created.success).toBe(true);
    expect(created.product.id).toBeGreaterThan(0);
    expect(created.product.price).toBe(10_000_000);
    expect(created.product.boughtPrice).toBe(8_000_000);

    const list = await admin.products.getProducts({
      page: 1,
      pageSize: 50,
      search: name,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.data.some((p) => p.id === created.product.id)).toBe(true);

    const one = await admin.products.getProduct({ id: created.product.id });
    expect(one.product.name).toBe(name);

    const updated = await admin.products.createOrUpdateProduct({
      id: created.product.id,
      name: `${name}-به‌روز`,
      category: 'accessory',
      qty: 12,
      boughtPrice: 8_500_000,
      price: 11_000_000,
    });
    expect(updated.product.category).toBe('accessory');
    expect(updated.product.price).toBe(11_000_000);

    await admin.products.deleteProduct({ id: created.product.id });
    await expect(admin.products.getProduct({ id: created.product.id })).rejects.toThrow();
  });

  it('creates a serialized product with units and aggregates inventory', async () => {
    const name = unique('لپ‌تاپ-سریال');
    const created = await admin.products.createOrUpdateProduct({
      name,
      category: 'secondHand',
      hasSubProducts: true,
      qty: 0,
      boughtPrice: 0,
      price: 25_000_000,
    });
    expect(created.product.hasSubProducts).toBe(true);

    const unit1 = await admin.products.createOrUpdateProductUnit({
      productId: created.product.id,
      serialNumber: `SN-${unique('A')}`,
      price: 25_000_000,
      boughtPrice: 18_000_000,
    });
    expect(unit1.item.id).toBeGreaterThan(0);
    expect(unit1.item.status).toBe('in_stock');

    const unit2 = await admin.products.createOrUpdateProductUnit({
      productId: created.product.id,
      serialNumber: `SN-${unique('B')}`,
      price: 26_000_000,
      boughtPrice: 19_000_000,
    });
    expect(unit2.item.id).toBeGreaterThan(0);

    const units = await admin.products.getProductUnits({
      productId: created.product.id,
      page: 1,
      pageSize: 50,
    });
    expect(units.items.some((u) => u.id === unit1.item.id)).toBe(true);
    expect(units.items.some((u) => u.id === unit2.item.id)).toBe(true);
    expect(units.pagination.total).toBeGreaterThanOrEqual(2);

    const productList = await admin.products.getProducts({
      page: 1,
      pageSize: 50,
      search: name,
      sort: { field: 'id', direction: 'desc' },
    });
    const row = productList.data.find((p) => p.id === created.product.id)!;
    expect(row.qty).toBeGreaterThanOrEqual(2);

    await admin.products.deleteProductUnit({ id: unit1.item.id });
    await admin.products.deleteProductUnit({ id: unit2.item.id });
    await admin.products.deleteProduct({ id: created.product.id });
  });

  it('bulkUpdatePrices raises selected products by percent', async () => {
    const name = unique('بالک');
    const created = await admin.products.createOrUpdateProduct({
      name,
      category: 'new',
      qty: 1,
      boughtPrice: 1_000_000,
      price: 10_000_000,
    });

    const result = await admin.products.bulkUpdatePrices({
      scope: 'selected',
      productIds: [created.product.id],
      mode: 'percent',
      direction: 'increase',
      value: 10,
    });
    expect(result.updatedCount).toBe(1);

    const one = await admin.products.getProduct({ id: created.product.id });
    expect(one.product.price).toBe(11_000_000);

    await admin.products.deleteProduct({ id: created.product.id });
  });

  it('bulkUpdatePrices rejects empty selection and percent over 100', async () => {
    await expect(
      admin.products.bulkUpdatePrices({
        scope: 'selected',
        productIds: [],
        mode: 'percent',
        direction: 'increase',
        value: 10,
      }),
    ).rejects.toThrow();

    await expect(
      admin.products.bulkUpdatePrices({
        scope: 'all',
        mode: 'percent',
        direction: 'increase',
        value: 150,
      }),
    ).rejects.toThrow(/۱۰۰/);
  });

  it('technician can read products but cannot write; accountant can write', async () => {
    const list = await technician.products.getProducts({
      page: 1,
      pageSize: 10,
      sort: { field: 'id', direction: 'desc' },
    });
    expect(list.success).toBe(true);
    // A hidden cost must not leak through filters or sorting either
    await expect(
      technician.products.getProducts({
        page: 1,
        pageSize: 10,
        filters: { boughtPrice: { gte: 1 } },
      }),
    ).rejects.toThrow(/دسترسی/);
    await expect(
      technician.products.getProducts({
        page: 1,
        pageSize: 10,
        sort: { field: 'boughtPrice', direction: 'desc' },
      }),
    ).rejects.toThrow(/دسترسی/);

    await expect(
      technician.products.createOrUpdateProduct({
        name: unique('ممنوع'),
        category: 'new',
        price: 1000,
      }),
    ).rejects.toThrow(/دسترسی/);

    const name = unique('حسابدار-محصول');
    const created = await accountant.products.createOrUpdateProduct({
      name,
      category: 'accessory',
      qty: 3,
      boughtPrice: 100,
      price: 200,
    });
    expect(created.product.id).toBeGreaterThan(0);
    await accountant.products.deleteProduct({ id: created.product.id });
  });

  it('getProduct returns not-found for missing id', async () => {
    await expect(admin.products.getProduct({ id: 999_999_999 })).rejects.toThrow();
  });
});
