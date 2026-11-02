import { describe, expect, it } from 'bun:test';
import {
  clearFailures,
  lockedSeconds,
  recordFailure,
  throttleKey,
  throttleSize,
} from './login-throttle';

describe('login throttle', () => {
  it('locks after 5 failures, unlocks after a minute, and clears on success', () => {
    const key = throttleKey('Ali', '10.0.0.5');
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordFailure(key, t0);
    expect(lockedSeconds(key, t0)).toBe(0);
    recordFailure(key, t0);
    expect(lockedSeconds(key, t0)).toBe(60);
    expect(lockedSeconds(key, t0 + 61_000)).toBe(0);
    recordFailure(key, t0 + 61_000);
    expect(lockedSeconds(key, t0 + 61_000)).toBe(0);
    clearFailures(key);
    expect(lockedSeconds(key, t0)).toBe(0);
  });

  it('keys are case-insensitive per username and separate per address', () => {
    expect(throttleKey('ALI', 'a')).toBe(throttleKey('ali', 'a'));
    expect(throttleKey('ali', 'a')).not.toBe(throttleKey('ali', 'b'));
  });

  it('forgets old entries so random usernames cannot grow the map', () => {
    const t0 = 5_000_000;
    for (let i = 0; i < 50; i++) recordFailure(throttleKey(`user${i}`, 'x'), t0);
    recordFailure(throttleKey('later', 'x'), t0 + 61_000);
    expect(throttleSize()).toBe(1);
  });
});
