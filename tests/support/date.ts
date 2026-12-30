import { fromDateOnlyString, getTodayKstDateOnly, toDateOnlyString } from '../../src/shared/time/date-only';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function kstDateFromToday(offsetDays: number, now: Date = new Date()): string {
  const todayKst = getTodayKstDateOnly(now);
  const baseUtcDate = fromDateOnlyString(todayKst);
  const shifted = new Date(baseUtcDate.getTime() + offsetDays * MS_PER_DAY);

  return toDateOnlyString(shifted);
}

export { toDateOnlyString };
