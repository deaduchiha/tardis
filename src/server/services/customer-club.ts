/* eslint-disable no-await-in-loop -- Queue claims, budget checks, and transaction writes intentionally run in order. */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getJalaliMonth, getMonthRange, getTehranDayKey, shiftDay } from '@/lib/analytics-periods';
import {
  BUILTIN_SMS_TEMPLATES,
  describeSmsVariables,
  isBirthday,
  normalizeMobile,
  renderSms,
  smsName,
  smsParts,
} from '@/lib/customer-club';
import { db } from '@/server/db';
import {
  appSettings,
  customers,
  invoices,
  invoiceItems,
  products,
  smsCampaigns,
  smsConsentEvents,
  smsFulfillment,
  smsMessages,
  smsPreferences,
  smsSuppressions,
  smsTemplates,
  smsAttempts,
} from '@/server/db/schema';
import { Kavenegar, SmsProviderError, deliveryState } from './sms-provider';

export const clubSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    sender: z.string().trim().max(30).default(''),
    shopName: z.string().trim().max(100).default(''),
    shopPhone: z.string().trim().max(30).default(''),
    pickupHours: z.string().trim().max(100).default(''),
    unsubscribeText: z.string().trim().max(200).default(''),
    optOutVerified: z.boolean().default(false),
    serviceRouteVerified: z.boolean().default(false),
    partPriceRials: z.number().int().min(0).max(1e9).default(0),
    campaignCapRials: z.number().int().min(0).max(1e12).default(0),
    startHour: z.number().int().min(0).max(23).default(9),
    endHour: z.number().int().min(1).max(24).default(20),
  })
  .refine((v) => v.startHour < v.endHour, 'ساعت پایان باید بعد از شروع باشد');
export type ClubSettings = z.infer<typeof clubSettingsSchema>;
export const audienceSchema = z.object({
  search: z.string().max(100).default(''),
  segment: z
    .enum(['all', 'recent', 'inactive', 'birthday', 'birthdayToday', 'category', 'tag', 'selected'])
    .default('all'),
  tag: z.string().max(100).default(''),
  category: z.string().max(100).default(''),
  ids: z.array(z.number().int().positive()).max(10000).default([]),
});
export type Audience = z.infer<typeof audienceSchema>;
export const campaignInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  templateId: z.number().int().positive(),
  body: z.string().trim().min(1).max(1800),
  audience: audienceSchema,
  variables: z.object({
    discount_code: z.string().max(100).default(''),
    expiry_date: z.string().max(60).default(''),
  }),
  scheduledAt: z.number().int().positive(),
  expiresAt: z.number().int().positive().nullable(),
  budgetRials: z.number().int().positive().max(1e12),
  invoiceId: z.number().int().positive().optional(),
  intentionalResend: z.boolean().default(false),
});
export type CampaignInput = z.infer<typeof campaignInputSchema>;
let credentials: { read: () => Promise<string | null>; write: (key: string) => Promise<void> } = {
  read: async () => null,
  write: async () => {
    throw new Error('ذخیره امن کلید فقط روی میزبان در دسترس است');
  },
};
export function setSmsCredentials(value: typeof credentials) {
  credentials = value;
}
export const readSmsKey = () => credentials.read();
export const writeSmsKey = (key: string) => credentials.write(key);
export async function clubSettings(): Promise<ClubSettings> {
  const row = await db.select().from(appSettings).where(eq(appSettings.key, 'customerClub')).get();
  try {
    return clubSettingsSchema.parse(row ? JSON.parse(row.value) : {});
  } catch {
    return clubSettingsSchema.parse({});
  }
}
export async function saveClubSettings(settings: ClubSettings) {
  await db
    .insert(appSettings)
    .values({ key: 'customerClub', value: JSON.stringify(settings) })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: JSON.stringify(settings), updatedAt: new Date() },
    });
  runtime.syncAt = 0;
}
export const settingsHash = (value: ClubSettings) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const runtime = {
  running: false,
  syncAt: 0,
  checkedAt: 0,
  balanceRials: null as number | null,
  error: '',
  busy: false,
};
export async function seedClubTemplates() {
  for (const t of BUILTIN_SMS_TEMPLATES) {
    if (!(await db.select().from(smsTemplates).where(eq(smsTemplates.key, t.key)).get()))
      await db.insert(smsTemplates).values({ ...t, version: 1 });
  }
}
export async function memberRows(filter: Audience) {
  const [rows, prefs, bills, lines] = await Promise.all([
    db.select().from(customers),
    db.select().from(smsPreferences),
    db.select().from(invoices),
    filter.segment === 'category'
      ? db
          .select({ customerId: invoices.customerId, category: products.category })
          .from(invoiceItems)
          .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
          .innerJoin(products, eq(invoiceItems.productId, products.id))
          .where(eq(invoices.status, 'paid'))
      : Promise.resolve([]),
  ]);
  const now = Date.now();
  const prefByCustomer = new Map(prefs.map((p) => [p.customerId, p]));
  const billsByCustomer = Map.groupBy(bills, (b) => b.customerId);
  return rows
    .map((c) => {
      const pref = prefByCustomer.get(c.id);
      const phone = normalizeMobile(c.phone);
      const paid = (billsByCustomer.get(c.id) ?? []).filter(
        (b) =>
          b.status === 'paid' &&
          ['sell', 'service', 'repair'].includes(b.type) &&
          !b.repairIsConsumable,
      );
      const lastPurchase = paid.reduce(
        (latest, b) => Math.max(latest, (b.deliveryDate ?? b.createdDate).getTime()),
        0,
      );
      const consent = pref?.phone === phone ? pref.consent : 'unknown';
      return {
        ...c,
        normalizedPhone: phone,
        consent,
        serviceEnabled: pref?.serviceEnabled ?? true,
        tags: JSON.parse(pref?.tags ?? '[]') as string[],
        lastPurchase,
        birthdayToday: isBirthday(c.birthDate),
        birthdayMonth: isBirthday(c.birthDate, new Date(), true),
      };
    })
    .filter((c) => {
      if (filter.segment === 'selected') return filter.ids.includes(c.id);
      if (c.isSupplier && !(billsByCustomer.get(c.id) ?? []).some((b) => b.type !== 'buy'))
        return false;
      if (filter.search && !`${c.firstName} ${c.lastName} ${c.phone}`.includes(filter.search))
        return false;
      if (filter.segment === 'recent') return c.lastPurchase >= now - 30 * 86400000;
      if (filter.segment === 'inactive')
        return c.lastPurchase > 0 && c.lastPurchase < now - 90 * 86400000;
      if (filter.segment === 'birthday') return c.birthdayMonth;
      if (filter.segment === 'birthdayToday') return c.birthdayToday;
      if (filter.segment === 'tag') return c.tags.includes(filter.tag);
      if (filter.segment === 'category')
        return lines.some((l) => l.customerId === c.id && l.category === filter.category);
      return true;
    });
}
export async function updateConsent(
  customerId: number,
  consent: string,
  source: string,
  tags: string[],
  serviceEnabled: boolean,
  actorId: number,
) {
  const c = await db.select().from(customers).where(eq(customers.id, customerId)).get();
  if (!c) throw new Error('مشتری یافت نشد');
  const phone = normalizeMobile(c.phone);
  if (consent === 'opted_in' && (!phone || !source.trim()))
    throw new Error('شماره معتبر و منبع رضایت الزامی است');
  await db.transaction(async (tx) => {
    const value = {
      customerId,
      phone,
      consent,
      serviceEnabled,
      tags: JSON.stringify([...new Set(tags)]),
    };
    await tx
      .insert(smsPreferences)
      .values(value)
      .onConflictDoUpdate({ target: smsPreferences.customerId, set: value });
    await tx
      .insert(smsConsentEvents)
      .values({ customerId, phone, consent, source, actorId, at: Date.now() });
    if (consent === 'opted_out' && phone)
      await tx
        .insert(smsSuppressions)
        .values({ phone, reason: 'لغو دریافت توسط مشتری', at: Date.now() })
        .onConflictDoNothing();
    // A new consent never removes a phone-level or provider suppression automatically.
  });
}
async function eligibility(customerId: number, phone: string, promotion: boolean, now: number) {
  const c = await db.select().from(customers).where(eq(customers.id, customerId)).get();
  if (!c || normalizeMobile(c.phone) !== phone)
    return 'شماره مشتری تغییر کرده یا مشتری حذف شده است';
  const pref = await db
    .select()
    .from(smsPreferences)
    .where(eq(smsPreferences.customerId, customerId))
    .get();
  if (!promotion) return pref?.serviceEnabled === false ? 'پیام خدماتی غیرفعال است' : null;
  if (pref?.phone !== phone || pref.consent !== 'opted_in') return 'رضایت تبلیغاتی ثبت نشده است';
  if (await db.select().from(smsSuppressions).where(eq(smsSuppressions.phone, phone)).get())
    return 'لغو دریافت / مسدود';
  const history = await db
    .select({ at: smsMessages.submittedAt })
    .from(smsMessages)
    .innerJoin(smsCampaigns, eq(smsCampaigns.id, smsMessages.campaignId))
    .where(
      and(
        eq(smsMessages.phone, phone),
        eq(smsCampaigns.kind, 'promotion'),
        inArray(smsMessages.status, ['submitting', 'accepted', 'delivered', 'unknown', 'failed']),
      ),
    );
  if (history.some((h) => h.at && h.at >= now - 7 * 86400000)) return 'سقف یک پیام در هفت روز';
  const month = getJalaliMonth(getTehranDayKey(new Date(now)));
  const monthStart = getMonthRange(month.year, month.month).from;
  if (history.filter((h) => h.at && getTehranDayKey(new Date(h.at)) >= monthStart).length >= 4)
    return 'سقف چهار پیام در ماه';
  return null;
}
async function checkOrder(campaign: { invoiceId: number | null; readyVersion: number | null }) {
  if (!campaign.invoiceId) return true;
  const invoice = await db.select().from(invoices).where(eq(invoices.id, campaign.invoiceId)).get();
  const ready = await db
    .select()
    .from(smsFulfillment)
    .where(eq(smsFulfillment.invoiceId, campaign.invoiceId))
    .get();
  return (
    !!invoice &&
    invoice.status !== 'canceled' &&
    !invoice.deliveryDate &&
    ready?.status === 'ready' &&
    ready.version === campaign.readyVersion
  );
}
export async function prepareCampaign(input: CampaignInput, actorId: number, _admin: boolean) {
  await seedClubTemplates();
  const config = await clubSettings();
  const template = await db
    .select()
    .from(smsTemplates)
    .where(and(eq(smsTemplates.id, input.templateId), eq(smsTemplates.active, true)))
    .get();
  if (!template) throw new Error('الگو یافت نشد یا نسخه آن تغییر کرده است');
  if (template.kind === 'service' && input.body !== template.body)
    throw new Error('پیام خدماتی باید مطابق الگوی تأییدشده باشد');
  if (template.kind === 'promotion' && (!config.optOutVerified || !config.unsubscribeText))
    throw new Error('ابتدا روش لغو دریافت را در تنظیمات تأیید کنید');
  let scheduledAt = Math.max(Date.now(), input.scheduledAt);
  const wallHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(scheduledAt),
  );
  if (wallHour < config.startHour || wallHour >= config.endHour) {
    const day = getTehranDayKey(new Date(scheduledAt));
    scheduledAt = new Date(
      `${wallHour >= config.endHour ? shiftDay(day, 1) : day}T${String(config.startHour).padStart(2, '0')}:00:00+03:30`,
    ).getTime();
  }
  const expiresAt =
    input.audience.segment === 'birthdayToday'
      ? Math.min(
          input.expiresAt ?? Infinity,
          new Date(`${getTehranDayKey(new Date())}T23:59:59+03:30`).getTime(),
        )
      : input.expiresAt;
  if (expiresAt && expiresAt <= scheduledAt)
    throw new Error('پایان اعتبار باید بعد از زمان ارسال باشد');
  if (input.body.includes('{expiry_date}') && !input.expiresAt)
    throw new Error('برای پیشنهاد مدت‌دار، پایان اعتبار را انتخاب کنید');
  if (
    !config.partPriceRials ||
    !config.campaignCapRials ||
    input.budgetRials > config.campaignCapRials
  )
    throw new Error('تعرفه و سقف بودجه را در تنظیمات مشخص کنید');
  let readyVersion: number | null = null;
  if (template.key === 'order_ready') {
    if (!input.invoiceId) throw new Error('فاکتور را انتخاب کنید');
    const ready = await db
      .select()
      .from(smsFulfillment)
      .where(eq(smsFulfillment.invoiceId, input.invoiceId))
      .get();
    readyVersion = ready?.version ?? null;
    if (!(await checkOrder({ invoiceId: input.invoiceId, readyVersion })))
      throw new Error('سفارش باید آماده و تحویل‌نشده باشد');
    const invoice = await db.select().from(invoices).where(eq(invoices.id, input.invoiceId)).get();
    if (input.audience.ids.length !== 1 || input.audience.ids[0] !== invoice?.customerId)
      throw new Error('گیرنده باید مشتری همین فاکتور باشد');
    const prior = await db
      .select()
      .from(smsCampaigns)
      .where(
        and(
          eq(smsCampaigns.invoiceId, input.invoiceId),
          eq(smsCampaigns.readyVersion, readyVersion!),
          inArray(smsCampaigns.status, ['scheduled', 'queued', 'complete', 'paused']),
        ),
      )
      .get();
    if (prior && !input.intentionalResend)
      throw new Error('این سفارش قبلاً پیام آماده‌سازی دارد؛ ارسال دوباره را صریحاً تأیید کنید');
  } else if (input.invoiceId) throw new Error('ارتباط سفارش فقط برای الگوی آماده دریافت است');
  const members = await memberRows(input.audience);
  if (
    template.kind === 'service' &&
    (input.audience.segment !== 'selected' || members.length !== 1)
  )
    throw new Error('پیام خدماتی فقط برای یک مشتری ارسال می‌شود');
  const exclusions: Record<string, number> = {};
  const rows: { customerId: number; phone: string; name: string; text: string; parts: number }[] =
    [];
  const seen = new Set<string>();
  for (const c of members) {
    let reason = !c.normalizedPhone
      ? 'شماره نامعتبر'
      : seen.has(c.normalizedPhone)
        ? 'شماره تکراری'
        : await eligibility(c.id, c.normalizedPhone, template.kind === 'promotion', Date.now());
    if (reason) {
      exclusions[reason] = (exclusions[reason] ?? 0) + 1;
      continue;
    }
    seen.add(c.normalizedPhone!);
    const rendered = renderSms(input.body, {
      ...smsName(c),
      shop_name: config.shopName,
      shop_phone: config.shopPhone,
      pickup_hours: config.pickupHours,
      order_number: input.invoiceId ? String(input.invoiceId) : '',
      ...input.variables,
    });
    if (rendered.missing.length)
      throw new Error(`متغیرهای ناقص: ${describeSmsVariables(rendered.missing)}`);
    const text =
      rendered.text + (template.kind === 'promotion' ? `\n${config.unsubscribeText}` : '');
    if (text.length > 1800) throw new Error('متن شخصی‌سازی‌شده بیش از حد مجاز است');
    rows.push({
      customerId: c.id,
      phone: c.normalizedPhone!,
      name: smsName(c).full_name || 'مشتری گرامی',
      text,
      parts: smsParts(text),
    });
  }
  if (!rows.length)
    throw new Error(`گیرنده واجد شرایط وجود ندارد: ${Object.keys(exclusions).join('، ')}`);
  const estimatedRials = rows.reduce((sum, r) => sum + r.parts * config.partPriceRials, 0);
  if (estimatedRials > input.budgetRials) throw new Error('هزینه برآوردشده بیشتر از بودجه است');
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .insert(smsCampaigns)
      .values({
        name: input.name,
        kind: template.kind,
        templateId: template.id,
        body: input.body,
        audience: JSON.stringify(input.audience),
        exclusions: JSON.stringify(exclusions),
        variables: JSON.stringify({
          ...input.variables,
          intentionalResend: input.intentionalResend,
        }),
        invoiceId: input.invoiceId ?? null,
        readyVersion,
        actorId,
        createdAt: Date.now(),
        scheduledAt,
        expiresAt,
        budgetRials: input.budgetRials,
        estimatedRials,
        configHash: settingsHash(config),
      })
      .returning();
    for (const row of rows)
      await tx.insert(smsMessages).values({
        ...row,
        campaignId: campaign!.id,
        localId: String(randomBytes(6).readUIntBE(0, 6)),
        updatedAt: Date.now(),
      });
    return campaign!;
  });
}
export async function confirmCampaign(id: number, admin: boolean) {
  const config = await clubSettings();
  const campaign = await db.select().from(smsCampaigns).where(eq(smsCampaigns.id, id)).get();
  if (!campaign || !['draft', 'paused'].includes(campaign.status))
    throw new Error('کمپین قابل تأیید نیست');
  if (campaign.kind === 'promotion' && !admin)
    throw new Error('فقط مدیر می‌تواند کمپین تبلیغاتی را ارسال کند');
  if (!config.enabled || !(await readSmsKey()) || !config.sender || !config.serviceRouteVerified)
    throw new Error('اتصال و مسیر ارسال را در تنظیمات فعال کنید');
  if (campaign.configHash !== settingsHash(config))
    throw new Error('تنظیمات تغییر کرده است؛ پیش‌نمایش جدید بسازید');
  const now = Date.now();
  if (campaign.kind === 'promotion' && now > campaign.scheduledAt + 2 * 3600000)
    throw new Error('زمان ارسال گذشته است؛ پیش‌نمایش جدید بسازید');
  if (campaign.expiresAt && now >= campaign.expiresAt)
    throw new Error('اعتبار پیام پایان یافته است');
  await db.transaction(async (tx) => {
    if (campaign.invoiceId && !JSON.parse(campaign.variables).intentionalResend) {
      const duplicates = await tx
        .select()
        .from(smsCampaigns)
        .where(
          and(
            eq(smsCampaigns.invoiceId, campaign.invoiceId),
            eq(smsCampaigns.readyVersion, campaign.readyVersion!),
            sql`${smsCampaigns.id} != ${id}`,
            sql`${smsCampaigns.confirmedAt} is not null`,
          ),
        );
      if (duplicates.some((c) => c.status !== 'canceled'))
        throw new Error('این سفارش قبلاً پیام آماده‌سازی دارد؛ ارسال مجدد نیازمند تأیید صریح است');
    }
    const updated = await tx
      .update(smsCampaigns)
      .set({ status: 'scheduled', confirmedAt: now })
      .where(and(eq(smsCampaigns.id, id), inArray(smsCampaigns.status, ['draft', 'paused'])))
      .returning();
    if (!updated.length) throw new Error('این کمپین هم‌زمان تغییر کرده است');
    await tx
      .update(smsMessages)
      .set({ status: 'queued', updatedAt: now })
      .where(and(eq(smsMessages.campaignId, id), eq(smsMessages.status, 'draft')));
  });
}
/** Refresh only unsent recipients; never expand a previously reviewed audience. */
export async function refreshCampaignReview(id: number, admin: boolean) {
  const campaign = await db.select().from(smsCampaigns).where(eq(smsCampaigns.id, id)).get();
  if (!campaign || !['draft', 'paused'].includes(campaign.status))
    throw new Error('ابتدا کمپین را متوقف کنید');
  if (campaign.kind === 'promotion' && !admin)
    throw new Error('فقط مدیر می‌تواند مرور تبلیغاتی را تازه کند');
  const config = await clubSettings();
  const now = Date.now();
  if (campaign.expiresAt && campaign.expiresAt <= now)
    throw new Error('اعتبار پیشنهاد پایان یافته؛ کمپین جدید بسازید');
  if (campaign.budgetRials > config.campaignCapRials)
    throw new Error('بودجه بیشتر از سقف جدید است؛ کمپین جدید بسازید');
  const rows = await db
    .select()
    .from(smsMessages)
    .where(and(eq(smsMessages.campaignId, id), inArray(smsMessages.status, ['draft', 'queued'])));
  if (!rows.length) throw new Error('گیرنده ارسال‌نشده وجود ندارد');
  const prepared: { id: number; text: string; parts: number; reason: string | null }[] = [];
  for (const row of rows) {
    const customer = await db
      .select()
      .from(customers)
      .where(eq(customers.id, row.customerId))
      .get();
    const reason = await eligibility(row.customerId, row.phone, campaign.kind === 'promotion', now);
    const result = renderSms(campaign.body, {
      ...smsName(customer ?? {}),
      shop_name: config.shopName,
      shop_phone: config.shopPhone,
      pickup_hours: config.pickupHours,
      order_number: campaign.invoiceId ? String(campaign.invoiceId) : '',
      ...JSON.parse(campaign.variables),
    });
    if (result.missing.length)
      throw new Error(`متغیر ناقص: ${describeSmsVariables(result.missing)}`);
    const text = result.text + (campaign.kind === 'promotion' ? `\n${config.unsubscribeText}` : '');
    if (text.length > 1800) throw new Error('متن پیام بیش از حد مجاز است');
    prepared.push({ id: row.id, text, parts: smsParts(text), reason });
  }
  const sent = await db
    .select()
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.campaignId, id),
        inArray(smsMessages.status, ['accepted', 'delivered', 'unknown', 'failed', 'submitting']),
      ),
    );
  const estimatedRials =
    prepared.filter((r) => !r.reason).reduce((sum, r) => sum + r.parts * config.partPriceRials, 0) +
    sent.reduce((sum, r) => sum + (r.costRials ?? r.parts * config.partPriceRials), 0);
  if (estimatedRials > campaign.budgetRials)
    throw new Error('برآورد جدید بیشتر از بودجه است؛ کمپین جدید بسازید');
  await db.transaction(async (tx) => {
    const claim = await tx
      .update(smsCampaigns)
      .set({
        status: 'draft',
        configHash: settingsHash(config),
        scheduledAt: Math.max(now, campaign.scheduledAt),
        estimatedRials,
      })
      .where(and(eq(smsCampaigns.id, id), inArray(smsCampaigns.status, ['draft', 'paused'])))
      .returning();
    if (!claim.length) throw new Error('کمپین هم‌زمان تغییر کرده است');
    for (const row of prepared)
      await tx
        .update(smsMessages)
        .set({
          status: row.reason ? 'skipped' : 'draft',
          text: row.text,
          parts: row.parts,
          reason: row.reason,
          updatedAt: now,
        })
        .where(and(eq(smsMessages.id, row.id), inArray(smsMessages.status, ['draft', 'queued'])));
  });
}
export async function syncSmsSuppression(provider: Kavenegar, sender: string) {
  const blocked = await provider.blocked(sender);
  for (const number of blocked) {
    const phone = normalizeMobile(number);
    if (phone)
      await db
        .insert(smsSuppressions)
        .values({ phone, reason: 'مسدودشده در کاوه‌نگار', at: Date.now() })
        .onConflictDoNothing();
  }
  // Receive marks a page as read. Persist its opt-outs before requesting another page.
  for (let page = 0; ; page++) {
    const inbox = await provider.inbox(sender);
    for (const item of inbox) {
      if (!/^(11|۱۱|١١|لغو|stop)$/i.test(item.message?.trim() ?? '')) continue;
      const phone = normalizeMobile(item.sender);
      if (phone)
        await db
          .insert(smsSuppressions)
          .values({ phone, reason: 'درخواست لغو با پیامک', at: Date.now() })
          .onConflictDoNothing();
    }
    if (inbox.length < 100) break;
    if (page >= 19) throw new Error('دریافت درخواست‌های لغو هنوز کامل نشده است');
  }
  runtime.syncAt = Date.now();
}
async function reconcile(provider: Kavenegar) {
  const pending = await db
    .select()
    .from(smsMessages)
    .where(inArray(smsMessages.status, ['accepted', 'unknown']))
    .orderBy(smsMessages.updatedAt, smsMessages.id)
    .limit(500);
  for (const local of [false, true]) {
    const rows = pending.filter((r) => (local ? !r.providerId : !!r.providerId));
    if (!rows.length) continue;
    try {
      const entries = await provider.status(
        rows.map((r) => (local ? r.localId : r.providerId!)),
        local,
      );
      const byId = new Map(
        entries.map((entry) => [String(local ? entry.localid : entry.messageid), entry]),
      );
      for (const row of rows) {
        const entry = byId.get(local ? row.localId : row.providerId!);
        const update =
          entry?.messageid && entry.status !== 100
            ? {
                providerId: String(entry.messageid),
                status: deliveryState(entry.status),
                reason: null,
                ...(entry.cost !== undefined ? { costRials: entry.cost } : {}),
              }
            : {};
        await db
          .update(smsMessages)
          .set({ ...update, updatedAt: Date.now() })
          .where(eq(smsMessages.id, row.id));
      }
    } catch {
      /* Uncertain sends remain unknown; they are never blindly resent. */
    }
  }
}
export async function runSmsTick(providerOverride?: Kavenegar, now = Date.now()) {
  if (runtime.busy) return;
  runtime.busy = true;
  try {
    const config = await clubSettings();
    const key = await readSmsKey();
    if (!runtime.running && !providerOverride) return;
    if (
      !config.enabled ||
      !config.serviceRouteVerified ||
      !config.sender ||
      (!key && !providerOverride)
    )
      return;
    const provider = providerOverride ?? new Kavenegar(key!);
    await reconcile(provider);
    runtime.balanceRials = await provider.balance();
    let suppressionReady = false;
    if (config.optOutVerified) {
      try {
        await syncSmsSuppression(provider, config.sender);
        suppressionReady = true;
      } catch (error) {
        runtime.error =
          error instanceof SmsProviderError ? error.message : 'همگام‌سازی لغو دریافت کامل نشد';
      }
    }
    if (suppressionReady || !config.optOutVerified) runtime.error = '';
    runtime.checkedAt = now;
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tehran',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(now),
    );
    if (hour < config.startHour || hour >= config.endHour) return;
    const campaigns = await db
      .select()
      .from(smsCampaigns)
      .where(inArray(smsCampaigns.status, ['scheduled', 'queued']));
    for (const campaign of campaigns) {
      if (campaign.scheduledAt > now) continue;
      if (campaign.kind === 'promotion' && (!suppressionReady || !config.unsubscribeText)) continue;
      if (
        campaign.configHash !== settingsHash(config) ||
        (campaign.kind === 'promotion' && now > campaign.scheduledAt + 2 * 3600000)
      ) {
        await db
          .update(smsCampaigns)
          .set({ status: 'paused' })
          .where(
            and(
              eq(smsCampaigns.id, campaign.id),
              inArray(smsCampaigns.status, ['scheduled', 'queued']),
            ),
          );
        continue;
      }
      const expired = !!campaign.expiresAt && now >= campaign.expiresAt;
      const orderValid = await checkOrder(campaign);
      const rows = await db
        .select()
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.campaignId, campaign.id),
            eq(smsMessages.status, 'queued'),
            sql`${smsMessages.nextAttemptAt} <= ${now}`,
          ),
        )
        .limit(200);
      const ready: typeof rows = [];
      const spent = await db
        .select({
          cost: sql<number>`coalesce(sum(coalesce(${smsMessages.costRials}, ${smsMessages.parts} * ${config.partPriceRials})), 0)`,
        })
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.campaignId, campaign.id),
            inArray(smsMessages.status, [
              'accepted',
              'delivered',
              'unknown',
              'submitting',
              'failed',
            ]),
          ),
        )
        .get();
      let reserved = Number(spent?.cost ?? 0);
      for (const row of rows) {
        const reason = expired
          ? 'اعتبار پایان یافته'
          : !orderValid
            ? 'سفارش دیگر آماده دریافت نیست'
            : await eligibility(row.customerId, row.phone, campaign.kind === 'promotion', now);
        if (reason) {
          await db
            .update(smsMessages)
            .set({ status: 'skipped', reason, updatedAt: now })
            .where(and(eq(smsMessages.id, row.id), eq(smsMessages.status, 'queued')));
          continue;
        }
        const estimate = row.parts * config.partPriceRials;
        if (
          reserved + estimate > campaign.budgetRials ||
          ready.reduce((sum, r) => sum + r.parts * config.partPriceRials, 0) + estimate >
            runtime.balanceRials!
        ) {
          await db
            .update(smsCampaigns)
            .set({ status: 'paused' })
            .where(
              and(
                eq(smsCampaigns.id, campaign.id),
                inArray(smsCampaigns.status, ['scheduled', 'queued']),
              ),
            );
          break;
        }
        const claimed = await db
          .update(smsMessages)
          .set({
            status: 'submitting',
            submittedAt: now,
            updatedAt: now,
            attempts: row.attempts + 1,
          })
          .where(and(eq(smsMessages.id, row.id), eq(smsMessages.status, 'queued')))
          .returning();
        if (claimed.length) {
          ready.push(row);
          reserved += estimate;
        }
      }
      if (ready.length) {
        // Recheck cancellation after preparing the batch, before crossing the provider boundary.
        const current = await db
          .select()
          .from(smsCampaigns)
          .where(eq(smsCampaigns.id, campaign.id))
          .get();
        if (!current || !['scheduled', 'queued'].includes(current.status)) {
          await db
            .update(smsMessages)
            .set({
              status: current?.status === 'canceled' ? 'canceled' : 'queued',
              submittedAt: null,
            })
            .where(
              inArray(
                smsMessages.id,
                ready.map((r) => r.id),
              ),
            );
          continue;
        }
        try {
          const entries = await provider.send(config.sender, ready);
          for (const row of ready) {
            const entry = entries.find((e) => normalizeMobile(e.receptor) === row.phone);
            const status = entry?.messageid ? deliveryState(entry.status) : 'unknown';
            await db
              .update(smsMessages)
              .set({
                status,
                providerId: entry?.messageid ? String(entry.messageid) : null,
                costRials: entry?.cost ?? null,
                updatedAt: Date.now(),
              })
              .where(eq(smsMessages.id, row.id));
            await db.insert(smsAttempts).values({ messageId: row.id, at: now, result: status });
            runtime.balanceRials = Math.max(
              0,
              runtime.balanceRials! - (entry?.cost ?? row.parts * config.partPriceRials),
            );
          }
        } catch (error) {
          const known = error instanceof SmsProviderError && !error.ambiguous;
          const transient = known && [409, 429, 500, 502, 503, 504].includes(error.code);
          for (const row of ready) {
            const pause = known && [418, 401, 403].includes(error.code);
            const status =
              pause || (transient && row.attempts < 2) ? 'queued' : known ? 'failed' : 'unknown';
            await db
              .update(smsMessages)
              .set({
                status,
                submittedAt: status === 'queued' ? null : now,
                reason:
                  error instanceof SmsProviderError
                    ? error.message
                    : 'نتیجه ارسال نامشخص است؛ پیش از ارسال مجدد بررسی کنید',
                nextAttemptAt: now + 60000 * 2 ** row.attempts,
                updatedAt: now,
              })
              .where(eq(smsMessages.id, row.id));
            await db.insert(smsAttempts).values({ messageId: row.id, at: now, result: status });
          }
          if (error instanceof SmsProviderError && [418, 401, 403].includes(error.code)) {
            await db
              .update(smsCampaigns)
              .set({ status: 'paused' })
              .where(
                and(
                  eq(smsCampaigns.id, campaign.id),
                  inArray(smsCampaigns.status, ['scheduled', 'queued']),
                ),
              );
          }
        }
      }
      const remaining = await db
        .select()
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.campaignId, campaign.id),
            inArray(smsMessages.status, ['queued', 'submitting']),
          ),
        )
        .get();
      if (!remaining)
        await db
          .update(smsCampaigns)
          .set({ status: 'complete' })
          .where(
            and(
              eq(smsCampaigns.id, campaign.id),
              inArray(smsCampaigns.status, ['scheduled', 'queued']),
            ),
          );
    }
  } catch (error) {
    runtime.error =
      error instanceof SmsProviderError
        ? error.message
        : 'ارتباط پیامک برقرار نشد؛ ارسال تبلیغاتی متوقف است';
  } finally {
    runtime.busy = false;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
export async function startCustomerClub(restored = false) {
  await seedClubTemplates();
  await db
    .update(smsMessages)
    .set({
      status: 'unknown',
      reason: 'برنامه هنگام ارسال بسته شده؛ نیازمند تطبیق',
      updatedAt: Date.now(),
    })
    .where(eq(smsMessages.status, 'submitting'));
  if (restored) {
    await saveClubSettings({ ...(await clubSettings()), enabled: false });
    await db
      .update(smsCampaigns)
      .set({ status: 'paused' })
      .where(inArray(smsCampaigns.status, ['scheduled', 'queued']));
  }
  runtime.running = true;
  runtime.syncAt = 0;
  timer = setInterval(() => {
    void runSmsTick();
  }, 30000);
  timer.unref?.();
  void runSmsTick();
}
export async function stopCustomerClub() {
  if (timer) clearInterval(timer);
  runtime.running = false;
  while (runtime.busy) await new Promise((resolve) => setTimeout(resolve, 50));
}
