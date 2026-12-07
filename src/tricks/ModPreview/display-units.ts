import { stabilizeNumber } from "../../utils/number";

const INCH_FRACTION_DENOMINATOR = 32;

export function formatRoundedMillimeters(value: number, locale: string) {
  return formatRoundedInteger(value, locale);
}

export function formatRoundedCentimeters(value: number, locale: string) {
  return (Math.round(stabilizeNumber(value * 10)) / 10).toLocaleString(locale, { maximumFractionDigits: 1 });
}

export function formatRoundedInteger(value: number, locale: string) {
  return Math.round(stabilizeNumber(value)).toLocaleString(locale);
}

export function formatInchFraction(value: number, locale: string) {
  const ticks = roundedInchTicks(value);
  const sign = ticks < 0 ? "−" : "";
  const absolute = Math.abs(ticks);
  const whole = Math.floor(absolute / INCH_FRACTION_DENOMINATOR);
  const remainder = absolute % INCH_FRACTION_DENOMINATOR;
  if (!remainder) return `${sign}${whole.toLocaleString(locale)}`;
  const divisor = greatestCommonDivisor(remainder, INCH_FRACTION_DENOMINATOR);
  const fraction = `${remainder / divisor}/${INCH_FRACTION_DENOMINATOR / divisor}`;
  return `${sign}${whole ? `${whole.toLocaleString(locale)} ` : ""}${fraction}`;
}

export function formatInchDecimal(value: number, locale: string) {
  return (roundedInchTicks(value) / INCH_FRACTION_DENOMINATOR).toLocaleString(locale, { maximumFractionDigits: 4 });
}

function greatestCommonDivisor(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

function roundedInchTicks(value: number) {
  return Math.round(stabilizeNumber(value * INCH_FRACTION_DENOMINATOR));
}
