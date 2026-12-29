const MS_PER_SECOND = 1000;

function toEpochMs(value: Date | string | null): number | null {
  if (value === null) {
    return null;
  }

  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

export function computeElapsedSeconds(
  startedAt: Date | string | null,
  completedAt: Date | string | null,
): number | null {
  const startedMs = toEpochMs(startedAt);
  const completedMs = toEpochMs(completedAt);

  if (startedMs === null || completedMs === null) {
    return null;
  }

  return Math.floor((completedMs - startedMs) / MS_PER_SECOND);
}
