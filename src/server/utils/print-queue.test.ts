import { describe, expect, it } from 'bun:test';
import { hasPermission } from '@/constants/permissions';
import { mergeReceiptCopy, toStoredReceiptCopy } from '@/lib/receipt-copy';
import { createSerialQueue } from './print-queue';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('createSerialQueue', () => {
  it('runs jobs one at a time in submission order', async () => {
    const queue = createSerialQueue();
    const events: string[] = [];
    let running = 0;
    let maxRunning = 0;

    const job = (name: string, ms: number) =>
      queue.run(async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        events.push(`start:${name}`);
        await sleep(ms);
        events.push(`end:${name}`);
        running--;
        return name;
      });

    // Simulates three PCs pressing Print at the same moment
    const results = await Promise.all([job('a', 30), job('b', 5), job('c', 10)]);

    expect(results).toEqual(['a', 'b', 'c']);
    expect(maxRunning).toBe(1);
    expect(events).toEqual(['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
    expect(queue.pending).toBe(0);
  });

  it('keeps going after a failed job and reports the failure to its caller', async () => {
    const queue = createSerialQueue();
    const failed = queue.run(async () => {
      throw new Error('printer offline');
    });
    const next = queue.run(async () => 'printed');

    expect(failed).rejects.toThrow('printer offline');
    expect(await next).toBe('printed');
    expect(queue.pending).toBe(0);
  });

  it('tracks pending jobs', async () => {
    const queue = createSerialQueue();
    const p1 = queue.run(() => sleep(10));
    const p2 = queue.run(() => sleep(10));
    expect(queue.pending).toBe(2);
    await Promise.all([p1, p2]);
    expect(queue.pending).toBe(0);
  });
});

describe('receipt copy (shared host settings)', () => {
  it('fills defaults and uses host branding name', () => {
    const copy = mergeReceiptCopy({}, 'فروشگاه نمونه');
    expect(copy.storeName).toBe('فروشگاه نمونه');
    expect(copy.itemsLabel).toBe('اقلام');
    expect(copy.showDescription).toBe(false);
  });

  it('prefers saved values and store-name override', () => {
    const copy = mergeReceiptCopy(
      { itemsLabel: 'کالاها', storeNameOverride: 'شعبه ۲', showDescription: true },
      'تاردیس',
    );
    expect(copy.storeName).toBe('شعبه ۲');
    expect(copy.itemsLabel).toBe('کالاها');
    expect(copy.showDescription).toBe(true);
  });

  it('only stores a store-name override when it differs from branding', () => {
    const base = mergeReceiptCopy({}, 'تاردیس');
    expect(toStoredReceiptCopy(base, 'تاردیس').storeNameOverride).toBeUndefined();
    expect(toStoredReceiptCopy({ ...base, storeName: 'شعبه ۲' }, 'تاردیس').storeNameOverride).toBe(
      'شعبه ۲',
    );
  });

  it('round-trips through stored form', () => {
    const edited = { ...mergeReceiptCopy({}, 'تاردیس'), footerNote: 'متن جدید', storeName: 'X' };
    expect(mergeReceiptCopy(toStoredReceiptCopy(edited, 'تاردیس'), 'تاردیس')).toEqual(edited);
  });
});

describe('print permissions', () => {
  it('lets sales roles print but not technicians', () => {
    expect(hasPermission('sudo', 'api:print')).toBe(true);
    expect(hasPermission('admin', 'api:print')).toBe(true);
    expect(hasPermission('accountant', 'api:print')).toBe(true);
    expect(hasPermission('technician', 'api:print')).toBe(false);
  });

  it('limits printer/receipt settings to sudo and admin', () => {
    expect(hasPermission('sudo', 'api:print:settings')).toBe(true);
    expect(hasPermission('admin', 'api:print:settings')).toBe(true);
    expect(hasPermission('accountant', 'api:print:settings')).toBe(false);
    expect(hasPermission('technician', 'api:print:settings')).toBe(false);
  });
});
