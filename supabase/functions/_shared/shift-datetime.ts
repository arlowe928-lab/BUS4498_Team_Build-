const shiftDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  calendar: "iso8601",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function pacificDate(now: Date): string {
  const parts = Object.fromEntries(
    shiftDateFormat.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function parseShiftDate(value: string): Date | null {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

export function timeInMinutes(value: string): number | null {
  const time = value.toLowerCase();
  if (time === "noon") return 720;
  if (time === "midnight") return 0;

  const meridiem = /^(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*([ap])\.?m\.?$/.exec(
    time,
  );
  if (meridiem) {
    const [, hour, minute = "00", period] = meridiem;
    return (Number(hour) % 12 + (period === "p" ? 12 : 0)) * 60 +
      Number(minute);
  }

  const clock24 = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!clock24) return null;
  return Number(clock24[1]) * 60 + Number(clock24[2]);
}
