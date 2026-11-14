import type { SQL, Table } from 'drizzle-orm';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  like,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import z from 'zod';
import { db } from '@/server/db';

/** Operators kept on one object so range keys (from/to + gte/lte) are not stripped by Zod. */
const filterOpSchema = z
  .object({
    eq: z.union([z.string(), z.number(), z.boolean()]).optional(),
    ne: z.union([z.string(), z.number(), z.boolean()]).optional(),
    in: z.array(z.union([z.string(), z.number(), z.boolean()])).optional(),
    notIn: z.array(z.union([z.string(), z.number(), z.boolean()])).optional(),
    nin: z.array(z.union([z.string(), z.number(), z.boolean()])).optional(),
    like: z.string().optional(),
    from: z.any().optional(),
    to: z.any().optional(),
    gte: z.any().optional(),
    lte: z.any().optional(),
  })
  .refine(
    (obj) =>
      obj.eq !== undefined ||
      obj.ne !== undefined ||
      obj.in !== undefined ||
      obj.notIn !== undefined ||
      obj.nin !== undefined ||
      obj.like !== undefined ||
      obj.from !== undefined ||
      obj.to !== undefined ||
      obj.gte !== undefined ||
      obj.lte !== undefined,
    { message: 'Filter object must include at least one operator' },
  );

const filterValueSchema = z.union([z.string(), z.number(), z.boolean(), filterOpSchema]);

export function listQueryInputSchema<T extends Table>(table: T) {
  const columns = getTableColumns(table);
  const fields = Object.keys(columns) as Exclude<keyof T['_']['columns'], number | symbol>[];

  const filtersShape = Object.fromEntries(
    Object.keys(columns).map((key) => [key, filterValueSchema]),
  ) as Record<keyof T['_']['columns'], typeof filterValueSchema>;

  const schema = z.object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(200).default(20),
    search: z
      .string()
      .trim()
      .transform((s) => s || undefined)
      .optional(),
    sort: z
      .object({
        field: z.enum(fields),
        direction: z.enum(['asc', 'desc']).default('desc'),
      })
      .optional(),
    filters: z.object(filtersShape).partial().optional(),
  });

  return schema;
}

export type ListQueryInput<T extends Table> = z.infer<ReturnType<typeof listQueryInputSchema<T>>>;

interface FilterRange {
  from?: unknown;
  to?: unknown;
  gte?: unknown;
  lte?: unknown;
}

interface FilterObject {
  eq?: unknown;
  ne?: unknown;
  in?: unknown[];
  notIn?: unknown[];
  nin?: unknown[];
  like?: unknown;
}

type FilterObjectWithRange = FilterObject & FilterRange;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

/** MessagePort / JSON may turn Dates into ISO strings; drizzle timestamp columns need Date/number. */
function coerceFilterBound(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const asNumber = Number(value);
    if (Number.isFinite(asNumber) && !/^\d{4}-\d{2}-\d{2}/.test(value)) return new Date(asNumber);
    const asDate = new Date(value);
    if (!Number.isNaN(asDate.getTime())) return asDate;
  }
  return value;
}

function buildCondition(column: unknown, value: unknown) {
  if (value === undefined) return undefined;
  // Only date columns get date coercion: a text value like "0110" must stay text
  const bound = (v: unknown) =>
    (column as { columnType?: string }).columnType === 'SQLiteTimestamp' ? coerceFilterBound(v) : v;

  // Allow explicit operators: { eq }, { ne }, { in }, { notIn/nin }, { like }, { from/to } or { gte/lte }
  if (isPlainObject(value)) {
    const obj = value as FilterObjectWithRange;
    const parts = [] as any[];

    if (obj.eq !== undefined) parts.push(eq(column as any, bound(obj.eq) as any));

    if (obj.ne !== undefined) parts.push(ne(column as any, bound(obj.ne) as any));

    if (obj.in !== undefined) {
      if (Array.isArray(obj.in) && obj.in.length > 0) {
        parts.push(inArray(column as any, obj.in as any[]));
      } else {
        parts.push(sql`1=0`);
      }
    }

    const notInArr = obj.notIn ?? obj.nin;
    if (notInArr !== undefined) {
      if (Array.isArray(notInArr) && notInArr.length > 0) {
        parts.push(notInArray(column as any, notInArr as any[]));
      }
    }

    if (obj.like !== undefined) parts.push(like(column as any, `%${String(obj.like)}%`));

    const from = obj.from ?? obj.gte;
    if (from !== undefined) parts.push(gte(column as any, bound(from) as any));

    const to = obj.to ?? obj.lte;
    if (to !== undefined) parts.push(lte(column as any, bound(to) as any));

    if (!parts.length) return undefined;

    return parts.length === 1 ? parts[0] : and(...parts);
  }

  // Convenience defaults
  if (typeof value === 'string') return like(column as any, `%${value}%`);

  // number | boolean | Date
  return eq(column as any, bound(value) as any);
}

export async function runListQuery<T extends Table>(params: {
  table: T;
  input: ListQueryInput<T>;
  searchColumns?: (keyof T['_']['columns'])[];
  /** When search is present, these conditions are ORed with searchColumn likes (e.g. related table match). */
  extraSearchConditions?: any[];
  /** Extra condition ANDed with the filters (e.g. a NOT EXISTS subquery on a related table). */
  extraWhere?: SQL;
  defaultSort?: { field: keyof T['_']['columns']; direction?: 'asc' | 'desc' };
}) {
  const { table, input } = params;

  const columns = getTableColumns(table);

  const whereParts: any[] = [];

  if (input.filters) {
    for (const [key, value] of Object.entries(input.filters)) {
      const column = columns[key];
      if (!column) continue;

      const condition = buildCondition(column, value);
      if (condition) whereParts.push(condition);
    }
  }

  if (input.search) {
    const searchParts: any[] = [];
    if (params.searchColumns?.length) {
      const q = input.search;
      params.searchColumns
        .map((key) => columns[key])
        .filter(Boolean)
        .forEach((col) => searchParts.push(like(col as any, `%${q}%`)));
    }
    if (params.extraSearchConditions?.length) searchParts.push(...params.extraSearchConditions);
    if (searchParts.length) whereParts.push(or(...searchParts));
  }

  if (params.extraWhere) whereParts.push(params.extraWhere);

  const whereClause = whereParts.length ? and(...whereParts) : undefined;

  const sortField = input.sort?.field ?? params.defaultSort?.field ?? 'id';
  const sortDir = input.sort?.direction ?? params.defaultSort?.direction ?? 'desc';

  const sortColumn = columns[sortField] ?? columns.id;

  const offset = (input.page - 1) * input.pageSize;

  const [items, totalRow] = await Promise.all([
    db
      .select()
      .from(table)
      .where(whereClause)
      .orderBy(sortDir === 'asc' ? asc(sortColumn as any) : desc(sortColumn as any))
      .limit(input.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)` })
      .from(table)
      .where(whereClause)
      .get(),
  ]);

  const total = totalRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / input.pageSize));

  return {
    items,
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages,
    },
  };
}
