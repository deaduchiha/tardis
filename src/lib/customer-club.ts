import { getMonth, getDate } from 'date-fns-jalali';
import { getTehranDayKey } from './analytics-periods';
import { formatCustomerName } from './customer-name';

export const SMS_VARIABLES = [
  'first_name',
  'full_name',
  'greeting',
  'shop_name',
  'order_number',
  'pickup_hours',
  'shop_phone',
  'discount_code',
  'expiry_date',
] as const;
export type SmsVariable = (typeof SMS_VARIABLES)[number];
export const SMS_VARIABLE_LABELS: Record<SmsVariable, string> = {
  first_name: 'نام مشتری',
  full_name: 'نام کامل مشتری',
  greeting: 'خطاب محترمانه',
  shop_name: 'نام فروشگاه',
  order_number: 'شماره سفارش',
  pickup_hours: 'ساعات مراجعه',
  shop_phone: 'شماره تماس فروشگاه',
  discount_code: 'کد تخفیف',
  expiry_date: 'تاریخ پایان اعتبار',
};
export function describeSmsVariables(keys: string[]) {
  return keys.map((key) => SMS_VARIABLE_LABELS[key as SmsVariable] ?? key).join('، ');
}
export const SMS_LABELS: Record<string, string> = {
  draft: 'پیش‌نویس',
  scheduled: 'زمان‌بندی‌شده',
  queued: 'در صف',
  submitting: 'در حال ارسال',
  accepted: 'پذیرفته‌شده توسط اپراتور',
  delivered: 'تحویل‌شده',
  failed: 'ناموفق',
  unknown: 'نیازمند بررسی',
  skipped: 'حذف‌شده از ارسال',
  canceled: 'لغوشده',
  paused: 'متوقف',
  complete: 'پایان‌یافته',
  opted_in: 'دارای رضایت',
  opted_out: 'لغو دریافت',
  pending: 'در انتظار',
  ready: 'آماده دریافت',
  collected: 'تحویل‌شده',
};
export function normalizeMobile(value: string | null | undefined) {
  let phone = (value ?? '')
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[\s()-]/g, '');
  phone = phone.replace(/^(\+98|0098)/, '0');
  if (/^9\d{9}$/.test(phone)) phone = `0${phone}`;
  return /^09\d{9}$/.test(phone) ? phone : null;
}
export function smsName(customer: { firstName?: string | null; lastName?: string | null }) {
  const first = customer.firstName?.trim() ?? '';
  const full = formatCustomerName(customer);
  const missing = !first || /^(بدون نام|نامشخص|مشتری)$/.test(first);
  return {
    first_name: missing ? 'مشتری' : first,
    full_name: missing ? 'مشتری گرامی' : full,
    greeting: missing ? 'مشتری گرامی' : `${first} عزیز`,
  };
}
export function renderSms(body: string, values: Record<string, string>) {
  const missing = new Set<string>();
  const text = body.replace(/\{([^{}]+)\}/g, (token, key: string) => {
    if (!SMS_VARIABLES.includes(key as SmsVariable) || !values[key]?.trim()) {
      missing.add(key);
      // Keep unresolved fields visible. A preview must never disguise an incomplete message.
      return token;
    }
    return values[key];
  });
  if (/[{}]/.test(body.replace(/\{[^{}]+\}/g, ''))) missing.add('ساختار متغیر نامعتبر');
  return { text, missing: [...missing] };
}
/** UTF-16 units match Unicode SMS capacity; supplementary characters consume two units. */
export function smsParts(text: string) {
  return text.length <= 70 ? 1 : Math.ceil(text.length / 67);
}
export function isBirthday(birthDate: Date | null, now = new Date(), wholeMonth = false) {
  if (!birthDate) return false;
  const today = new Date(`${getTehranDayKey(now)}T12:00:00`);
  return (
    getMonth(birthDate) === getMonth(today) && (wholeMonth || getDate(birthDate) === getDate(today))
  );
}
export const BUILTIN_SMS_TEMPLATES = [
  {
    key: 'order_ready',
    name: 'آماده دریافت',
    kind: 'service' as const,
    body: '{greeting}، سفارش شماره {order_number} شما آماده دریافت است.\n{shop_name} · ساعت مراجعه: {pickup_hours}\nتماس: {shop_phone}',
  },
  {
    key: 'follow_up',
    name: 'پیگیری خدمات',
    kind: 'service' as const,
    body: '{greeting}، از مراجعه شما به {shop_name} سپاسگزاریم. برای پیگیری خدمات با {shop_phone} تماس بگیرید.',
  },
  {
    key: 'discount',
    name: 'تخفیف ویژه',
    kind: 'promotion' as const,
    body: '{greeting}، پیشنهاد ویژه {shop_name} تا {expiry_date} با کد {discount_code}. برای جزئیات با {shop_phone} تماس بگیرید.',
  },
  {
    key: 'birthday',
    name: 'تبریک تولد',
    kind: 'promotion' as const,
    body: '{greeting}، تولدتان مبارک! با آرزوی روزهای خوش از طرف {shop_name}.',
  },
  {
    key: 'return',
    name: 'دعوت به بازگشت',
    kind: 'promotion' as const,
    body: '{greeting}، خوشحال می‌شویم دوباره در {shop_name} ببینیمتان. پیشنهاد شما تا {expiry_date} با کد {discount_code}.',
  },
  {
    key: 'stock',
    name: 'موجودی جدید',
    kind: 'promotion' as const,
    body: '{greeting}، محصولات جدید {shop_name} رسیدند. اطلاعات بیشتر: {shop_phone}',
  },
];
