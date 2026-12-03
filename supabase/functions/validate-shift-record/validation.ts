const fieldLabels = {
  first_name: "first name",
  last_initial: "last initial",
  shift_date: "shift date (MM/DD/YYYY)",
  start_time: "shift start time (include am or pm)",
  end_time: "shift end time (include am or pm)",
  time_order: "end time (it must be later than the start time)",
  coverage_reason: "reason category",
};

type Field = keyof typeof fieldLabels;

const reasonCategories = ["school", "personal", "family", "other"];
const shiftDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  calendar: "iso8601",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function validShiftDate(value: string, today: string): boolean {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) || value < today) {
    return false;
  }
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function timeInMinutes(value: string): number | null {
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

function canonicalTime(minutes: number): string {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" +
    String(minutes % 60).padStart(2, "0");
}

export function validateShiftRecord(input: Record<string, unknown>, now: Date) {
  const first_name = readText(input.first_name);
  const last_initial = readText(input.last_initial);
  const shift_date = readText(input.shift_date);
  const coverage_reason = readText(input.coverage_reason);
  const start = timeInMinutes(readText(input.start_time));
  const end = timeInMinutes(readText(input.end_time));
  const dateParts = Object.fromEntries(
    shiftDateFormat.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;

  const failedFields: Field[] = [];
  if (!first_name) failedFields.push("first_name");
  if (!/^\p{L}$/u.test(last_initial)) failedFields.push("last_initial");
  if (!validShiftDate(shift_date, today)) failedFields.push("shift_date");
  if (start === null) failedFields.push("start_time");
  if (end === null) failedFields.push("end_time");
  if (start !== null && end !== null && end <= start) {
    failedFields.push("time_order");
  }
  if (!reasonCategories.includes(coverage_reason)) {
    failedFields.push("coverage_reason");
  }

  if (failedFields.length > 0 || start === null || end === null) {
    return { isValid: false as const, failedFields, verifiedRecord: null };
  }
  return {
    isValid: true as const,
    failedFields,
    verifiedRecord: {
      isValid: true,
      verified_at: now.toISOString(),
      first_name,
      last_initial,
      shift_date,
      start_time: canonicalTime(start),
      end_time: canonicalTime(end),
      coverage_reason,
    },
  };
}

export function formatErrorReply(fields: Field[]): string {
  const labels = fields.map((field) => fieldLabels[field]).join(", ");
  return `ShiftSpace couldn't list this request. Please fix: ${labels}.\n` +
    "Use this format: ShiftSpace: [first name] [last initial] needs coverage on " +
    "[MM/DD/YYYY] from [hh:mm am/pm] to [hh:mm am/pm] for [reason category].";
}
