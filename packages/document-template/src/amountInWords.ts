import { Decimal } from 'decimal.js';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

const SCALES = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

function threeDigitsToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }

  if (remainder > 0) {
    if (remainder < 20) {
      parts.push(ONES[remainder]);
    } else {
      const ten = Math.floor(remainder / 10);
      const unit = remainder % 10;
      parts.push(unit > 0 ? `${TENS[ten]}-${ONES[unit]}` : TENS[ten]);
    }
  }

  return parts.join(' ');
}

function integerToWords(num: bigint): string {
  if (num === 0n) {
    return 'Zero';
  }

  const groups: number[] = [];
  let remaining = num;
  while (remaining > 0n) {
    groups.push(Number(remaining % 1000n));
    remaining /= 1000n;
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const groupVal = groups[i];
    if (groupVal === 0) continue;
    const chunk = threeDigitsToWords(groupVal);
    const scale = SCALES[i];
    words.push(scale ? `${chunk} ${scale}` : chunk);
  }

  return words.join(' ');
}

/**
 * Converts a numeric or decimal string AED amount into English Dirhams & Fils words.
 * Example: 731430 -> "Seven Hundred Thirty-One Thousand Four Hundred Thirty Dirhams Only"
 */
export function amountToAedWords(value: Decimal.Value): string {
  const dec = new Decimal(value);
  if (!dec.isFinite() || dec.isNegative()) {
    throw new Error('Amount must be a finite non-negative number');
  }

  const rounded = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const fixedStr = rounded.toFixed(2);
  const [dirhamStr, filsStr] = fixedStr.split('.');

  const dirhams = BigInt(dirhamStr);
  const fils = Number(filsStr);

  const dirhamUnit = dirhams === 1n ? 'Dirham' : 'Dirhams';
  const dirhamWords = `${integerToWords(dirhams)} ${dirhamUnit}`;

  if (fils === 0) {
    return `${dirhamWords} Only`;
  }

  const filUnit = fils === 1 ? 'Fil' : 'Fils';
  const filsWords = `${integerToWords(BigInt(fils))} ${filUnit}`;
  return `${dirhamWords} and ${filsWords} Only`;
}

export function formatAed(value: Decimal.Value, showZeroFils = false): string {
  const dec = new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const fixed = dec.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (!showZeroFils && decPart === '00') {
    return `AED ${formattedInt}`;
  }
  return `AED ${formattedInt}.${decPart}`;
}
