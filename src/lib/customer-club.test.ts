import { describe, expect, it } from 'bun:test';
import { normalizeMobile, renderSms, smsName, smsParts, isBirthday } from './customer-club';

describe('SMS personalization and phone identity', () => {
  it('normalizes Persian/Arabic digits and equivalent Iranian numbers', () => {
    for (const value of [
      '۰۹۱۲۱۲۳۴۵۶۷',
      '٠٩١٢١٢٣٤٥٦٧',
      '+98 912 123 4567',
      '00989121234567',
      '9121234567',
      '(0912) 123-4567',
    ])
      expect(normalizeMobile(value)).toBe('09121234567');
    for (const value of [null, '', '02112345678', '+12025550123', '0912abc4567'])
      expect(normalizeMobile(value)).toBeNull();
  });
  it('uses neutral greetings for placeholder names without guessing gender', () => {
    expect(smsName({ firstName: ' رضا ', lastName: ' احمدی ' })).toEqual({
      first_name: 'رضا',
      full_name: 'رضا احمدی',
      greeting: 'رضا عزیز',
    });
    expect(smsName({ firstName: 'بدون نام' }).greeting).toBe('مشتری گرامی');
    expect(smsName({}).full_name).toBe('مشتری گرامی');
  });
  it('blocks missing, unknown and executable-looking variables', () => {
    expect(
      renderSms('{greeting}، {shop_name}', { greeting: 'رضا عزیز', shop_name: 'تاردیس' }),
    ).toEqual({ text: 'رضا عزیز، تاردیس', missing: [] });
    expect(renderSms('{first_name} {unknown}', {}).missing).toContain('first_name');
    expect(renderSms('{process.exit()}', {}).missing).toContain('process.exit()');
  });
  it('renders a missing name as a complete greeting and keeps missing shop data visible', () => {
    const template = '{first_name} عزیز وقتت بخیر.\nسفارش شما آمادست\n{shop_phone}';
    const result = renderSms(template, { ...smsName({ firstName: 'بدون نام' }), shop_phone: '' });
    expect(result.text).toBe('مشتری عزیز وقتت بخیر.\nسفارش شما آمادست\n{shop_phone}');
    expect(result.missing).toEqual(['shop_phone']);
    expect(renderSms('{greeting} وقتتان بخیر.', smsName({}))).toEqual({
      text: 'مشتری گرامی وقتتان بخیر.',
      missing: [],
    });
  });
  it('requires only variables actually used in the template', () => {
    expect(
      renderSms('{first_name} عزیز وقتت بخیر.\nسفارش شما آمادست', {
        ...smsName({ firstName: 'رضا' }),
        shop_phone: '',
      }),
    ).toEqual({ text: 'رضا عزیز وقتت بخیر.\nسفارش شما آمادست', missing: [] });
    expect(renderSms('{shop_phone}', { shop_phone: '   ' })).toEqual({
      text: '{shop_phone}',
      missing: ['shop_phone'],
    });
  });
  it('counts Persian multipart boundaries including emoji and zero-width joins', () => {
    expect(smsParts('آ'.repeat(70))).toBe(1);
    expect(smsParts('آ'.repeat(71))).toBe(2);
    expect(smsParts('آ'.repeat(134))).toBe(2);
    expect(smsParts('آ'.repeat(135))).toBe(3);
    expect(smsParts('آ'.repeat(69) + '😀')).toBe(2);
  });
  it('matches birthdays in the Persian calendar and handles missing dates', () => {
    expect(isBirthday(null)).toBe(false);
    expect(
      isBirthday(new Date('2000-11-16T12:00:00'), new Date('2026-11-16T12:00:00Z'), true),
    ).toBe(true);
  });
});
