const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const TEENS = [
  'ده',
  'یازده',
  'دوازده',
  'سیزده',
  'چهارده',
  'پانزده',
  'شانزده',
  'هفده',
  'هجده',
  'نوزده',
];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
/** Scale names from the smallest group upward (هزار, میلیون, میلیارد, تریلیون). */
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function underThousand(n: number): string {
  const parts: string[] = [];
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (hundred) parts.push(HUNDREDS[hundred]);
  if (rest >= 10 && rest < 20) parts.push(TEENS[rest - 10]);
  else {
    const ten = Math.floor(rest / 10);
    const one = rest % 10;
    if (ten) parts.push(TENS[ten]);
    if (one) parts.push(ONES[one]);
  }
  return parts.join(' و ');
}

/**
 * Spells out a non-negative whole number in Persian, e.g. 1250000 → «یک میلیون و دویست و پنجاه هزار».
 * Amounts are whole Toman, so fractions are not supported. Throws beyond 999 trillion.
 */
export function numberToPersianWords(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('numberToPersianWords expects a non-negative safe integer');
  }
  if (value === 0) return 'صفر';
  if (value >= 1_000_000_000_000_000) throw new RangeError('Amount is too large to spell out');

  const groups: number[] = [];
  let rest = value;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const group = groups[i];
    if (!group) continue;
    const text = underThousand(group);
    words.push(SCALES[i] ? `${text} ${SCALES[i]}` : text);
  }
  return words.join(' و ');
}
