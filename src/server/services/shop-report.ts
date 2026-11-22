import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '@/server/db';
import { invoices, products } from '@/server/db/schema';

const timeZone = 'Asia/Tehran';
const dayMs = 86_400_000;
const localDate = new Intl.DateTimeFormat('en-CA', {
  calendar: 'gregory',
  numberingSystem: 'latn',
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const isoDay = (stamp: number) => new Date(stamp).toISOString().slice(0, 10);

export async function buildSnapshot(now = Date.now()) {
  const today = Date.parse(localDate.format(now) + 'T00:00:00Z');
  // The weeks start on Saturday. Start four full weeks before the current one.
  const weekStart = today - ((new Date(today).getUTCDay() + 1) % 7) * dayMs;
  const weeklyStart = weekStart - 28 * dayMs;
  const start = today - 99 * dayMs;
  const [salesRows, stockRows, alerts] = await db.batch([
    db
      .select({ date: invoices.createdDate, total: invoices.totalPrice })
      .from(invoices)
      .where(
        and(
          eq(invoices.type, 'sell'),
          inArray(invoices.status, ['posted', 'paid']),
          gte(invoices.createdDate, new Date(start - dayMs)),
          lte(invoices.createdDate, new Date(now)),
        ),
      ),
    db
      .select({ category: products.category, qty: sql<number>`sum(max(${products.qty}, 0))` })
      .from(products)
      .groupBy(products.category),
    db
      .select({ id: products.id, name: products.name, qty: products.qty })
      .from(products)
      .where(and(lte(products.qty, 3), sql`length(${products.name}) > 0`))
      .orderBy(asc(products.qty), asc(products.id))
      .limit(20),
  ]);
  const daily = Array.from({ length: (today - start) / dayMs + 1 }, (_, index) => ({
    date: isoDay(start + index * dayMs),
    total: 0,
    invoiceCount: 0,
  }));
  const dayTotals = new Map(daily.map((row) => [row.date, row]));
  for (const invoice of salesRows) {
    const day = dayTotals.get(localDate.format(invoice.date));
    if (day) {
      day.total += invoice.total;
      day.invoiceCount++;
    }
  }
  const weekly = Array.from({ length: 5 }, (_, index) => {
    const from = (weeklyStart - start) / dayMs + index * 7;
    const days = daily.slice(from, from + 7);
    return {
      date: days[0]!.date,
      total: days.reduce((sum, day) => sum + day.total, 0),
      invoiceCount: days.reduce((sum, day) => sum + day.invoiceCount, 0),
    };
  });

  const counts = { new: 0, secondHand: 0, accessory: 0, other: 0 };
  for (const { category, qty } of stockRows) {
    const key =
      category === 'new' || category === 'secondHand' || category === 'accessory'
        ? category
        : 'other';
    counts[key] += qty;
  }

  return {
    version: 2 as const,
    generatedAt: now,
    sales: { currency: 'IRT' as const, timeZone, daily, weekly },
    inventory: {
      counts,
      lowStock: alerts.map(({ id, name, qty }) => ({
        id,
        name: name.slice(0, 300),
        qty: Math.max(qty, 0),
      })),
    },
  };
}
