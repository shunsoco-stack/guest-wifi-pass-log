export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const JST_OFFSET = 9 * HOUR;
type Instant = string | number | Date;

function jstParts(value: Instant) {
  const epoch =
    value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : value;
  return new Date(epoch + JST_OFFSET).toISOString();
}

export function jstDate(value: Instant) {
  return jstParts(value).slice(0, 10);
}

export function jstTime(value: Instant) {
  return jstParts(value).slice(11, 16);
}

export function jstDateTime(value: Instant) {
  return `${jstDate(value)} ${jstTime(value)}`;
}

export function jstInputValue(value: Instant) {
  return jstParts(value).slice(0, 16);
}

export function parseJstInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const epoch = Date.parse(`${value}:00+09:00`);
  return Number.isFinite(epoch) && jstInputValue(epoch) === value
    ? new Date(epoch).toISOString()
    : null;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
    return false;
  const epoch = Date.parse(value);
  return Number.isFinite(epoch) && new Date(epoch).toISOString() === value;
}

export function jstDayStart(value: Instant) {
  return Date.parse(`${jstDate(value)}T00:00:00+09:00`);
}
