import type { CampaignInput } from './customer-club';
import { beforeEach, describe, expect, it } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { getApiHarness, TOKENS } from '@/server/test-utils/api-harness';
import {
  customers,
  invoices,
  smsCampaigns,
  smsFulfillment,
  smsMessages,
  smsSuppressions,
  smsTemplates,
} from '@/server/db/schema';
import { Kavenegar, SmsProviderError, type ProviderEntry } from './sms-provider';
const harness = await getApiHarness();
const service = await import('./customer-club');
const handlers = (await import('@/server/api/handlers/customer-club')).default;
const client = (role: keyof typeof TOKENS) =>
  createRouterClient(
    { club: handlers },
    { context: { reqHeaders: new Headers({ Authorization: `Bearer ${TOKENS[role]}` }) } },
  ).club;
let sequence = 0;
const unique = () => `sms-${Date.now()}-${++sequence}`;
const config = service.clubSettingsSchema.parse({
  enabled: true,
  sender: '10001234',
  shopName: 'تاردیس',
  shopPhone: '02112345678',
  pickupHours: '۱۰ تا ۱۸',
  unsubscribeText: 'لغو ۱۱',
  optOutVerified: true,
  serviceRouteVerified: true,
  partPriceRials: 100,
  campaignCapRials: 1000000,
  startHour: 0,
  endHour: 24,
});
class FakeProvider extends Kavenegar {
  sends: { phone: string; text: string; localId: string }[][] = [];
  blockedNumbers: string[] = [];
  sendError: Error | null = null;
  partial = false;
  syncError = false;
  deliveries: ProviderEntry[] = [];
  constructor() {
    super('fake-key');
  }
  override async balance() {
    return 1000000;
  }
  override async blocked() {
    if (this.syncError) throw new Error('offline');
    return this.blockedNumbers;
  }
  override async inbox() {
    return [];
  }
  override async status(ids: string[], local = false) {
    return local
      ? this.deliveries.map((entry, i) => ({ ...entry, localid: ids[i] }))
      : this.deliveries;
  }
  override async send(_sender: string, rows: { phone: string; text: string; localId: string }[]) {
    this.sends.push(rows);
    if (this.sendError) throw this.sendError;
    return rows
      .filter((_, i) => !this.partial || i === 0)
      .map((row, i) => ({
        receptor: row.phone,
        messageid: 800000 + i + sequence,
        status: 1,
        cost: 100,
      }));
  }
}
async function customer(consented = true, phone?: string) {
  const c = (
    await harness.db
      .insert(customers)
      .values({
        firstName: 'رضا',
        lastName: unique(),
        phone: phone ?? `0912${String(++sequence).padStart(7, '0')}`,
      })
      .returning()
  )[0]!;
  if (consented)
    await service.updateConsent(
      c.id,
      'opted_in',
      'حضوری با درخواست مشتری',
      [],
      true,
      harness.people.admin.id,
    );
  return c;
}
async function input(ids: number[], extra: Partial<CampaignInput> = {}) {
  const template = await harness.db
    .select()
    .from(smsTemplates)
    .where(eq(smsTemplates.key, 'birthday'))
    .get();
  return service.campaignInputSchema.parse({
    name: unique(),
    templateId: template!.id,
    body: template!.body,
    audience: { segment: 'selected', ids },
    variables: {},
    scheduledAt: Date.now(),
    expiresAt: null,
    budgetRials: 100000,
    ...extra,
  });
}
async function campaign(ids: number[], extra: Partial<CampaignInput> = {}) {
  const result = await service.prepareCampaign(
    await input(ids, extra),
    harness.people.admin.id,
    true,
  );
  await service.confirmCampaign(result.id, true);
  return result;
}
beforeEach(async () => {
  service.setSmsCredentials({ read: async () => 'fake-key', write: async () => {} });
  await service.saveClubSettings(config);
  await service.seedClubTemplates();
  await harness.db.update(smsCampaigns).set({ status: 'canceled' });
});
describe('customer club API and durable outbox', () => {
  it('keeps new contacts out of promotions, including phone changes', async () => {
    const c = await customer(false);
    await expect(
      service.prepareCampaign(await input([c.id]), harness.people.admin.id, true),
    ).rejects.toThrow('گیرنده واجد شرایط');
    await service.updateConsent(
      c.id,
      'opted_in',
      'درخواست حضوری',
      [],
      true,
      harness.people.admin.id,
    );
    const prepared = await service.prepareCampaign(
      await input([c.id]),
      harness.people.admin.id,
      true,
    );
    await harness.db
      .update(customers)
      .set({ phone: `0935${String(++sequence).padStart(7, '0')}` })
      .where(eq(customers.id, c.id));
    await service.confirmCampaign(prepared.id, true);
    const provider = new FakeProvider();
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(0);
    expect(
      (
        await harness.db.select().from(smsMessages).where(eq(smsMessages.campaignId, prepared.id))
      )[0]!.status,
    ).toBe('skipped');
  });
  it('uses the same missing-name fallback in real messages as the sample preview', async () => {
    const c = await customer();
    await harness.db
      .update(customers)
      .set({ firstName: 'بدون نام', lastName: '' })
      .where(eq(customers.id, c.id));
    const prepared = await service.prepareCampaign(
      await input([c.id], { body: '{first_name} عزیز وقتت بخیر.\nسفارش شما آمادست' }),
      harness.people.admin.id,
      true,
    );
    const message = (
      await harness.db.select().from(smsMessages).where(eq(smsMessages.campaignId, prepared.id))
    )[0]!;
    expect(message.text).toStartWith('مشتری عزیز وقتت بخیر.');
    expect(message.text).not.toContain('{first_name}');
  });

  it('blocks only referenced missing shop fields and reports them in Persian', async () => {
    const c = await customer();
    await service.saveClubSettings({ ...config, shopPhone: '' });
    await expect(
      service.prepareCampaign(
        await input([c.id], { body: '{greeting}، تماس: {shop_phone}' }),
        harness.people.admin.id,
        true,
      ),
    ).rejects.toThrow('شماره تماس فروشگاه');
    await expect(
      service.prepareCampaign(
        await input([c.id], { body: '{greeting}، سفارش شما آماده است.' }),
        harness.people.admin.id,
        true,
      ),
    ).resolves.toBeTruthy();
  });

  it('does not schedule birthday-today messages for the following day', async () => {
    const c = await customer();
    await expect(
      service.prepareCampaign(
        await input([c.id], {
          audience: service.audienceSchema.parse({ segment: 'birthdayToday' }),
          scheduledAt: Date.now() + 86400000,
        }),
        harness.people.admin.id,
        true,
      ),
    ).rejects.toThrow('پایان اعتبار');
  });

  it('materializes the reviewed audience and removes equivalent duplicate numbers', async () => {
    const c = await customer();
    const duplicate = await customer(true, `+98${c.phone!.slice(1)}`);
    const prepared = await service.prepareCampaign(
      await input([c.id, duplicate.id]),
      harness.people.admin.id,
      true,
    );
    const rows = await harness.db
      .select()
      .from(smsMessages)
      .where(eq(smsMessages.campaignId, prepared.id));
    expect(rows.length).toBe(1);
    expect(JSON.parse(prepared.exclusions)['شماره تکراری']).toBe(1);
    expect(rows[0]!.text).toContain('رضا عزیز');
    expect(rows[0]!.text).toContain('لغو ۱۱');
    await customer();
    expect(
      (await harness.db.select().from(smsMessages).where(eq(smsMessages.campaignId, prepared.id)))
        .length,
    ).toBe(1);
  });
  it('enforces server permissions for settings and promotional confirmation', async () => {
    await expect(client('technician').overview()).rejects.toThrow();
    await expect(client('accountant').saveSettings(config)).rejects.toThrow();
    const c = await customer();
    const prepared = await service.prepareCampaign(
      await input([c.id]),
      harness.people.admin.id,
      true,
    );
    await expect(client('accountant').confirm({ id: prepared.id })).rejects.toThrow('فقط مدیر');
    await expect(client('admin').confirm({ id: prepared.id })).resolves.toEqual({ success: true });
    await expect(client('admin').confirm({ id: prepared.id })).rejects.toThrow();
  });
  it('honors withdrawals after approval, including provider blocks', async () => {
    const a = await customer();
    const b = await customer();
    const prepared = await campaign([a.id, b.id]);
    await service.updateConsent(
      a.id,
      'opted_out',
      'درخواست مشتری',
      [],
      true,
      harness.people.admin.id,
    );
    const provider = new FakeProvider();
    provider.blockedNumbers = [b.phone!];
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(0);
    const rows = await harness.db
      .select()
      .from(smsMessages)
      .where(eq(smsMessages.campaignId, prepared.id));
    expect(rows.every((r) => r.status === 'skipped')).toBe(true);
    expect(
      await harness.db
        .select()
        .from(smsSuppressions)
        .where(eq(smsSuppressions.phone, b.phone!))
        .get(),
    ).toBeTruthy();
  });
  it('does not dispatch when suppression synchronization fails', async () => {
    const c = await customer();
    await campaign([c.id]);
    const provider = new FakeProvider();
    provider.syncError = true;
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(0);
  });
  it('sends once under concurrent ticks and enforces the seven-day cap', async () => {
    const c = await customer();
    const prepared = await campaign([c.id]);
    const provider = new FakeProvider();
    await Promise.all([service.runSmsTick(provider), service.runSmsTick(provider)]);
    expect(provider.sends.length).toBe(1);
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(1);
    const rows = await harness.db
      .select()
      .from(smsMessages)
      .where(eq(smsMessages.campaignId, prepared.id));
    expect(rows[0]!.providerId).toBeTruthy();
    await expect(
      service.prepareCampaign(await input([c.id]), harness.people.admin.id, true),
    ).rejects.toThrow('سقف یک پیام');
  });
  it('does not resend ambiguous network outcomes and reconciles delivery', async () => {
    const c = await customer();
    const prepared = await campaign([c.id]);
    const provider = new FakeProvider();
    provider.sendError = new SmsProviderError(0, true);
    await service.runSmsTick(provider);
    let row = (
      await harness.db.select().from(smsMessages).where(eq(smsMessages.campaignId, prepared.id))
    )[0]!;
    expect(row.status).toBe('unknown');
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(1);
    provider.deliveries = [{ messageid: 321, receptor: c.phone!, status: 10 }];
    await service.runSmsTick(provider);
    row = (await harness.db.select().from(smsMessages).where(eq(smsMessages.id, row.id)))[0]!;
    expect(row.status).toBe('delivered');
    expect(row.providerId).toBe('321');
  });
  it('handles partial batches per recipient without resending accepted messages', async () => {
    const a = await customer();
    const b = await customer();
    const prepared = await campaign([a.id, b.id]);
    const provider = new FakeProvider();
    provider.partial = true;
    await service.runSmsTick(provider);
    const rows = await harness.db
      .select()
      .from(smsMessages)
      .where(eq(smsMessages.campaignId, prepared.id));
    expect(rows.map((r) => r.status).toSorted()).toEqual(['accepted', 'unknown']);
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(1);
  });
  it('invalidates reviewed sends when configuration changes and enforces budgets', async () => {
    const c = await customer();
    const prepared = await service.prepareCampaign(
      await input([c.id]),
      harness.people.admin.id,
      true,
    );
    await service.saveClubSettings({ ...config, shopName: 'دیگر' });
    await expect(service.confirmCampaign(prepared.id, true)).rejects.toThrow('تنظیمات تغییر');
    await service.saveClubSettings(config);
    await expect(
      service.prepareCampaign(
        await input([c.id], { budgetRials: 1 }),
        harness.people.admin.id,
        true,
      ),
    ).rejects.toThrow('بیشتر از بودجه');
  });
  it('requires readiness, prevents duplicate notices, and skips collected orders', async () => {
    const c = await customer(false);
    const invoice = (
      await harness.db.insert(invoices).values({ type: 'repair', customerId: c.id }).returning()
    )[0]!;
    const template = await harness.db
      .select()
      .from(smsTemplates)
      .where(eq(smsTemplates.key, 'order_ready'))
      .get();
    const readyInput = await input([c.id], {
      templateId: template!.id,
      body: template!.body,
      invoiceId: invoice.id,
    });
    await expect(
      service.prepareCampaign(readyInput, harness.people.admin.id, true),
    ).rejects.toThrow('آماده');
    await client('accountant').setReady({ id: invoice.id, status: 'ready' });
    const prepared = await service.prepareCampaign(readyInput, harness.people.accountant.id, false);
    expect(
      (await harness.db
        .select()
        .from(smsFulfillment)
        .where(eq(smsFulfillment.invoiceId, invoice.id))
        .get())!.status,
    ).toBe('ready');
    await service.confirmCampaign(prepared.id, false);
    await expect(
      service.prepareCampaign(readyInput, harness.people.admin.id, true),
    ).rejects.toThrow('قبلاً');
    await harness.db
      .update(invoices)
      .set({ deliveryDate: new Date(), status: 'paid' })
      .where(eq(invoices.id, invoice.id));
    const provider = new FakeProvider();
    await service.runSmsTick(provider);
    expect(provider.sends.length).toBe(0);
  });
  it('holds overdue promotions and safely pauses restored work', async () => {
    const c = await customer();
    const prepared = await campaign([c.id]);
    const provider = new FakeProvider();
    await service.runSmsTick(provider, Date.now() + 3 * 3600000);
    expect(provider.sends.length).toBe(0);
    expect(
      (await harness.db.select().from(smsCampaigns).where(eq(smsCampaigns.id, prepared.id)).get())!
        .status,
    ).toBe('paused');
    await service.startCustomerClub(true);
    await service.stopCustomerClub();
    expect((await service.clubSettings()).enabled).toBe(false);
  });
});
