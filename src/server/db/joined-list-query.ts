import type { Table } from 'drizzle-orm';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  getTableName,
  gte,
  inArray,
  like,
  lte,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm';
import z from 'zod';
import { db } from './index';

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

  // Allow explicit operators: { eq }, { ne }, { in }, { notIn/nin }, { like }, { from/to } or { gte/lte }
  if (isPlainObject(value)) {
    const obj = value as FilterObjectWithRange;
    const parts = [] as any[];

    if (obj.eq !== undefined) parts.push(eq(column as any, coerceFilterBound(obj.eq) as any));

    if (obj.ne !== undefined) parts.push(ne(column as any, coerceFilterBound(obj.ne) as any));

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
    if (from !== undefined) parts.push(gte(column as any, coerceFilterBound(from) as any));

    const to = obj.to ?? obj.lte;
    if (to !== undefined) parts.push(lte(column as any, coerceFilterBound(to) as any));

    if (!parts.length) return undefined;

    return parts.length === 1 ? parts[0] : and(...parts);
  }

  // Convenience defaults
  if (typeof value === 'string') return like(column as any, `%${value}%`);

  // number | boolean | Date
  return eq(column as any, coerceFilterBound(value) as any);
}

interface RelationConfig<T extends Table = any> {
  table: T;
  join: any;
}

export interface JoinedListResult<T = any> {
  success: true;
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

type TransformedListData<
  TMainTable extends Table,
  TRelations extends Record<string, RelationConfig>,
> = TMainTable['$inferSelect'] & {
  [K in keyof TRelations]: TRelations[K]['table']['$inferSelect'];
};

export interface RelationalSearch<T extends Table = any> {
  table: T;
  field: keyof T['$inferSelect'];
}

type TableFieldPaths<TMainTable extends Table, TRelations extends Record<string, RelationConfig>> =
  | `${TMainTable['_']['name']}.${keyof TMainTable['$inferSelect'] & string}`
  | {
      [
        K in keyof TRelations
      ]: `${K & string}.${keyof TRelations[K]['table']['$inferSelect'] & string}`;
    }[keyof TRelations];

function getAllFieldPaths<
  TMainTable extends Table,
  TRelations extends Record<string, RelationConfig>,
>(mainTable: TMainTable, relations: TRelations): TableFieldPaths<TMainTable, TRelations>[] {
  const paths: string[] = [];

  // Add main table fields
  const mainTableName = getTableName(mainTable);
  const mainColumns = Object.keys(getTableColumns(mainTable));
  for (const col of mainColumns) {
    paths.push(`${mainTableName}.${col}`);
  }

  // Add relation fields
  for (const [relName, { table }] of Object.entries(relations)) {
    const relColumns = Object.keys(getTableColumns(table));
    for (const col of relColumns) {
      paths.push(`${relName}.${col}`);
    }
  }

  return paths as TableFieldPaths<TMainTable, TRelations>[];
}

export function createJoinedListQuery<
  TMainTable extends Table,
  TRelations extends Record<string, RelationConfig>,
  TFieldPaths extends TableFieldPaths<TMainTable, TRelations>,
>({
  mainTable,
  relations,
  searchFields,
  defaultSort,
}: {
  mainTable: TMainTable;
  relations: TRelations;
  searchFields: TFieldPaths[];
  defaultSort: { field: TableFieldPaths<TMainTable, TRelations>; direction: 'asc' | 'desc' };
}) {
  const allFieldPaths = getAllFieldPaths(mainTable, relations);

  const filtersShape = Object.fromEntries(
    allFieldPaths.map((path) => [path, filterValueSchema]),
  ) as Record<TableFieldPaths<TMainTable, TRelations>, typeof filterValueSchema>;

  const inputSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    sort: z
      .object({
        field: z.enum(allFieldPaths),
        direction: z.enum(['asc', 'desc']),
      })
      .optional(),
    search: z.string().optional(),
    filters: z.object(filtersShape).partial().optional(),
  });

  return {
    inputSchema,
    async execute(
      input: z.infer<typeof inputSchema>,
    ): Promise<JoinedListResult<TransformedListData<TMainTable, TRelations>>> {
      const { page = 1, pageSize = 20, sort, search, filters } = input;
      const offset = (page - 1) * pageSize;

      // Build select object
      const selectObj: Record<string, any> = { [getTableName(mainTable)]: mainTable };
      for (const [key, { table }] of Object.entries(relations)) {
        selectObj[key] = table;
      }

      // Build base query
      let baseQuery: any = db.select(selectObj).from(mainTable);
      for (const { table, join } of Object.values(relations)) {
        baseQuery = baseQuery.leftJoin(table, join);
      }

      // Build filter conditions
      const filterConditions: any[] = [];
      if (filters) {
        for (const [fieldPath, value] of Object.entries(filters)) {
          if (value === undefined) continue;

          // Parse field string like "bills.id" or "customer.name"
          const [tableName, fieldName] = fieldPath.split('.') as [string, string];

          let column: any;
          if (tableName === getTableName(mainTable)) {
            const columns = getTableColumns(mainTable);
            column = columns[fieldName];
          } else {
            // Find the relation
            const relation = relations[tableName];
            if (relation) {
              const columns = getTableColumns(relation.table);
              column = columns[fieldName];
            } else {
              continue; // Skip if table not found in relations
            }
          }

          const condition = buildCondition(column, value);
          if (condition) {
            filterConditions.push(condition);
          }
        }
      }

      // Build search conditions
      const searchConditions: any[] = [];
      if (search) {
        for (const searchFieldStr of searchFields) {
          // Parse field string like "bills.id" or "customer.name"
          const [tableName, fieldName] = searchFieldStr.split('.') as [string, string];

          let table: any;
          if (tableName === getTableName(mainTable)) {
            table = mainTable;
          } else {
            // Find the relation
            const relation = relations[tableName];
            if (relation) {
              table = relation.table;
            } else {
              continue; // Skip if table not found in relations
            }
          }
          const columns = getTableColumns(table);
          const column = columns[fieldName];
          if (column) {
            searchConditions.push(sql`${column} like ${`%${search}%`}`);
          }
        }
      }

      // Combine filter and search conditions
      let queryWithWhere: any = baseQuery;
      const allConditions: any[] = [...filterConditions];
      if (searchConditions.length > 0) {
        allConditions.push(sql.join(searchConditions, sql` or `));
      }
      if (allConditions.length > 0) {
        queryWithWhere = queryWithWhere.where(and(...allConditions));
      }

      // Apply sorting
      const sortFieldStr = sort?.field || defaultSort.field;
      const sortDirection = sort?.direction || defaultSort.direction;

      // Parse field string like "bills.id" or "customer.name"
      const [tableName, fieldName] = sortFieldStr.split('.') as [string, string];

      let sortColumn: any;

      if (tableName === getTableName(mainTable)) {
        sortColumn = mainTable[fieldName];
      } else {
        // Find the relation
        const relation = relations[tableName];
        if (relation) {
          sortColumn = relation.table[fieldName];
        } else {
          // Fallback to main table id
          sortColumn = (mainTable as any).id;
        }
      }

      const queryWithOrder: any = queryWithWhere.orderBy(
        sortDirection === 'desc' ? desc(sortColumn) : asc(sortColumn),
      );

      // Get total count with same conditions
      let countQuery: any = db.select({ count: sql<number>`count(*)` }).from(mainTable);
      for (const { table, join } of Object.values(relations)) {
        countQuery = countQuery.leftJoin(table, join);
      }

      // Apply same combined conditions to count query
      if (allConditions.length > 0) {
        countQuery = countQuery.where(and(...allConditions));
      }

      const [{ count }] = await countQuery;

      // Get items
      const items = await queryWithOrder.limit(pageSize).offset(offset);

      // Transform data
      const data = items.map((item) => {
        const result: any = item[getTableName(mainTable)];
        for (const [key] of Object.entries(relations)) {
          result[key] = item[key];
        }
        return result;
      });

      return {
        success: true,
        data,
        pagination: {
          page,
          pageSize,
          total: count,
          totalPages: Math.ceil(count / pageSize),
        },
      };
    },
  };
}
