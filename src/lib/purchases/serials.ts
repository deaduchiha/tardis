import { normalizeDigits } from './money';

export interface ParsedSerials {
  serials: string[];
  /** Serials that appear more than once in the input (each listed once) */
  duplicates: string[];
}

/**
 * Parse scanned / pasted serials: one per line, or separated by comma, semicolon or tab.
 * Barcode scanners usually send each code followed by Enter.
 */
export function parseSerials(text: string | null | undefined): ParsedSerials {
  const tokens = normalizeDigits(text ?? '')
    .split(/[\n\r,;\t،]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const dupes = new Set<string>();
  const serials: string[] = [];
  for (const token of tokens) {
    const key = token.toUpperCase();
    if (seen.has(key)) {
      dupes.add(token);
      continue;
    }
    seen.add(key);
    serials.push(token);
  }
  return { serials, duplicates: [...dupes] };
}

export type SerialIssue =
  | { code: 'DUPLICATE'; serials: string[] }
  | { code: 'COUNT_MISMATCH'; expected: number; actual: number };

/** Serial products: exactly one unique serial per unit. */
export function validateSerials(parsed: ParsedSerials, qty: number): SerialIssue[] {
  const issues: SerialIssue[] = [];
  if (parsed.duplicates.length) issues.push({ code: 'DUPLICATE', serials: parsed.duplicates });
  if (parsed.serials.length !== qty)
    issues.push({ code: 'COUNT_MISMATCH', expected: qty, actual: parsed.serials.length });
  return issues;
}

export function serialIssueMessage(issue: SerialIssue): string {
  if (issue.code === 'DUPLICATE') return `سریال تکراری: ${issue.serials.join('، ')}`;
  return `تعداد سریال‌ها (${issue.actual}) با تعداد (${issue.expected}) برابر نیست`;
}
