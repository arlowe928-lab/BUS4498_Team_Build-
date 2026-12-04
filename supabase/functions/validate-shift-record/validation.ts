import { parseShiftDate, timeInMinutes } from "../_shared/shift-datetime.ts";

const fieldLabels = {
  first_name: "your first name",
  last_initial: "your last initial",
  shift_date: "shift date (like 12/4 or Friday, and not in the past)",
  start_time: "shift start time (add am or pm if it could be either)",
  end_time: "shift end time (add am or pm if it could be either)",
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
  if (shift_date < today || !parseShiftDate(shift_date)) {
    failedFields.push("shift_date");
  }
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
    "Example: shift space, can someone cover me Friday 12/4 from 10 to 12pm for school?";
}
