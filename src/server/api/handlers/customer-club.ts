/* eslint-disable no-await-in-loop -- Cancel related messages within the same transaction in order. */
import { ORPCError } from '@orpc/server';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { normalizeMobile, renderSms, SMS_VARIABLES } from '@/lib/customer-club';
import { db } from '@/server/db';
import {
  customers,
  invoices,
  smsAttempts,
  smsCampaigns,
  smsConsentEvents,
  smsFulfillment,
  smsMessages,
  smsRedemptions,
  smsSegments,
  smsSuppressions,
  smsTemplates,
} from '@/server/db/schema';
import {
  audienceSchema,
  campaignInputSchema,
  clubSettings,
  clubSettingsSchema,
  confirmCampaign,
  memberRows,
  prepareCampaign,
  readSmsKey,
  refreshCampaignReview,
  runtime,
  saveClubSettings,
  seedClubTemplates,
  updateConsent,
  writeSmsKey,
} from '@/server/services/customer-club';
import { Kavenegar, SmsProviderError } from '@/server/services/sms-provider';
import { requirePermission } from '../middleware';

const idSchema = z.object({ id: z.number().int().positive() });
const isAdmin = (role?: string) => role === 'admin' || role === 'sudo';
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    throw new ORPCError('BAD_REQUEST', {
      message:
        error instanceof SmsProviderError
          ? error.message
          : error instanceof Error && !/https?:|sqlite|SQLITE|fetch/i.test(error.message)
            ? error.message
            : 'عملیات پیامک انجام نشد',
    });
  }
}
const overview = requirePermission('page:customer-club').handler(async () => {
  await seedClubTemplates();
  const [settings, campaigns, templates, segments, members] = await Promise.all([
    clubSettings(),
    db.select().from(smsCampaigns).orderBy(desc(smsCampaigns.id)).limit(100),
    db.select().from(smsTemplates).where(eq(smsTemplates.active, true)),
    db.select().from(smsSegments),
    memberRows(audienceSchema.parse({})),
  ]);
  const totals = await db
    .select({
      status: smsMessages.status,
      count: sql<number>`count(*)`,
      cost: sql<number>`coalesce(sum(${smsMessages.costRials}), 0)`,
    })
    .from(smsMessages)
    .groupBy(smsMessages.status);
  const optOuts = await db
    .select({ count: sql<number>`count(*)` })
    .from(smsSuppressions)
    .get();
  return {
    totals,
    optOuts: Number(optOuts?.count ?? 0),
    settings,
    campaigns,
    templates,
    segments,
    hasKey: !!(await readSmsKey()),
    runtime: { ...runtime },
    members: members.length,
    optedIn: members.filter((c) => c.consent === 'opted_in').length,
    birthdays: members
      .filter((c) => c.birthdayToday)
      .map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}` })),
  };
});
const members = requirePermission('page:customer-club')
  .input(audienceSchema.extend({ page: z.number().int().min(1).default(1) }))
  .handler(async ({ input }) => {
    const rows = await memberRows(input);
    return { data: rows.slice((input.page - 1) * 25, input.page * 25), total: rows.length };
  });
const member = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(async ({ input }) => ({
    messages: await db
      .select()
      .from(smsMessages)
      .where(eq(smsMessages.customerId, input.id))
      .orderBy(desc(smsMessages.id))
      .limit(100),
    consent: await db
      .select()
      .from(smsConsentEvents)
      .where(eq(smsConsentEvents.customerId, input.id))
      .orderBy(desc(smsConsentEvents.id))
      .limit(50),
  }));
const preferences = requirePermission('page:customer-club')
  .input(
    z.object({
      customerId: z.number().int().positive(),
      consent: z.enum(['unknown', 'opted_in', 'opted_out']),
      source: z.string().trim().min(1).max(300),
      tags: z.array(z.string().trim().min(1).max(100)).max(30),
      serviceEnabled: z.boolean(),
    }),
  )
  .handler(({ input, context }) =>
    guarded(async () => {
      await updateConsent(
        input.customerId,
        input.consent,
        input.source,
        input.tags,
        input.serviceEnabled,
        context.user!.id,
      );
      return { success: true };
    }),
  );
const saveSettings = requirePermission('api:customer-club:admin')
  .input(clubSettingsSchema)
  .handler(({ input }) =>
    guarded(async () => {
      await saveClubSettings(input);
      return { success: true };
    }),
  );
const setKey = requirePermission('api:customer-club:admin')
  .input(
    z.object({
      key: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9]{10,200}$/),
    }),
  )
  .handler(({ input }) =>
    guarded(async () => {
      await writeSmsKey(input.key);
      await saveClubSettings({ ...(await clubSettings()), enabled: false });
      return { success: true };
    }),
  );
const checkConnection = requirePermission('api:customer-club:admin').handler(() =>
  guarded(async () => {
    const key = await readSmsKey();
    if (!key) throw new Error('ابتدا کلید را ذخیره کنید');
    const balance = await new Kavenegar(key).balance();
    runtime.balanceRials = balance;
    return { balanceRials: balance };
  }),
);
const testMessage = requirePermission('api:customer-club:admin')
  .input(z.object({ phone: z.string().max(30) }))
  .handler(({ input }) =>
    guarded(async () => {
      const phone = normalizeMobile(input.phone);
      const config = await clubSettings();
      const key = await readSmsKey();
      if (!phone || !key || !config.sender)
        throw new Error('کلید، خط ارسال و شماره تست معتبر لازم است');
      const { randomBytes } = await import('node:crypto');
      const result = await new Kavenegar(key).send(config.sender, [
        {
          phone,
          text: `${config.shopName || 'تاردیس'}: پیامک آزمایشی اتصال باشگاه مشتریان`,
          localId: String(randomBytes(6).readUIntBE(0, 6)),
        },
      ]);
      return { accepted: result.some((r) => !!r.messageid) };
    }),
  );
const prepare = requirePermission('page:customer-club')
  .input(campaignInputSchema)
  .handler(({ input, context }) =>
    guarded(() => prepareCampaign(input, context.user!.id, isAdmin(context.user?.role))),
  );
const detail = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(async ({ input }) => ({
    campaign: await db.select().from(smsCampaigns).where(eq(smsCampaigns.id, input.id)).get(),
    messages: await db.select().from(smsMessages).where(eq(smsMessages.campaignId, input.id)),
    redemptions: await db
      .select()
      .from(smsRedemptions)
      .where(eq(smsRedemptions.campaignId, input.id)),
  }));
const confirm = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(({ input, context }) =>
    guarded(async () => {
      await confirmCampaign(input.id, isAdmin(context.user?.role));
      return { success: true };
    }),
  );
const refreshReview = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(({ input, context }) =>
    guarded(async () => {
      await refreshCampaignReview(input.id, isAdmin(context.user?.role));
      return { success: true };
    }),
  );
const control = requirePermission('page:customer-club')
  .input(idSchema.extend({ action: z.enum(['pause', 'cancel']) }))
  .handler(({ input, context }) =>
    guarded(async () => {
      const c = await db.select().from(smsCampaigns).where(eq(smsCampaigns.id, input.id)).get();
      if (!c || (c.kind === 'promotion' && !isAdmin(context.user?.role)))
        throw new ORPCError('FORBIDDEN');
      await db.transaction(async (tx) => {
        await tx
          .update(smsCampaigns)
          .set({ status: input.action === 'pause' ? 'paused' : 'canceled' })
          .where(
            and(
              eq(smsCampaigns.id, input.id),
              inArray(smsCampaigns.status, ['draft', 'scheduled', 'queued', 'paused']),
            ),
          );
        if (input.action === 'cancel')
          await tx
            .update(smsMessages)
            .set({ status: 'canceled', updatedAt: Date.now() })
            .where(
              and(
                eq(smsMessages.campaignId, input.id),
                inArray(smsMessages.status, ['queued', 'draft']),
              ),
            );
      });
      return { success: true };
    }),
  );
const saveTemplate = requirePermission('api:customer-club:admin')
  .input(
    z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(100),
      body: z.string().trim().min(1).max(1600),
    }),
  )
  .handler(({ input }) =>
    guarded(async () => {
      const t = await db
        .select()
        .from(smsTemplates)
        .where(and(eq(smsTemplates.id, input.id), eq(smsTemplates.active, true)))
        .get();
      if (!t) throw new Error('الگو تغییر کرده است');
      const missing = renderSms(
        input.body,
        Object.fromEntries(SMS_VARIABLES.map((v) => [v, 'نمونه'])),
      ).missing;
      if (missing.length) throw new Error(`متغیر نامعتبر: ${missing.join('، ')}`);
      await db.transaction(async (tx) => {
        await tx.update(smsTemplates).set({ active: false }).where(eq(smsTemplates.id, t.id));
        await tx
          .insert(smsTemplates)
          .values({
            key: t.key,
            name: input.name,
            body: input.body,
            kind: t.kind,
            version: t.version + 1,
          });
      });
      return { success: true };
    }),
  );
const saveSegment = requirePermission('page:customer-club')
  .input(z.object({ name: z.string().trim().min(1).max(100), filter: audienceSchema }))
  .handler(async ({ input }) => {
    await db.insert(smsSegments).values({ name: input.name, filter: JSON.stringify(input.filter) });
    return { success: true };
  });
const order = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(async ({ input }) => {
    const invoice = await db.select().from(invoices).where(eq(invoices.id, input.id)).get();
    const stored = await db
      .select()
      .from(smsFulfillment)
      .where(eq(smsFulfillment.invoiceId, input.id))
      .get();
    const fulfillment = invoice?.deliveryDate
      ? {
          invoiceId: invoice.id,
          status: 'collected',
          version: stored?.version ?? 0,
          updatedAt: invoice.deliveryDate.getTime(),
        }
      : stored;
    return {
      invoice,
      fulfillment,
      customer: invoice?.customerId
        ? await db.select().from(customers).where(eq(customers.id, invoice.customerId)).get()
        : undefined,
    };
  });
const setReady = requirePermission('page:customer-club')
  .input(idSchema.extend({ status: z.enum(['pending', 'ready', 'collected']) }))
  .handler(({ input }) =>
    guarded(async () => {
      await db.transaction(async (tx) => {
        const invoice = await tx.select().from(invoices).where(eq(invoices.id, input.id)).get();
        if (
          !invoice ||
          invoice.status === 'canceled' ||
          !invoice.customerId ||
          invoice.type === 'buy' ||
          invoice.repairIsConsumable
        )
          throw new Error('این فاکتور برای پیام مشتری مناسب نیست');
        if (input.status === 'ready' && invoice.deliveryDate)
          throw new Error('سفارش قبلاً تحویل شده است');
        const current = await tx
          .select()
          .from(smsFulfillment)
          .where(eq(smsFulfillment.invoiceId, input.id))
          .get();
        const version =
          (current?.version ?? 0) +
          (input.status === 'ready' && current?.status !== 'ready' ? 1 : 0);
        await tx
          .insert(smsFulfillment)
          .values({ invoiceId: input.id, status: input.status, version, updatedAt: Date.now() })
          .onConflictDoUpdate({
            target: smsFulfillment.invoiceId,
            set: { status: input.status, version, updatedAt: Date.now() },
          });
        if (input.status !== 'ready') {
          const campaigns = await tx
            .select()
            .from(smsCampaigns)
            .where(eq(smsCampaigns.invoiceId, input.id));
          for (const c of campaigns)
            await tx
              .update(smsMessages)
              .set({ status: 'skipped', reason: 'سفارش دیگر آماده نیست' })
              .where(
                and(
                  eq(smsMessages.campaignId, c.id),
                  inArray(smsMessages.status, ['draft', 'queued']),
                ),
              );
        }
      });
      return { success: true };
    }),
  );
const redemption = requirePermission('page:customer-club')
  .input(
    z.object({ campaignId: z.number().int().positive(), invoiceId: z.number().int().positive() }),
  )
  .handler(({ input, context }) =>
    guarded(async () => {
      const invoice = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, input.invoiceId))
        .get();
      const campaign = await db
        .select()
        .from(smsCampaigns)
        .where(eq(smsCampaigns.id, input.campaignId))
        .get();
      if (
        !invoice ||
        invoice.status !== 'paid' ||
        invoice.type === 'buy' ||
        !campaign ||
        campaign.kind !== 'promotion'
      )
        throw new Error('کمپین تبلیغاتی و فاکتور تسویه‌شده لازم است');
      const message = await db
        .select()
        .from(smsMessages)
        .where(
          and(
            eq(smsMessages.campaignId, campaign.id),
            eq(smsMessages.customerId, invoice.customerId ?? 0),
          ),
        )
        .get();
      if (!message) throw new Error('مشتری در این کمپین نبوده است');
      await db
        .insert(smsRedemptions)
        .values({ ...input, actorId: context.user!.id, at: Date.now() })
        .onConflictDoNothing();
      return { success: true };
    }),
  );
const attempts = requirePermission('page:customer-club')
  .input(idSchema)
  .handler(({ input }) => db.select().from(smsAttempts).where(eq(smsAttempts.messageId, input.id)));
const removeLocalBlock = requirePermission('api:customer-club:admin')
  .input(z.object({ phone: z.string(), source: z.string().trim().min(1).max(300) }))
  .handler(({ input, context }) =>
    guarded(async () => {
      const phone = normalizeMobile(input.phone);
      if (!phone) throw new Error('شماره نامعتبر');
      const block = await db
        .select()
        .from(smsSuppressions)
        .where(eq(smsSuppressions.phone, phone))
        .get();
      if (block?.reason === 'مسدودشده در کاوه‌نگار')
        throw new Error('رفع مسدودی خط باید توسط مشتری و کاوه‌نگار انجام شود');
      const c = await db.select().from(customers);
      const match = c.find((row) => normalizeMobile(row.phone) === phone);
      if (!match) throw new Error('مشتری یافت نشد');
      await db
        .insert(smsConsentEvents)
        .values({
          customerId: match.id,
          phone,
          consent: 'رفع لغو با رضایت مجدد',
          source: input.source,
          actorId: context.user!.id,
          at: Date.now(),
        });
      await db.delete(smsSuppressions).where(eq(smsSuppressions.phone, phone));
      return { success: true };
    }),
  );
export default {
  overview,
  members,
  member,
  preferences,
  saveSettings,
  setKey,
  checkConnection,
  testMessage,
  prepare,
  detail,
  confirm,
  refreshReview,
  control,
  saveTemplate,
  saveSegment,
  order,
  setReady,
  redemption,
  attempts,
  removeLocalBlock,
};
