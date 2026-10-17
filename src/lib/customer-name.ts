/** Display full customer name from first + last. */
export function formatCustomerName(customer: {
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
}): string {
  if (customer.firstName != null || customer.lastName != null) {
    return [customer.firstName, customer.lastName]
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter(Boolean)
      .join(' ');
  }
  return customer.name?.trim() || '';
}

/** Split a legacy full name into firstName / lastName (first token / rest). */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const trimmed = fullName.trim();
  if (!trimmed) return { firstName: 'بدون نام', lastName: '' };
  const space = trimmed.search(/\s+/);
  if (space < 0) return { firstName: trimmed, lastName: '' };
  return {
    firstName: trimmed.slice(0, space).trim(),
    lastName: trimmed.slice(space).trim(),
  };
}
