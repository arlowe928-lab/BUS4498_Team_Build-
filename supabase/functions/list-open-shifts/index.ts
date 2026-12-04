import {
  createClient,
  type PostgrestError,
} from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey } from "../_shared/server-key.ts";

const PACIFIC = "America/Los_Angeles";
const READ_BUDGET_MS = 9_000;
const PAGE_SIZE = 200;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, x-shiftspace-session",
  "Cache-Control": "no-store",
};

type StoredClaim = {
  employee_id: string;
  first_name: string;
  last_initial: string;
  start_time: string;
  end_time: string;
};

type Segment = {
  shift_id: string;
  first_name: string;
  last_initial: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  coverage_reason: string;
  status: string;
  created_at: string;
  claims?: StoredClaim[];
};

type CalendarShift = {
  id: string;
  date: string;
  start: string;
  end: string;
  requester: string;
  reason: string;
  claimedBy?: string[];
  canCancel?: boolean;
  canRemove?: boolean;
};

type Issue = {
  issue_key: string;
  kind: "invalid_shift" | "load_failed" | "claim_issue";
  shift_id: string | null;
  last_seen_at: string;
};

function claimNames(claims: StoredClaim[]): string[] {
  const names = new Map<string, string>();
  for (const claim of claims) {
    const firstName = claim.first_name.trim();
    const initial = claim.last_initial.trim();
    if (
      !names.has(claim.employee_id) && firstName && /^\p{L}$/u.test(initial)
    ) {
      names.set(claim.employee_id, `${firstName} ${initial}.`);
    }
  }
  return Array.from(names.values());
}

function remainingOpenHours(
  shift: CalendarShift,
  coverage: CalendarShift[] | undefined,
): CalendarShift[] {
  if (!coverage) return [shift];
  const open: CalendarShift[] = [];
  let start = shift.start;
  for (const span of coverage) {
    if (span.end <= start) continue;
    if (span.start >= shift.end) break;
    if (span.start > start) open.push({ ...shift, start, end: span.start });
    start = span.end;
  }
  if (start < shift.end) open.push({ ...shift, start });
  return open;
}

function json(status: number, payload: object): Response {
  return Response.json(payload, { status, headers: CORS });
}

function monthBounds(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return {
    from: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    until: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  };
}

function defer(work: PromiseLike<void>) {
  const pending = Promise.resolve(work).catch(() => {
    console.error("Shift dashboard issue log could not be saved");
  });
  const runtime = (globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil(promise: Promise<void>): void };
  }).EdgeRuntime;
  runtime?.waitUntil(pending);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: CORS });
  }
  if (request.method !== "GET") {
    return json(405, { error: "method_not_allowed" });
  }

  const token = request.headers.get("x-shiftspace-session");
  if (!token) return json(401, { error: "sign_in_required" });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serverKey = getServerKey();
  if (!projectUrl || !serverKey) {
    console.error("Shift dashboard server configuration is missing");
    return json(503, { error: "dashboard_unavailable" });
  }

  const deadline = performance.now() + READ_BUDGET_MS;
  const authDeadline = AbortSignal.timeout(READ_BUDGET_MS);
  const auth = createClient(projectUrl, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: authDeadline }),
    },
  }).auth;
  const { data: { user }, error: authError } = await auth.getUser(token);
  if (authError) {
    if (authDeadline.aborted || (authError.status ?? 500) >= 500) {
      return json(503, { error: "dashboard_unavailable" });
    }
    return json(401, { error: "sign_in_required" });
  }

  const role = user?.app_metadata.shiftspace_role;
  if (role !== "employee" && role !== "supervisor" && role !== "manager") {
    return json(403, { error: "access_required" });
  }

  const db = createClient(projectUrl, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = new Date();
  const { from, until } = monthBounds(now);
  const reviewer = role === "manager" || role === "supervisor";
  const includeClaimed =
    new URL(request.url).searchParams.get("include_claimed") === "1";
  const clockFormat = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?$/;
  const allowedReasons = ["school", "personal", "family", "other"];

  function appendSegments(
    rows: Segment[],
    status: "open" | "claimed",
    shifts: CalendarShift[],
    flags: Issue[],
  ) {
    for (const row of rows) {
      if (
        !row.shift_id || !row.first_name?.trim() ||
        Array.from(row.last_initial?.trim() ?? "").length !== 1 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.shift_date) ||
        row.shift_date < from || row.shift_date >= until ||
        !clockFormat.test(row.start_time) ||
        !clockFormat.test(row.end_time) ||
        row.end_time <= row.start_time ||
        !allowedReasons.includes(row.coverage_reason) ||
        row.status !== status || !Number.isFinite(Date.parse(row.created_at))
      ) {
        flags.push({
          issue_key: `invalid:${row.shift_id}`,
          kind: "invalid_shift",
          shift_id: row.shift_id ?? null,
          last_seen_at: now.toISOString(),
        });
        continue;
      }
      shifts.push({
        id: row.shift_id,
        date: row.shift_date,
        start: row.start_time,
        end: row.end_time,
        requester: `${row.first_name.trim()} ${row.last_initial.trim()}.`,
        reason: row.coverage_reason,
        ...(status === "claimed"
          ? { claimedBy: claimNames(row.claims ?? []) }
          : {}),
      });
    }
  }

  async function readDashboard(signal: AbortSignal) {
    let shifts: CalendarShift[] = [];
    const claimedShifts: CalendarShift[] = [];
    const flags: Issue[] = [];
    let after: string | null = null;
    while (true) {
      const { data, error }: {
        data: { segments: Segment[]; next: string | null } | null;
        error: PostgrestError | null;
      } = await db.rpc("open_shift_segments", {
        p_from: from,
        p_until: until,
        p_after: after,
        p_limit: PAGE_SIZE,
      }).abortSignal(signal);
      if (error) return { error };
      if (!data) break;
      appendSegments(data.segments, "open", shifts, flags);
      if (!data.next) break;
      after = data.next;
    }

    if (includeClaimed) {
      let after: string | undefined;
      while (true) {
        let query = db.from("shift_requests").select(
          "shift_id, first_name, last_initial, shift_date, start_time, end_time, coverage_reason, status, created_at, claims:shift_claim_attempts!shift_claim_attempts_shift_id_fkey(employee_id, first_name, last_initial, start_time, end_time)",
        ).in("status", ["open", "claimed"]).eq("claims.result", "claimed").gte(
          "shift_date",
          from,
        ).lt(
          "shift_date",
          until,
        )
          .order("shift_id").order("start_time", { referencedTable: "claims" })
          .limit(PAGE_SIZE);
        if (after) query = query.gt("shift_id", after);
        const { data, error } = await query.abortSignal(signal);
        if (error) return { error, flags };
        const coverage = data.flatMap<Segment>((row) =>
          row.status === "claimed" ? [row] : row.claims.map((claim) => ({
            ...row,
            status: "claimed",
            start_time: claim.start_time,
            end_time: claim.end_time,
            claims: [claim],
          }))
        );
        appendSegments(coverage, "claimed", claimedShifts, flags);
        if (data.length < PAGE_SIZE) break;
        after = data[data.length - 1].shift_id;
      }
      // The coverage read is newer than the open-hours read. Trim any hours
      // claimed while the two queries were running.
      const coverageByShift = new Map<string, CalendarShift[]>();
      for (const span of claimedShifts) {
        const spans = coverageByShift.get(span.id) ?? [];
        spans.push(span);
        coverageByShift.set(span.id, spans);
      }
      shifts = shifts.flatMap((shift) =>
        remainingOpenHours(shift, coverageByShift.get(shift.id))
      );
    }

    // Which open shifts this person may cancel (their own, unclaimed) or,
    // as a manager, remove (any unclaimed). The database rechecks on submit.
    const options = await db.rpc("shift_cancel_options", {
      p_actor: user!.id,
      p_from: from,
      p_until: until,
    }).abortSignal(signal);
    if (options.error) {
      console.error("Shift cancel options could not load");
    } else {
      const byId = new Map(
        (options.data as { shift_id: string; mine: boolean; has_claims: boolean }[])
          .map((option) => [option.shift_id, option]),
      );
      for (const shift of shifts) {
        const option = byId.get(shift.id);
        if (!option || option.has_claims) continue;
        if (option.mine) shift.canCancel = true;
        if (role === "manager") shift.canRemove = true;
      }
    }

    const byTime = (a: CalendarShift, b: CalendarShift) =>
      a.date.localeCompare(b.date) || a.start.localeCompare(b.start);
    shifts.sort(byTime);
    claimedShifts.sort(byTime);
    if (!reviewer) return { shifts, claimedShifts, flags, issues: [] };
    const [issues, holds, notifications, reminder, emailIssues] = await Promise
      .all([
        db.from("shift_dashboard_issues").select(
          "issue_key, kind, shift_id, last_seen_at",
        )
          .order("last_seen_at", { ascending: false }).limit(20).abortSignal(
            signal,
          ),
        db.from("shift_claim_attempts")
          .select(
            "id, first_name, last_initial, shift_id, start_time, end_time, result",
          )
          .neq("result", "claimed").is("reviewed_at", null)
          .order("created_at").limit(30).abortSignal(signal),
        db.from("shift_notifications").select(
          "shift_id, claim_id, reply_status, created_at",
        )
          .in("reply_status", ["failed", "uncertain"])
          .order("created_at", { ascending: false }).limit(20).abortSignal(
            signal,
          ),
        db.from("shift_reminder_settings").select("hours_before")
          .eq("singleton", true).abortSignal(signal).single(),
        db.rpc("shift_email_issues").abortSignal(signal),
      ]);
    const error = issues.error ?? holds.error ?? notifications.error ??
      reminder.error ?? emailIssues.error;
    return error ? { error, flags } : {
      shifts,
      claimedShifts,
      flags,
      issues: issues.data ?? [],
      review: {
        holds: holds.data ?? [],
        notifications: notifications.data ?? [],
        emailIssues: emailIssues.data ?? [],
        hours: reminder.data?.hours_before,
        canApprove: role === "manager",
      },
    };
  }

  function recordIssues(issues: Issue[]) {
    if (issues.length === 0) return;
    console.error(
      "Shift dashboard flagged issues",
      issues.map((issue) => issue.kind),
    );
    defer(
      db.from("shift_dashboard_issues").upsert(issues)
        .abortSignal(AbortSignal.timeout(3_000)).then(({ error }) => {
          if (error) throw error;
        }),
    );
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - performance.now();
    if (remaining < 1) break;
    const signal = AbortSignal.timeout(Math.floor(remaining / (3 - attempt)));
    const result = await readDashboard(signal);
    if (!result.error && result.flags && result.issues) {
      recordIssues(result.flags);
      const current = new Map(
        result.flags.map((flag) => [flag.issue_key, flag]),
      );
      for (const issue of result.issues) {
        if (!current.has(issue.issue_key)) current.set(issue.issue_key, issue);
      }
      return json(200, {
        month: from,
        shifts: result.shifts,
        ...(includeClaimed ? { claimedShifts: result.claimedShifts } : {}),
        ...(reviewer
          ? {
            issues: Array.from(current.values()).slice(0, 20),
            review: result.review,
          }
          : {}),
      });
    }
    const { code, message } = result.error ?? {};
    const timedOut = signal.aborted || code === "PGRST003" ||
      (code === "57014" && /timeout/i.test(message ?? ""));
    if (!timedOut || attempt === 2) {
      recordIssues(result.flags ?? []);
      break;
    }
  }

  recordIssues([{
    issue_key: "dashboard-load",
    kind: "load_failed",
    shift_id: null,
    last_seen_at: now.toISOString(),
  }]);
  return json(503, { error: "dashboard_unavailable" });
});
