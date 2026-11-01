import { describe, expect, it } from 'bun:test';
import { invoices, parts, products, customers } from '@/server/db/schema';
import { listQueryInputSchema } from './list-query';

describe('listQueryInputSchema search hardening', () => {
  it('transforms empty string search to undefined (prevents 422 INPUT_VALIDATION_FAILED)', () => {
    const schema = listQueryInputSchema(parts);
    const parsed = schema.parse({ page: 1, pageSize: 30, search: '' });
    expect(parsed.search).toBeUndefined();
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(30);
  });

  it('transforms whitespace-only search string to undefined', () => {
    const schema = listQueryInputSchema(products);
    const parsed = schema.parse({ page: 2, pageSize: 20, search: '    ' });
    expect(parsed.search).toBeUndefined();
  });

  it('preserves and trims valid search queries', () => {
    const schema = listQueryInputSchema(customers);
    const parsed = schema.parse({ page: 1, pageSize: 20, search: '  علی  ' });
    expect(parsed.search).toBe('علی');
  });

  it('allows omitted search field', () => {
    const schema = listQueryInputSchema(parts);
    const parsed = schema.parse({ page: 1, pageSize: 10 });
    expect(parsed.search).toBeUndefined();
  });

  it('allows explicit undefined search', () => {
    const schema = listQueryInputSchema(parts);
    const parsed = schema.parse({ page: 1, pageSize: 10, search: undefined });
    expect(parsed.search).toBeUndefined();
  });
});

describe('listQueryInputSchema filter operators support', () => {
  it('supports in operator for array values (e.g. type: in: [service, repair])', () => {
    const schema = listQueryInputSchema(invoices);
    const parsed = schema.parse({
      page: 1,
      pageSize: 30,
      filters: {
        type: { in: ['service', 'repair'] },
      },
    });
    expect(parsed.filters?.type).toEqual({ in: ['service', 'repair'] });
  });

  it('supports ne operator (e.g. status: ne: canceled)', () => {
    const schema = listQueryInputSchema(invoices);
    const parsed = schema.parse({
      page: 1,
      pageSize: 30,
      filters: {
        status: { ne: 'canceled' },
      },
    });
    expect(parsed.filters?.status).toEqual({ ne: 'canceled' });
  });

  it('supports combined filters matching JobPicker query without validation failure', () => {
    const schema = listQueryInputSchema(invoices);
    const parsed = schema.parse({
      page: 1,
      pageSize: 30,
      sort: { field: 'id', direction: 'desc' },
      search: '',
      filters: {
        type: { in: ['service', 'repair'] },
        status: { ne: 'canceled' },
        repairIsConsumable: { eq: false },
      },
    });

    expect(parsed.search).toBeUndefined();
    expect(parsed.filters?.type).toEqual({ in: ['service', 'repair'] });
    expect(parsed.filters?.status).toEqual({ ne: 'canceled' });
    expect(parsed.filters?.repairIsConsumable).toEqual({ eq: false });
  });

  it('supports notIn and nin operators', () => {
    const schema = listQueryInputSchema(invoices);
    const parsed = schema.parse({
      page: 1,
      pageSize: 10,
      filters: {
        type: { notIn: ['buy'] },
        status: { nin: ['draft'] },
      },
    });
    expect(parsed.filters?.type).toEqual({ notIn: ['buy'] });
    expect(parsed.filters?.status).toEqual({ nin: ['draft'] });
  });
});
