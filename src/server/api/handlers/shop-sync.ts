import { ORPCError } from '@orpc/server';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import {
  lastShopSync,
  linkShop,
  readShopLink,
  ShopLinkError,
  syncSite,
  unlinkShop,
} from '@/server/services/shop-sync';

/** Link state for the settings screen. The token itself never reaches the browser. */
const status = requirePermission('api:shop-sync').handler(async () => {
  const link = await readShopLink();
  return {
    site: link?.site ?? syncSite(),
    linked: !!link,
    linkedAs: link?.linkedAs ?? null,
    linkedAt: link?.linkedAt ?? null,
    lastSync: link ? lastShopSync() : null,
  };
});

const link = requirePermission('api:shop-sync')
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

const unlink = requirePermission('api:shop-sync').handler(async () => ({
  revokedOnline: await unlinkShop(),
}));

export default { status, link, unlink };
