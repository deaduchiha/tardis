import { describe, expect, test } from 'bun:test';
import { numberToPersianWords } from './number-to-persian-words';

describe('numberToPersianWords', () => {
  test('spells small numbers', () => {
    expect(numberToPersianWords(0)).toBe('صفر');
    expect(numberToPersianWords(7)).toBe('هفت');
    expect(numberToPersianWords(15)).toBe('پانزده');
    expect(numberToPersianWords(42)).toBe('چهل و دو');
    expect(numberToPersianWords(100)).toBe('صد');
    expect(numberToPersianWords(315)).toBe('سیصد و پانزده');
  });

  test('spells thousands and millions', () => {
    expect(numberToPersianWords(1000)).toBe('یک هزار');
    expect(numberToPersianWords(15_000_000)).toBe('پانزده میلیون');
    expect(numberToPersianWords(1_250_000)).toBe('یک میلیون و دویست و پنجاه هزار');
  });

  test('skips empty groups', () => {
    expect(numberToPersianWords(1_000_005)).toBe('یک میلیون و پنج');
    expect(numberToPersianWords(2_000_000_000)).toBe('دو میلیارد');
  });

  test('rejects invalid input', () => {
    expect(() => numberToPersianWords(-1)).toThrow(RangeError);
    expect(() => numberToPersianWords(1.5)).toThrow(RangeError);
  });
});
