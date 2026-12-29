const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const KST_TIME_ZONE = 'Asia/Seoul';

const KST_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: KST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function padNumber(value: number, length: number): string {
  return String(value).padStart(length, '0');
}

export function isValidDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function toDateOnlyString(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('유효하지 않은 Date 객체입니다.');
  }

  const year = padNumber(date.getUTCFullYear(), 4);
  const month = padNumber(date.getUTCMonth() + 1, 2);
  const day = padNumber(date.getUTCDate(), 2);

  return `${year}-${month}-${day}`;
}

export function fromDateOnlyString(value: string): Date {
  if (!isValidDateOnly(value)) {
    throw new RangeError(`유효하지 않은 날짜 형식입니다: ${value}`);
  }

  const parts = DATE_ONLY_PATTERN.exec(value);
  const year = Number(parts?.[1]);
  const month = Number(parts?.[2]);
  const day = Number(parts?.[3]);

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return date;
}

export function getTodayKstDateOnly(now: Date = new Date()): string {
  const parts = KST_DATE_FORMATTER.formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new RangeError('한국시간 기준 오늘 날짜를 계산하지 못했습니다.');
  }

  return `${year}-${month}-${day}`;
}

export function isPastDueDate(dueDate: string, todayKst: string): boolean {
  return isValidDateOnly(dueDate) && dueDate < todayKst;
}

export function isDueDateAllowedForCreate(dueDate: string, todayKst: string): boolean {
  return isValidDateOnly(dueDate) && dueDate >= todayKst;
}

export function isDueDateAllowedForUpdate(nextDueDate: string, existingDueDate: string, todayKst: string): boolean {
  return isValidDateOnly(nextDueDate) && (nextDueDate === existingDueDate || nextDueDate >= todayKst);
}
