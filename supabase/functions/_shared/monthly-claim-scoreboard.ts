import type { SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";
import { sendGroupMeReply } from "./groupme.ts";
import { scoreboardSkill } from "./monthly-claim-scoreboard-skill.ts";

type ClaimTotal = {
  first_name: string;
  last_initial: string;
  claims: number;
  claimant_count: number;
};

const pacificDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const monthLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

export function closedPacificMonth(now: Date): string | null {
  const date = Object.fromEntries(
    pacificDay.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  if (date.day !== "1") return null;
  return new Date(Date.UTC(Number(date.year), Number(date.month) - 2, 1))
    .toISOString().slice(0, 10);
}

export function planetRanks(skill: string): string[] {
  const order = skill.match(/^- Planet ranks: ([A-Za-z, ]+)$/m)?.[1].split(
    ", ",
  );
  if (order?.length !== 8 || new Set(order).size !== 8) {
    throw new Error("Invalid scoreboard Skill planet order");
  }
  return order;
}

export function formatScoreboard(
  month: string,
  totals: ClaimTotal[],
  planets: string[],
): string {
  const period = monthLabel.format(new Date(`${month}T00:00:00Z`));
  const header = `🪐 ShiftSpace Monthly Scoreboard · ${period}`;
  if (totals.length === 0) {
    return `${header}\n\nNo shifts were claimed this month.`;
  }

  let rank = 0;
  let previousCount = 0;
  const lines = totals.map((total, index) => {
    if (total.claims !== previousCount) rank = index + 1;
    previousCount = total.claims;
    const firstName = total.first_name.trim().replace(/[^\S ]+/g, " ")
      .replace(/[\p{Cc}\p{Cf}]/gu, "");
    const initial = total.last_initial.trim().replace(/[\p{Cc}\p{Cf}]/gu, "");
    const name = Array.from(firstName).slice(0, 35).join("");
    const unit = total.claims === 1 ? "shift" : "shifts";
    return `${rank}. ${
      planets[rank - 1]
    } · ${name} ${initial}. — ${total.claims} ${unit}`;
  });
  const omitted = totals[0].claimant_count - totals.length;
  if (omitted > 0) {
    lines.push(`+${omitted} more ${omitted === 1 ? "claimer" : "claimers"}`);
  }
  return `${header}\n\n${lines.join("\n")}`;
}

export async function readClaimScoreboard(
  db: SupabaseClient,
  month: string,
): Promise<string> {
  const planets = planetRanks(scoreboardSkill);
  const { data: totals, error: tallyError } = await db.rpc(
    "monthly_shift_claim_totals",
    { p_month: month, p_limit: planets.length },
  ).abortSignal(AbortSignal.timeout(3_000));
  if (tallyError) throw tallyError;

  return formatScoreboard(month, totals as ClaimTotal[], planets);
}

export async function deliverMonthlyClaimScoreboard(
  db: SupabaseClient,
  bot: string | undefined,
  group: string | undefined,
  now = new Date(),
  post = sendGroupMeReply,
) {
  const month = closedPacificMonth(now);
  if (!month || !bot || !group) return;

  const posts = db.from("monthly_claim_scoreboard_posts");
  const { data: existing, error: lookupError } = await posts
    .select("month_start").eq("month_start", month)
    .abortSignal(AbortSignal.timeout(3_000)).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) return;

  const message = await readClaimScoreboard(db, month);
  if (message.length > 1000) {
    throw new Error("Scoreboard exceeds the GroupMe limit");
  }

  const { data: reservation, error: reserveError } = await posts.upsert({
    month_start: month,
    message,
    reply_status: "uncertain",
    failure_reason: "groupme_delivery_unconfirmed",
  }, { onConflict: "month_start", ignoreDuplicates: true })
    .select("month_start").abortSignal(AbortSignal.timeout(3_000))
    .maybeSingle();
  if (reserveError) throw reserveError;
  if (!reservation) return;

  const delivery = await post(bot, message);
  const { error: saveError } = await posts.update(delivery)
    .eq("month_start", month).eq("reply_status", "uncertain")
    .abortSignal(AbortSignal.timeout(3_000));
  if (saveError) throw saveError;
}
