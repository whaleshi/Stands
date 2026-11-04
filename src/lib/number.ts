import BigNumber from 'bignumber.js';
BigNumber.config({ DECIMAL_PLACES: 80, ROUNDING_MODE: BigNumber.ROUND_DOWN });

// Financial calculations use decimal arithmetic. Convert only at display/chart
// boundaries; contract raw amounts enter as strings and leave as bigint.
export { BigNumber };
export const bn = (value: BigNumber.Value | bigint | null | undefined) => new BigNumber(value == null || value === '' ? 0 : typeof value === 'bigint' ? value.toString() : value);
export type FormatCompactNumberOptions = { decimals?: number; maximumFractionDigits?: number };
const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const trimFraction = (value: string) => value.replace(/0+$/, '');
export const formatBigNumberDown = (value: BigNumber.Value | null | undefined, maximumFractionDigits = 2, { trimTrailingZeros = true }: { trimTrailingZeros?: boolean } = {}) => {
  const numberValue = bn(value);
  if (!numberValue.isFinite() || numberValue.isZero()) return trimTrailingZeros || maximumFractionDigits === 0 ? '0' : `0.${'0'.repeat(maximumFractionDigits)}`;
  const fixedValue = numberValue.decimalPlaces(maximumFractionDigits, BigNumber.ROUND_DOWN);
  const formattedValue = fixedValue.toFormat(maximumFractionDigits, BigNumber.ROUND_DOWN, { groupSeparator: '' });
  if (!trimTrailingZeros || maximumFractionDigits === 0) return formattedValue;
  const [whole, fraction = ''] = formattedValue.split('.');
  const formattedWhole = new BigNumber(whole).toFormat(0);
  const compactFraction = trimFraction(fraction);
  return compactFraction ? `${formattedWhole}.${compactFraction}` : formattedWhole;
};
const toSubscriptDigits = (value: number) => String(value).split('').map(digit => SUBSCRIPT_DIGITS[Number(digit)] ?? digit).join('');
const formatKmb = (value: BigNumber, maximumFractionDigits = 2) => {
  const abs = value.abs();
  if (abs.gte(1_000_000_000)) return `${formatBigNumberDown(abs.dividedBy(1_000_000_000), maximumFractionDigits)}B`;
  if (abs.gte(1_000_000)) return `${formatBigNumberDown(abs.dividedBy(1_000_000), maximumFractionDigits)}M`;
  if (abs.gte(1_000)) return `${formatBigNumberDown(abs.dividedBy(1_000), maximumFractionDigits)}K`;
  return abs.toFormat(0, BigNumber.ROUND_DOWN, { groupSeparator: '' });
};
const formatDecimalLike = (value: BigNumber.Value | null | undefined, maximumFractionDigits?: number): string => {
  const numberValue = bn(value);
  if (!numberValue.isFinite() || numberValue.isZero()) return '0';
  const sign = numberValue.isNegative() ? '-' : '';
  const absoluteValue = numberValue.abs();
  if (absoluteValue.gte(1000)) return `${sign}${formatKmb(absoluteValue, maximumFractionDigits)}`;
  if (maximumFractionDigits !== undefined) return formatBigNumberDown(numberValue, maximumFractionDigits);
  if (absoluteValue.gte(1)) return `${sign}${formatBigNumberDown(absoluteValue, 4)}`;
  const fixedValue = absoluteValue.decimalPlaces(80, BigNumber.ROUND_DOWN).toFormat(80, BigNumber.ROUND_DOWN, { groupSeparator: '' });
  const fraction = trimFraction(fixedValue.split('.')[1] ?? '');
  const leadingZeroCount = fraction.match(/^0*/)?.[0].length ?? 0;
  if (leadingZeroCount < 3) {
    const compactFraction = trimFraction(fraction.slice(0, 4));
    return compactFraction ? `${sign}0.${compactFraction}` : '0';
  }
  return `${sign}0.0${toSubscriptDigits(leadingZeroCount)}${trimFraction(fraction.slice(leadingZeroCount, leadingZeroCount + 4))}`;
};
export const formatCompactNumber = (value: BigNumber.Value | null | undefined, options?: FormatCompactNumberOptions) => {
  if (options?.decimals === undefined) return formatDecimalLike(value, options?.maximumFractionDigits);
  const rawNumber = bn(value);
  if (!rawNumber.isFinite() || rawNumber.isZero()) return '0';
  const sign = rawNumber.isNegative() ? '-' : '';
  const humanValue = rawNumber.abs().integerValue(BigNumber.ROUND_DOWN).dividedBy(new BigNumber(10).pow(options.decimals));
  return `${sign}${formatDecimalLike(humanValue, options.maximumFractionDigits)}`;
};
export const multiply = (a: BigNumber.Value, b: BigNumber.Value) => bn(a).times(b);
export const sum = (values: BigNumber.Value[]) => values.reduce<BigNumber>((total, value) => total.plus(value), bn(0));
