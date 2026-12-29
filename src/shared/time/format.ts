const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const MINUTES_PER_DAY = MINUTES_PER_HOUR * HOURS_PER_DAY;

const kstDateTimeFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatKstDateTime(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('유효하지 않은 시각 값입니다.');
  }

  const partMap = new Map<Intl.DateTimeFormatPartTypes, string>();
  for (const part of kstDateTimeFormatter.formatToParts(date)) {
    partMap.set(part.type, part.value);
  }

  const year = partMap.get('year') ?? '';
  const month = partMap.get('month') ?? '';
  const day = partMap.get('day') ?? '';
  const rawHour = partMap.get('hour') ?? '';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = partMap.get('minute') ?? '';

  return `${year}-${month}-${day} ${hour}:${minute}`;
}

export function formatElapsed(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < SECONDS_PER_MINUTE) {
    return '1분 미만';
  }

  const totalMinutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const days = Math.floor(totalMinutes / MINUTES_PER_DAY);
  const remainingMinutesAfterDays = totalMinutes % MINUTES_PER_DAY;
  const hours = Math.floor(remainingMinutesAfterDays / MINUTES_PER_HOUR);
  const minutes = remainingMinutesAfterDays % MINUTES_PER_HOUR;

  const parts: string[] = [];
  if (days > 0) {
    parts.push(`${days}일`);
  }
  if (hours > 0) {
    parts.push(`${hours}시간`);
  }
  if (minutes > 0) {
    parts.push(`${minutes}분`);
  }

  return parts.join(' ');
}
