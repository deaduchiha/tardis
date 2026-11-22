import { ORPCError } from '@orpc/server';
import { REMOTE_ADDRESS_HEADER } from '@/server/utils/remote-address';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { linkShop, ShopLinkError, shopSyncStatus, unlinkShop } from '@/server/services/shop-sync';

/** Link state for the settings screen. The token itself never reaches the browser. */
const hostOnly = requirePermission('api:shop-sync').use(({ context, next }) => {
  const address = context.reqHeaders?.get(REMOTE_ADDRESS_HEADER);
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') {
    throw new ORPCError('FORBIDDEN', { message: 'این تنظیمات فقط در سیستم میزبان در دسترس است.' });
  }
  return next();
});

const status = hostOnly.handler(() => shopSyncStatus());

const link = hostOnly
  .input(
    z.object({ phone: z.string().trim().min(1).max(30), password: z.string().min(1).max(200) }),
  )
  .handler(async ({ input }) => {
    try {
      const l = await linkShop(input.phone, input.password);
      return { linkedAs: l.linkedAs };
    } catch (err) {
      if (err instanceof ShopLinkError)
        throw new ORPCError('BAD_REQUEST', { message: err.message });
      throw err;
    }
  });

const unlink = hostOnly.handler(async () => ({
  revokedOnline: await unlinkShop(),
}));

export default { status, link, unlink };
