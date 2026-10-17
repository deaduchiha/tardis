import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import {
  invoicePartUsages,
  partItems,
  parts,
  repairRequests,
  repairRequestToolItems,
  users,
  workshopPartUsages,
} from '@/server/db/schema';

const filterInput = z.object({
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
  technicianId: z.coerce.number().int().min(1).optional(),
  recentLimit: z.coerce.number().int().min(1).max(100).default(40),
});

interface TechAgg {
  userId: number;
  userName: string;
  requestTotal: number;
  pending: number;
  accepted: number;
  rejected: number;
  repairCount: number;
  serviceCount: number;
  requestTotalPrice: number;
  reviewMsSum: number;
  reviewCount: number;
  toolUsagesCount: number;
  toolQtySum: number;
  toolBuyCostSum: number;
  toolSellRevenueSum: number;
  pendingToolQty: number;
}

function emptyTech(userId: number, userName: string): TechAgg {
  return {
    userId,
    userName,
    requestTotal: 0,
    pending: 0,
    accepted: 0,
    rejected: 0,
    repairCount: 0,
    serviceCount: 0,
    requestTotalPrice: 0,
    reviewMsSum: 0,
    reviewCount: 0,
    toolUsagesCount: 0,
    toolQtySum: 0,
    toolBuyCostSum: 0,
    toolSellRevenueSum: 0,
    pendingToolQty: 0,
  };
}

const getOverview = requirePermission('api:technician-monitor')
  .input(filterInput)
  .handler(async ({ input }) => {
    const technicians = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.role, 'technician'))
      .orderBy(users.name);

    const technicianIds = technicians.map((t) => t.id);
    const techMap = new Map(technicians.map((t) => [t.id, emptyTech(t.id, t.name)]));

    if (technicianIds.length === 0) {
      return {
        success: true as const,
        kpis: {
          requestTotal: 0,
          pending: 0,
          accepted: 0,
          rejected: 0,
          toolUsagesCount: 0,
          toolQtySum: 0,
          toolBuyCostSum: 0,
          toolSellRevenueSum: 0,
          toolMargin: 0,
          pendingToolQty: 0,
          avgReviewHours: null as number | null,
        },
        byTechnician: [],
        byPart: [],
        recentRequests: [],
        recentToolUsages: [],
        filterOptions: { technicians: [] },
      };
    }

    const scopedIds =
      input.technicianId && technicianIds.includes(input.technicianId)
        ? [input.technicianId]
        : technicianIds;

    const requestConds = [inArray(repairRequests.createdByUserId, scopedIds)];
    if (input.fromDate) requestConds.push(gte(repairRequests.createdAt, input.fromDate));
    if (input.toDate) requestConds.push(lte(repairRequests.createdAt, input.toDate));

    const requestRows = await db
      .select({
        id: repairRequests.id,
        type: repairRequests.type,
        status: repairRequests.status,
        totalPrice: repairRequests.totalPrice,
        costAmount: repairRequests.costAmount,
        createdAt: repairRequests.createdAt,
        reviewedAt: repairRequests.reviewedAt,
        createdByUserId: repairRequests.createdByUserId,
        acceptedInvoiceId: repairRequests.acceptedInvoiceId,
        rejectReason: repairRequests.rejectReason,
        userName: users.name,
      })
      .from(repairRequests)
      .innerJoin(users, eq(repairRequests.createdByUserId, users.id))
      .where(and(...requestConds))
      .orderBy(desc(repairRequests.createdAt));

    let requestTotal = 0;
    let pending = 0;
    let accepted = 0;
    let rejected = 0;
    let reviewMsSum = 0;
    let reviewCount = 0;

    for (const row of requestRows) {
      const agg = techMap.get(row.createdByUserId) ?? emptyTech(row.createdByUserId, row.userName);
      agg.requestTotal += 1;
      agg.requestTotalPrice += row.totalPrice ?? 0;
      if (row.type === 'service') agg.serviceCount += 1;
      else agg.repairCount += 1;

      if (row.status === 'pending') {
        agg.pending += 1;
        pending += 1;
      } else if (row.status === 'accepted') {
        agg.accepted += 1;
        accepted += 1;
      } else if (row.status === 'rejected') {
        agg.rejected += 1;
        rejected += 1;
      }

      if (row.reviewedAt && row.createdAt) {
        const ms = row.reviewedAt.getTime() - row.createdAt.getTime();
        if (ms >= 0) {
          agg.reviewMsSum += ms;
          agg.reviewCount += 1;
          reviewMsSum += ms;
          reviewCount += 1;
        }
      }

      techMap.set(row.createdByUserId, agg);
      requestTotal += 1;
    }

    const usageConds = [inArray(invoicePartUsages.usedByUserId, scopedIds)];
    if (input.fromDate) usageConds.push(gte(invoicePartUsages.createdAt, input.fromDate));
    if (input.toDate) usageConds.push(lte(invoicePartUsages.createdAt, input.toDate));

    const workshopConds = [
      inArray(workshopPartUsages.usedByUserId, scopedIds),
      eq(workshopPartUsages.status, 'active'),
    ];
    if (input.fromDate) workshopConds.push(gte(workshopPartUsages.createdAt, input.fromDate));
    if (input.toDate) workshopConds.push(lte(workshopPartUsages.createdAt, input.toDate));

    const [invoiceUsageRows, workshopUsageRows] = await Promise.all([
      db
        .select({
          id: invoicePartUsages.id,
          invoiceId: invoicePartUsages.invoiceId,
          quantity: invoicePartUsages.quantity,
          unitPrice: invoicePartUsages.unitPrice,
          totalPrice: invoicePartUsages.totalPrice,
          createdAt: invoicePartUsages.createdAt,
          usedByUserId: invoicePartUsages.usedByUserId,
          userName: users.name,
          partItemId: invoicePartUsages.partItemId,
          serial: partItems.serial,
          cost: invoicePartUsages.unitCost,
          partId: partItems.partId,
          partName: parts.name,
        })
        .from(invoicePartUsages)
        .innerJoin(partItems, eq(invoicePartUsages.partItemId, partItems.id))
        .innerJoin(parts, eq(partItems.partId, parts.id))
        .innerJoin(users, eq(invoicePartUsages.usedByUserId, users.id))
        .where(and(...usageConds)),
      db
        .select({
          id: workshopPartUsages.id,
          quantity: workshopPartUsages.quantity,
          unitPrice: workshopPartUsages.unitPrice,
          totalPrice: workshopPartUsages.totalPrice,
          createdAt: workshopPartUsages.createdAt,
          usedByUserId: workshopPartUsages.usedByUserId,
          userName: users.name,
          partItemId: workshopPartUsages.partItemId,
          serial: partItems.serial,
          cost: workshopPartUsages.unitCost,
          partId: partItems.partId,
          partName: parts.name,
        })
        .from(workshopPartUsages)
        .innerJoin(partItems, eq(workshopPartUsages.partItemId, partItems.id))
        .innerJoin(parts, eq(partItems.partId, parts.id))
        .innerJoin(users, eq(workshopPartUsages.usedByUserId, users.id))
        .where(and(...workshopConds)),
    ]);

    const usageRows = [
      ...invoiceUsageRows.map((row) => ({
        ...row,
        source: 'invoice' as const,
        invoiceId: row.invoiceId as number | null,
      })),
      ...workshopUsageRows.map((row) => ({
        ...row,
        source: 'workshop' as const,
        invoiceId: null as number | null,
      })),
    ].sort((a, b) => {
      const ta = a.createdAt?.getTime() ?? 0;
      const tb = b.createdAt?.getTime() ?? 0;
      return tb - ta;
    });

    let toolUsagesCount = 0;
    let toolQtySum = 0;
    let toolBuyCostSum = 0;
    let toolSellRevenueSum = 0;

    const byPartMap = new Map<
      number,
      {
        partId: number;
        partItemId: number;
        partName: string;
        serial: string | null;
        usagesCount: number;
        qtySum: number;
        buyCostSum: number;
        sellRevenueSum: number;
      }
    >();

    for (const line of usageRows) {
      const qty = line.quantity ?? 0;
      const sellTotal = line.totalPrice ?? 0;
      const buyTotal = (line.cost ?? 0) * qty;
      const userId = line.usedByUserId!;

      toolUsagesCount += 1;
      toolQtySum += qty;
      toolBuyCostSum += buyTotal;
      toolSellRevenueSum += sellTotal;

      const agg = techMap.get(userId) ?? emptyTech(userId, line.userName ?? 'تکنسین');
      agg.toolUsagesCount += 1;
      agg.toolQtySum += qty;
      agg.toolBuyCostSum += buyTotal;
      agg.toolSellRevenueSum += sellTotal;
      techMap.set(userId, agg);

      const partRow = byPartMap.get(line.partItemId) ?? {
        partId: line.partId,
        partItemId: line.partItemId,
        partName: line.partName,
        serial: line.serial,
        usagesCount: 0,
        qtySum: 0,
        buyCostSum: 0,
        sellRevenueSum: 0,
      };
      partRow.usagesCount += 1;
      partRow.qtySum += qty;
      partRow.buyCostSum += buyTotal;
      partRow.sellRevenueSum += sellTotal;
      byPartMap.set(line.partItemId, partRow);
    }

    // Proposed tools still waiting on pending requests (ops signal)
    const pendingToolConds = [
      inArray(repairRequests.createdByUserId, scopedIds),
      eq(repairRequests.status, 'pending'),
    ];
    if (input.fromDate) pendingToolConds.push(gte(repairRequests.createdAt, input.fromDate));
    if (input.toDate) pendingToolConds.push(lte(repairRequests.createdAt, input.toDate));

    const pendingToolRows = await db
      .select({
        createdByUserId: repairRequests.createdByUserId,
        quantity: repairRequestToolItems.quantity,
      })
      .from(repairRequestToolItems)
      .innerJoin(repairRequests, eq(repairRequestToolItems.repairRequestId, repairRequests.id))
      .where(and(...pendingToolConds));

    let pendingToolQty = 0;
    for (const row of pendingToolRows) {
      const qty = row.quantity ?? 0;
      pendingToolQty += qty;
      const agg = techMap.get(row.createdByUserId);
      if (agg) agg.pendingToolQty += qty;
    }

    const byTechnician = Array.from(techMap.values())
      .filter((t) => scopedIds.includes(t.userId))
      .filter(
        (t) =>
          t.requestTotal > 0 ||
          t.toolUsagesCount > 0 ||
          t.pendingToolQty > 0 ||
          input.technicianId != null,
      )
      .map((t) => ({
        userId: t.userId,
        userName: t.userName,
        requestTotal: t.requestTotal,
        pending: t.pending,
        accepted: t.accepted,
        rejected: t.rejected,
        repairCount: t.repairCount,
        serviceCount: t.serviceCount,
        requestTotalPrice: t.requestTotalPrice,
        toolUsagesCount: t.toolUsagesCount,
        toolQtySum: t.toolQtySum,
        toolBuyCostSum: t.toolBuyCostSum,
        toolSellRevenueSum: t.toolSellRevenueSum,
        toolMargin: t.toolSellRevenueSum - t.toolBuyCostSum,
        pendingToolQty: t.pendingToolQty,
        avgReviewHours:
          t.reviewCount > 0
            ? Math.round((t.reviewMsSum / t.reviewCount / 3_600_000) * 10) / 10
            : null,
      }))
      .sort((a, b) => b.requestTotal + b.toolQtySum - (a.requestTotal + a.toolQtySum));

    // Ensure selected technician appears even with zero activity
    if (input.technicianId && !byTechnician.some((t) => t.userId === input.technicianId)) {
      const t = techMap.get(input.technicianId);
      if (t) {
        byTechnician.push({
          userId: t.userId,
          userName: t.userName,
          requestTotal: 0,
          pending: 0,
          accepted: 0,
          rejected: 0,
          repairCount: 0,
          serviceCount: 0,
          requestTotalPrice: 0,
          toolUsagesCount: 0,
          toolQtySum: 0,
          toolBuyCostSum: 0,
          toolSellRevenueSum: 0,
          toolMargin: 0,
          pendingToolQty: 0,
          avgReviewHours: null,
        });
      }
    }

    const byPart = Array.from(byPartMap.values())
      .map((r) => ({
        ...r,
        margin: r.sellRevenueSum - r.buyCostSum,
      }))
      .sort((a, b) => b.qtySum - a.qtySum);

    const recentRequests = requestRows.slice(0, input.recentLimit).map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      totalPrice: row.totalPrice,
      costAmount: row.costAmount,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt,
      technicianId: row.createdByUserId,
      technicianName: row.userName,
      acceptedInvoiceId: row.acceptedInvoiceId,
      rejectReason: row.rejectReason,
    }));

    const recentToolUsages = usageRows.slice(0, input.recentLimit).map((line) => ({
      id: line.id,
      source: line.source,
      invoiceId: line.invoiceId,
      technicianId: line.usedByUserId,
      technicianName: line.userName ?? 'تکنسین',
      partId: line.partId,
      partName: line.partName,
      serial: line.serial,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      totalPrice: line.totalPrice,
      buyCost: (line.cost ?? 0) * (line.quantity ?? 0),
      createdAt: line.createdAt,
    }));

    return {
      success: true as const,
      kpis: {
        requestTotal,
        pending,
        accepted,
        rejected,
        toolUsagesCount,
        toolQtySum,
        toolBuyCostSum,
        toolSellRevenueSum,
        toolMargin: toolSellRevenueSum - toolBuyCostSum,
        pendingToolQty,
        avgReviewHours:
          reviewCount > 0 ? Math.round((reviewMsSum / reviewCount / 3_600_000) * 10) / 10 : null,
      },
      byTechnician,
      byPart,
      recentRequests,
      recentToolUsages,
      filterOptions: {
        technicians,
      },
    };
  });

export default {
  getOverview,
};
