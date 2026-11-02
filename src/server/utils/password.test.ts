import { describe, expect, it } from 'bun:test';
import { hashPassword, verifyPassword } from './password';

describe('password', () => {
  it('verifies the right password and rejects wrong or malformed ones', async () => {
    const hash = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
});
