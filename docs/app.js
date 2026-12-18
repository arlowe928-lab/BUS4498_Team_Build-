const projectUrl = "https://rjstuphujbiejiwwfcob.supabase.co";
const publishableKey = "sb_publishable_DrLbwWyXkC43o4NWDtA-hw_AmaGYUfn";
const timeZone = "America/Los_Angeles";
const ui = Object.fromEntries(
  [
    "sign-in",
    "sign-in-form",
    "sign-out",
    "email",
    "password",
    "notice",
    "dashboard",
    "skill-demos",
    "demo-actions",
    "demo-feedback",
    "month",
    "calendar",
    "calendar-note",
    "show-claimed",
    "review",
    "issues",
    "claim-review",
    "reminder-form",
    "claim-dialog",
    "claim-form",
    "claim-window",
    "claim-details",
    "claim-times",
    "claim-feedback",
    "claim-notice",
    "claim-cancel",
    "cancel-dialog",
    "edit-dialog",
    "edit-form",
    "edit-title",
    "edit-who",
    "edit-feedback",
    "edit-back",
    "edit-save",
    "cancel-form",
    "cancel-title",
    "cancel-window",
    "cancel-explain",
    "cancel-optional",
    "cancel-feedback",
    "cancel-back",
    "cancel-confirm",
  ]
    .map((id) => [id, document.getElementById(id)]),
);

const monthName = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  timeZone: "UTC",
});
const dayName = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
const shiftTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const pacificMonth = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "2-digit",
  timeZone,
});
const issueTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone,
});
let session;
let request;
let renderedMonth;
let selectedShift;
let claimAttempt;
let reminderHours;
let reviewSnapshot;
let calendarSnapshot;
let calendarData;
let sessionVersion = 0;
let abducting = false;

function element(tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

const pacificClock = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// The current Pacific date ("2026-12-04") and time ("09:41").
function pacificNow() {
  const parts = Object.fromEntries(
    pacificClock.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

// The earliest time a shift can still be claimed from: its start, or the
// next 5-minute mark once it's under way. Undefined once it's over.
function claimableStart(shift, now = pacificNow()) {
  const start = shift.start.slice(0, 5);
  const end = shift.end.slice(0, 5);
  if (shift.date > now.date) return start;
  if (shift.date < now.date) return undefined;
  if (start > now.time) return start;
  const [hour, minute] = now.time.split(":").map(Number);
  const next = Math.floor((hour * 60 + minute) / 5) * 5 + 5;
  const from = String(Math.floor(next / 60)).padStart(2, "0") + ":" +
    String(next % 60).padStart(2, "0");
  return from < end ? from : undefined;
}

function currentMonth() {
  const parts = pacificMonth.formatToParts(new Date());
  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
  return `${year}-${month}-01`;
}

function formatTime(time) {
  const clock = time.length === 5 ? time + ":00" : time;
  return shiftTime.format(new Date("2000-01-01T" + clock + "Z"));
}

// Short range for compact cards: "8–10 AM", "10 AM–12 PM", "6:30–8 AM".
function shortTimeRange(start, end) {
  const parts = (time) => {
    const [hour, minute] = time.split(":").map(Number);
    return {
      clock: `${hour % 12 || 12}${minute ? ":" + String(minute).padStart(2, "0") : ""}`,
      period: hour < 12 ? "AM" : "PM",
    };
  };
  const a = parts(start);
  const b = parts(end);
  return a.period === b.period
    ? `${a.clock}–${b.clock} ${b.period}`
    : `${a.clock} ${a.period}–${b.clock} ${b.period}`;
}

// The open hours left after a partial claim, as card text. Taking hours
// from the middle leaves two pieces: "10–10:30 AM, 11:30 AM–12 PM".
function remainingHours(shift, claimStart, claimEnd) {
  const start = shift.start.slice(0, 5);
  const end = shift.end.slice(0, 5);
  const from = claimStart.slice(0, 5);
  const to = claimEnd.slice(0, 5);
  const pieces = [];
  if (from > start) pieces.push([start, from]);
  if (to < end) pieces.push([to, end]);
  if (!pieces.length) return undefined;
  return {
    full: pieces.map(([a, b]) => `${formatTime(a)}–${formatTime(b)}`)
      .join(", "),
    short: pieces.map(([a, b]) => shortTimeRange(a, b)).join(", "),
  };
}

function renderCalendar(month, shifts, claimedShifts = []) {
  calendarData = { month, shifts, claimedShifts };
  const now = pacificNow();
  const open = shifts.map((shift) => ({
    ...shift,
    claimFrom: claimableStart(shift, now),
  }));
  const visible = ui["show-claimed"].checked
    ? open.concat(claimedShifts.map((shift) => ({ ...shift, claimed: true })))
    : open;
  const snapshot = JSON.stringify([month, visible]);
  if (renderedMonth === month && calendarSnapshot === snapshot) return;
  renderedMonth = month;
  calendarSnapshot = snapshot;
  const start = new Date(`${month}T00:00:00Z`);
  ui.month.textContent = monthName.format(start);
  const last = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const dates = Array.from({ length: last }, (_, index) => {
    const day = index + 1;
    const date = `${month.slice(0, 8)}${String(day).padStart(2, "0")}`;
    const entries = visible.filter((shift) => shift.date === date)
      .sort((a, b) => a.start.localeCompare(b.start));
    const cell = element("li", entries.length ? "day" : "day empty-day");
    if (index === 0) cell.style.gridColumnStart = start.getUTCDay() + 1;
    const heading = element("h2", "day-heading");
    const number = element("span", "day-number", day);
    number.setAttribute("aria-hidden", "true");
    heading.append(
      number,
      element(
        "span",
        "day-label",
        dayName.format(new Date(`${date}T00:00:00Z`)),
      ),
    );
    cell.append(heading);
    // Busy days get compact cards so the calendar stays short.
    if (entries.length > 1) cell.classList.add("busy-day");
    for (const shift of entries) {
      const card = element(
        "article",
        shift.claimed ? "shift claimed-shift" : "shift",
      );
      if (!shift.claimed && shift.id) card.dataset.shiftId = shift.id;
      const status = element("span", shift.claimed ? "claimed" : "open");
      if (shift.claimed) {
        const check = element("span", "", "✓");
        check.setAttribute("aria-hidden", "true");
        status.append(check, "Claimed");
      } else {
        status.textContent = "Open";
      }
      card.append(
        status,
        element(
          "p",
          "shift-time",
          `${formatTime(shift.start)}–${formatTime(shift.end)}`,
        ),
        element("p", "shift-time-short", shortTimeRange(shift.start, shift.end)),
        element("p", "requester", shift.requester),
      );
      if (shift.claimed && shift.claimedBy) {
        const names = shift.claimedBy.join(", ") || "Unavailable";
        card.append(element("p", "claimed-by", `Claimed by · ${names}`));
      }
      if (shift.reason) {
        const reason = shift.reason[0].toUpperCase() + shift.reason.slice(1);
        card.append(element("p", "reason", `Coverage reason · ${reason}`));
        card.title = `Coverage reason: ${reason}`;
      }
      const ended = !shift.claimed && shift.claimFrom === undefined;
      if (ended) {
        card.classList.add("ended-shift");
        status.className = "ended";
        status.textContent = "Ended";
      }
      // No Claim button on your own request: you can't cover yourself.
      if (!shift.claimed && !ended && !shift.canCancel) {
        const claim = element("button", "claim", "Claim");
        claim.type = "button";
        if (shift.claimFrom !== shift.start.slice(0, 5)) {
          claim.title = `Already started. Open from ${formatTime(shift.claimFrom)}`;
        }
        claim.disabled = !shift.id;
        claim.addEventListener("click", () => openClaim(shift));
        card.append(claim);
      }
      // Your own unclaimed shift that hasn't started: Cancel. A manager:
      // Remove any unclaimed shift, including old ones, with a reason.
      const notStarted = shift.claimFrom === shift.start.slice(0, 5);
      const cancelMode = shift.canRemove
        ? "remove"
        : shift.canCancel && notStarted
        ? "cancel"
        : undefined;
      if (!shift.claimed && cancelMode) {
        const actions = element("div", "shift-actions");
        const editButton = element("button", "shift-cancel shift-edit", "Edit");
        editButton.type = "button";
        editButton.addEventListener("click", () => openEdit(shift, cancelMode));
        const remove = element(
          "button",
          "shift-cancel",
          cancelMode === "remove" ? "Remove" : "Cancel",
        );
        remove.type = "button";
        remove.addEventListener("click", () => openCancel(shift, cancelMode));
        actions.append(editButton, remove);
        card.append(actions);
      }
      cell.append(card);
    }
    return cell;
  });
  ui.calendar.replaceChildren(...dates);
}

function renderIssues(issues, review) {
  renderClaimReview(review);
  ui.review.hidden = !issues;
  ui.issues.replaceChildren();
  if (!issues) return;
  if (!issues.length) {
    ui.issues.append(element("li", "", "No dashboard issues recorded."));
    return;
  }
  for (const issue of issues) {
    const description = issue.kind === "invalid_shift"
      ? `Invalid shift omitted${issue.shift_id ? ` · ${issue.shift_id}` : ""}`
      : issue.kind === "claim_issue"
      ? "A claim could not be verified or saved."
      : "The shift calendar could not load.";
    ui.issues.append(
      element(
        "li",
        "",
        `${description} · ${issueTime.format(new Date(issue.last_seen_at))}`,
      ),
    );
  }
}

async function refresh() {
  if (!session || request || abducting) return;
  const month = currentMonth();
  if (renderedMonth !== month) {
    renderCalendar(month, []);
    renderIssues();
    ui["calendar-note"].textContent = "";
    ui.notice.textContent = "Loading open shifts…";
  }
  const active = new AbortController();
  request = active;
  try {
    const includeClaimed = ui["show-claimed"].checked;
    const endpoint = new URL(`${projectUrl}/functions/v1/list-open-shifts`);
    if (includeClaimed) endpoint.searchParams.set("include_claimed", "1");
    const response = await fetch(
      endpoint,
      {
        headers: {
          apikey: publishableKey,
          "x-shiftspace-session": session.access_token,
        },
        signal: AbortSignal.any([active.signal, AbortSignal.timeout(10_000)]),
      },
    );
    if (active.signal.aborted) return;
    if (response.status === 401 || response.status === 403) {
      renderCalendar(currentMonth(), []);
      renderIssues();
      ui["calendar-note"].textContent = "";
      ui.notice.textContent = response.status === 403
        ? "This account does not have ShiftSpace access."
        : "Your session expired. Sign out and sign in again.";
      return;
    }
    if (!response.ok) throw new Error("Calendar request failed");
    const result = await response.json();
    if (active.signal.aborted) return;
    if (result.month !== currentMonth()) return;
    renderCalendar(result.month, result.shifts, result.claimedShifts);
    renderIssues(result.issues, result.review);
    ui.notice.textContent = "";
    const note = ui["calendar-note"];
    if (includeClaimed && !Array.isArray(result.claimedShifts)) {
      note.textContent = "Claimed shifts could not load.";
    } else if (result.shifts.length || result.claimedShifts?.length) {
      note.textContent = "";
    } else {
      note.textContent = includeClaimed
        ? "No open or claimed shifts this month."
        : "No open shifts this month.";
    }
  } catch {
    if (active.signal.aborted) return;
    renderCalendar(currentMonth(), []);
    renderIssues();
    ui["calendar-note"].textContent = "";
    ui.notice.textContent =
      "The shift calendar could not load. It will try again shortly.";
  } finally {
    if (request === active) request = undefined;
  }
}

ui["show-claimed"].addEventListener("change", () => {
  if (calendarData?.month === currentMonth()) {
    const { month, shifts, claimedShifts } = calendarData;
    renderCalendar(month, shifts, claimedShifts);
  }
  ui["calendar-note"].textContent = "";
  restartRefresh();
});

const claimMessages = {
  claimed: "Your coverage is confirmed.",
  roster_missing:
    "Your claim is on hold while the manager checks the employee roster. The hours are still open.",
  schedule_missing:
    "Your claim is on hold while the manager checks your schedule. The hours are still open.",
  inactive: "Your account is not listed as an active employee.",
  name_mismatch:
    "Enter the first name and last initial on your employee roster entry.",
  own_shift: "You can’t claim a shift you requested.",
  schedule_conflict:
    "These hours overlap a shift you are already scheduled to work or have claimed.",
  already_started:
    "That shift time has already started, so it can't be claimed. The calendar is updated.",
  unavailable:
    "Those hours are no longer available. Choose from the updated calendar.",
  invalid_input: "Check the name and hours you entered.",
  access_required: "Your account does not have access to this action.",
  sign_in_required: "Your session expired. Sign out and sign in again.",
  paused: "ShiftSpace is paused. Try again when it reopens.",
  claim_failed:
    "ShiftSpace couldn’t confirm the claim. Try again to check before submitting a different claim.",
  reminder_updated: "Reminder time saved.",
  rejected: "The held claim was declined. The hours remain open.",
};

function claimMessage(status) {
  return claimMessages[status] ?? claimMessages.claim_failed;
}

async function sendClaim(input) {
  if (!session) return "sign_in_required";
  try {
    const response = await fetch(projectUrl + "/functions/v1/claim-shift", {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "content-type": "application/json",
        "x-shiftspace-session": session.access_token,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(10_000),
    });
    const { status } = await response.json();
    return status;
  } catch {
    return "claim_failed";
  }
}

function restartRefresh() {
  request?.abort();
  request = undefined;
  void refresh();
}

const claimForm = ui["claim-form"];
const fields = claimForm.elements;
const claimSubmit = claimForm.querySelector('[type="submit"]');

function setClaimTimes() {
  const partial = fields.coverage.value === "partial";
  ui["claim-times"].hidden = !partial;
  // Disabled fields skip the browser's checks, so a bad time left in the
  // hidden partial fields can't silently block a full claim.
  ui["claim-times"].disabled = !partial;
  fields.start.required = partial;
  fields.end.required = partial;
}

function openClaim(shift) {
  const from = claimableStart(shift);
  if (from === undefined) {
    ui["claim-notice"].textContent = claimMessage("already_started");
    restartRefresh();
    return;
  }
  claimForm.reset();
  selectedShift = { ...shift, claimFrom: from };
  claimAttempt = undefined;
  const label = dayName.format(new Date(shift.date + "T00:00:00Z"));
  const details = [["Requested by", shift.requester]];
  if (shift.reason) {
    details.push([
      "Reason",
      shift.reason[0].toUpperCase() + shift.reason.slice(1),
    ]);
  }
  ui["claim-details"].replaceChildren(
    ...details.flatMap(([term, value]) => [
      element("dt", "", term),
      element("dd", "", value),
    ]),
  );
  const underway = from !== shift.start.slice(0, 5);
  ui["claim-window"].textContent = label + " · " + formatTime(shift.start) +
    "–" + formatTime(shift.end) + " Pacific time" +
    (underway ? ` · Already started, open from ${formatTime(from)}` : "");
  const start = from;
  const end = shift.end.slice(0, 5);
  for (const field of [fields.start, fields.end]) {
    field.min = start;
    field.max = end;
  }
  fields.start.value = start;
  fields.end.value = end;
  setClaimTimes();
  ui["claim-feedback"].textContent = "";
  ui["claim-dialog"].showModal();
}

fields.coverage.addEventListener("change", setClaimTimes);
ui["claim-cancel"].addEventListener("click", () => ui["claim-dialog"].close());

// ---------- Edit a shift ----------
let editTarget;
const editForm = ui["edit-form"];
const editMessages = {
  updated: "Saved. ShiftBot will tell the group if the date or times changed.",
  unchanged: "Nothing changed.",
  not_yours: "Only the person who posted this shift can edit it.",
  has_claims: "Someone already claimed hours on this shift, so it can't be edited here. Ask the manager.",
  already_started: "This shift already started, so it can't be edited.",
  outside_working_hours: "Shifts must be on a weekday, between 6:30 AM and 7:30 PM.",
  in_the_past: "Pick a date and start time that haven't passed yet.",
  time_order: "The end time must be after the start time.",
  duplicate: "You already have an open request starting at that date and time.",
  unavailable: "This shift was already claimed or cancelled. The calendar is updated.",
  invalid_input: "Check the date and times.",
};

function openEdit(shift, mode) {
  editForm.reset();
  editTarget = shift;
  ui["edit-title"].textContent = mode === "remove"
    ? `Edit ${shift.requester}'s request`
    : "Edit your coverage request";
  ui["edit-who"].textContent = `Requested by ${shift.requester}`;
  const fields = editForm.elements;
  fields.date.value = shift.date;
  fields.date.min = pacificNow().date;
  fields.start.value = shift.start.slice(0, 5);
  fields.end.value = shift.end.slice(0, 5);
  fields.reason.value = shift.reason ?? "other";
  ui["edit-feedback"].textContent = "";
  ui["edit-dialog"].showModal();
}

ui["edit-back"].addEventListener("click", () => ui["edit-dialog"].close());
ui["edit-dialog"].addEventListener("cancel", (event) => {
  if (ui["edit-save"].disabled) event.preventDefault();
});
editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!editTarget || ui["edit-save"].disabled) return;
  const fields = editForm.elements;
  const input = {
    action: "edit",
    shift_id: editTarget.id,
    date: fields.date.value,
    start: fields.start.value,
    end: fields.end.value,
    reason: fields.reason.value,
  };
  if (input.end <= input.start) {
    ui["edit-feedback"].textContent = editMessages.time_order;
    return;
  }
  ui["edit-save"].disabled = true;
  ui["edit-back"].disabled = true;
  ui["edit-feedback"].textContent = "Saving…";
  const currentSession = sessionVersion;
  const status = await sendClaim(input);
  ui["edit-save"].disabled = false;
  ui["edit-back"].disabled = false;
  if (currentSession !== sessionVersion) return;
  if (status === "updated" || status === "unavailable") {
    ui["edit-dialog"].close();
    ui["claim-notice"].textContent = editMessages[status];
    const editedId = String(editTarget.id);
    restartRefresh();
    if (status === "updated") {
      // Glow the card at its new spot once the calendar reloads.
      for (let tries = 0; tries < 20; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        const card = [...ui.calendar.querySelectorAll("[data-shift-id]")]
          .find((node) => node.dataset.shiftId === editedId);
        if (card && !request) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
          card.animate([
            { boxShadow: "0 0 0 2px #ffd66baa, 0 0 18px #ffd66b66" },
            { boxShadow: "0 0 0 0 #ffd66b00" },
          ], { duration: 1600, easing: "ease-out" });
          break;
        }
      }
    }
  } else {
    ui["edit-feedback"].textContent = editMessages[status] ??
      claimMessage(status);
  }
});

// ---------- Cancel or remove a shift ----------
let cancelTarget;
const cancelForm = ui["cancel-form"];

function openCancel(shift, mode) {
  cancelForm.reset();
  cancelTarget = { shift, mode };
  const label = dayName.format(new Date(shift.date + "T00:00:00Z"));
  ui["cancel-title"].textContent = mode === "remove"
    ? "Remove this shift?"
    : "Cancel your coverage request?";
  ui["cancel-window"].textContent = `${shift.requester} · ${label} · ` +
    `${formatTime(shift.start)}–${formatTime(shift.end)} Pacific time`;
  ui["cancel-explain"].textContent = mode === "remove"
    ? "It comes off the calendar and ShiftBot tells the group it was removed. The record and your reason are kept."
    : "It comes off the calendar, nobody can claim it, and ShiftBot tells the group you no longer need coverage.";
  ui["cancel-optional"].textContent = mode === "remove" ? "(required)" : "(optional)";
  cancelForm.elements.reason.required = mode === "remove";
  ui["cancel-confirm"].textContent = mode === "remove" ? "Remove shift" : "Cancel shift";
  ui["cancel-feedback"].textContent = "";
  ui["cancel-dialog"].showModal();
}

const cancelMessages = {
  cancelled: "The shift is off the calendar. ShiftBot will let the group know.",
  not_yours: "Only the person who posted this shift can cancel it.",
  has_claims: "Someone already claimed hours on this shift, so it can't be cancelled here. Ask the manager.",
  already_started: "This shift already started, so it can't be cancelled.",
  reason_required: "Add a reason for removing it.",
  unavailable: "This shift was already claimed or cancelled. The calendar is updated.",
};

ui["cancel-back"].addEventListener("click", () => ui["cancel-dialog"].close());
ui["cancel-dialog"].addEventListener("cancel", (event) => {
  if (ui["cancel-confirm"].disabled) event.preventDefault();
});
cancelForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!cancelTarget || ui["cancel-confirm"].disabled) return;
  const reason = cancelForm.elements.reason.value.trim();
  if (cancelTarget.mode === "remove" && !reason) {
    ui["cancel-feedback"].textContent = cancelMessages.reason_required;
    return;
  }
  ui["cancel-confirm"].disabled = true;
  ui["cancel-back"].disabled = true;
  ui["cancel-feedback"].textContent = "Cancelling…";
  const currentSession = sessionVersion;
  const status = await sendClaim({
    action: "cancel",
    shift_id: cancelTarget.shift.id,
    reason,
  });
  ui["cancel-confirm"].disabled = false;
  ui["cancel-back"].disabled = false;
  if (currentSession !== sessionVersion) return;
  if (status === "cancelled" || status === "unavailable") {
    ui["cancel-dialog"].close();
    ui["claim-notice"].textContent = cancelMessages[status];
    const card = [...ui.calendar.querySelectorAll("[data-shift-id]")]
      .find((node) => node.dataset.shiftId === String(cancelTarget.shift.id));
    if (card && status === "cancelled") {
      await card.animate(
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(.92)" },
        ],
        { duration: 300, easing: "ease-in", fill: "forwards" },
      ).finished;
    }
    restartRefresh();
  } else {
    ui["cancel-feedback"].textContent = cancelMessages[status] ??
      claimMessage(status);
  }
});
ui["claim-dialog"].addEventListener("cancel", (event) => {
  if (claimSubmit.disabled) event.preventDefault();
});
claimForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedShift || claimSubmit.disabled) return;
  const full = fields.coverage.value === "full";
  const input = {
    shift_id: selectedShift.id,
    first_name: fields.first.value.trim(),
    last_initial: fields.initial.value.trim(),
    start: full ? selectedShift.claimFrom : fields.start.value,
    end: full ? selectedShift.end : fields.end.value,
  };
  if (
    !input.first_name || Array.from(input.last_initial).length !== 1 ||
    !input.start || !input.end || input.end <= input.start
  ) {
    ui["claim-feedback"].textContent =
      "Enter your name and a start time before the end time.";
    return;
  }
  const signature = JSON.stringify(input);
  if (claimAttempt?.signature !== signature) {
    claimAttempt = { signature, id: crypto.randomUUID() };
  }
  claimSubmit.disabled = true;
  ui["claim-cancel"].disabled = true;
  ui["claim-feedback"].textContent = "Checking your claim…";
  const currentSession = sessionVersion;
  const status = await sendClaim({ ...input, id: claimAttempt.id });
  claimSubmit.disabled = false;
  ui["claim-cancel"].disabled = false;
  if (currentSession !== sessionVersion) return;

  if (
    [
      "claimed",
      "roster_missing",
      "schedule_missing",
      "unavailable",
      "already_started",
    ].includes(status)
  ) {
    ui["claim-dialog"].close();
    ui["claim-notice"].textContent = claimMessage(status);
    const claimed = status === "claimed";
    const coversWholeShift = claimed &&
      input.start.slice(0, 5) === selectedShift.start.slice(0, 5) &&
      input.end.slice(0, 5) === selectedShift.end.slice(0, 5);
    const card = claimed
      ? [...ui.calendar.querySelectorAll("[data-shift-id]")]
        .find((node) => node.dataset.shiftId === String(selectedShift.id))
      : undefined;
    // Whole shift: the UFO beams it up. Part of it: the space dog bites off
    // the hours that were taken.
    const animation = !card
      ? undefined
      : coversWholeShift
      ? window.abductShift?.(card)
      : window.spaceDogBite?.(card, {
        range: shortTimeRange(input.start, input.end),
        name: `${input.first_name} ${input.last_initial.toUpperCase()}.`,
        remaining: remainingHours(selectedShift, input.start, input.end),
      });
    if (animation) {
      request?.abort();
      request = undefined;
      abducting = true;
      try {
        await animation;
      } finally {
        abducting = false;
      }
    }
    restartRefresh();
  } else {
    ui["claim-feedback"].textContent = claimMessage(status);
  }
});

function renderClaimReview(review) {
  const container = ui["claim-review"];
  const reminder = ui["reminder-form"];
  reminder.hidden = !review;
  if (review?.hours !== reminderHours) {
    reminderHours = review?.hours;
    reminder.elements.hours.value = reminderHours ?? "";
  }
  if (!review) reminder.elements.reason.value = "";
  const snapshot = JSON.stringify(review ?? null);
  if (reviewSnapshot === snapshot) return;
  reviewSnapshot = snapshot;
  container.replaceChildren();
  if (!review) return;
  if (review.holds.length) {
    const holds = element("ul", "");
    for (const hold of review.holds) {
      const item = element("li", "");
      const reason = hold.result === "roster_missing"
        ? "Roster entry needed"
        : "Schedule verification needed";
      item.append(
        element(
          "p",
          "",
          hold.first_name + " " + hold.last_initial + ". · " + reason +
            " · " + formatTime(hold.start_time) + "–" +
            formatTime(hold.end_time) + " · Shift " + hold.shift_id,
        ),
      );
      if (review.canApprove) {
        const controls = element("div", "review-actions");
        for (
          const [action, label] of [["review", "Recheck and approve"], [
            "reject",
            "Decline",
          ]]
        ) {
          const button = element("button", "secondary", label);
          button.type = "button";
          button.addEventListener("click", async () => {
            for (const control of controls.children) control.disabled = true;
            const currentSession = sessionVersion;
            const status = await sendClaim({ action, id: hold.id });
            if (currentSession !== sessionVersion) return;
            for (const control of controls.children) control.disabled = false;
            ui["claim-notice"].textContent = claimMessage(status);
            restartRefresh();
          });
          controls.append(button);
        }
        item.append(controls);
      }
      holds.append(item);
    }
    container.append(element("h3", "", "Claims on hold"), holds);
  }
  if (review.notifications.length) {
    const notifications = element("ul", "");
    for (const notice of review.notifications) {
      const label = notice.claim_id ? "Claim confirmation" : "Reminder";
      const status = notice.reply_status === "failed"
        ? "Failed"
        : "Delivery uncertain";
      notifications.append(
        element(
          "li",
          "",
          label + " · " + status + " · Shift " + notice.shift_id,
        ),
      );
    }
    container.append(
      element("h3", "", "GroupMe delivery issues"),
      notifications,
    );
  }
  if (review.emailIssues?.length) {
    const notices = element("ul", "");
    const kinds = {
      requester: "Requester confirmation",
      claimant: "Claimant confirmation",
      reminder: "Requester reminder",
    };
    const statuses = {
      pending: "Awaiting send",
      recipient_unavailable: "No linked account with a verified email",
      failed: "Send failed",
      uncertain: "Delivery uncertain",
    };
    for (const notice of review.emailIssues) {
      notices.append(
        element(
          "li",
          "",
          kinds[notice.kind] + " · " + statuses[notice.status] + " · Shift " +
            notice.shift_id,
        ),
      );
    }
    container.append(element("h3", "", "Email delivery issues"), notices);
  }
}

ui["reminder-form"].addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  button.disabled = true;
  const currentSession = sessionVersion;
  const status = await sendClaim({
    action: "reminder",
    hours: form.elements.hours.valueAsNumber,
    reason: form.elements.reason.value.trim(),
  });
  button.disabled = false;
  if (currentSession !== sessionVersion) return;
  ui["claim-notice"].textContent = claimMessage(status);
  if (status === "reminder_updated") form.elements.reason.value = "";
  restartRefresh();
});

const demoEndpoint = `${projectUrl}/functions/v1/demo-skills`;
const demoMessages = {
  access_required: "This account doesn’t have demo access.",
  sign_in_required: "Sign out and sign in again to run a demo.",
  demo_rate_limited: "Wait a minute between demos of the same Skill.",
  wrong_test_group:
    "ShiftBot’s connection to ShiftSpaceTest could not be verified.",
  demo_unavailable: "The demo is unavailable right now.",
  uncertain:
    "Delivery couldn’t be confirmed. Check the destination before trying again.",
  failed: "The test message couldn’t be sent.",
};

function demoHeaders(activeSession) {
  return {
    apikey: publishableKey,
    "x-shiftspace-session": activeSession.access_token,
  };
}

async function showDemoControls(activeSession) {
  try {
    const response = await fetch(demoEndpoint, {
      headers: demoHeaders(activeSession),
      signal: AbortSignal.timeout(5_000),
    });
    const permissions = response.ok ? await response.json() : {};
    if (session !== activeSession) return;
    ui["demo-actions"].querySelector('[data-skill="reminder"]').hidden =
      permissions.canSendTestReminder !== true;
    ui["skill-demos"].hidden = !response.ok;
  } catch {
    if (session === activeSession) ui["skill-demos"].hidden = true;
  }
}

ui["demo-actions"].addEventListener("click", async (event) => {
  const action = event.target.dataset?.skill;
  const controls = ui["demo-actions"];
  if (!action || !session || ui["skill-demos"].hidden || controls.disabled) {
    return;
  }
  const currentSession = sessionVersion;
  const feedback = ui["demo-feedback"];
  controls.disabled = true;
  feedback.textContent = "Sending…";
  let status = "uncertain";
  try {
    const response = await fetch(demoEndpoint, {
      method: "POST",
      headers: { ...demoHeaders(session), "content-type": "application/json" },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(25_000),
    });
    ({ status } = await response.json());
  } catch {
    // A lost response can occur after the provider accepts the message.
  }
  if (currentSession !== sessionVersion) return;
  controls.disabled = false;
  feedback.textContent = status === "sent"
    ? (action === "scoreboard"
      ? "Scoreboard preview sent to ShiftSpaceTest."
      : "Test reminder sent to the demo Gmail inbox.")
    : (demoMessages[status] ?? demoMessages.demo_unavailable);
});

if (!globalThis.supabase) {
  ui.notice.textContent =
    "ShiftSpace could not load. Reload the page to try again.";
} else {
  const client = globalThis.supabase.createClient(projectUrl, publishableKey);
  client.auth.onAuthStateChange((_event, nextSession) => {
    if (session?.access_token === nextSession?.access_token && renderedMonth) {
      return;
    }
    request?.abort();
    request = undefined;
    if (session?.user?.id !== nextSession?.user?.id) {
      sessionVersion++;
      calendarData = undefined;
      ui["skill-demos"].hidden = true;
      ui["demo-actions"].disabled = false;
      ui["demo-feedback"].textContent = "";
      ui["show-claimed"].checked = false;
      ui["claim-notice"].textContent = "";
      if (ui["claim-dialog"].open) ui["claim-dialog"].close();
    }
    session = nextSession;
    renderedMonth = undefined;
    ui["sign-in"].hidden = Boolean(session);
    ui["sign-out"].hidden = !session;
    ui.dashboard.hidden = !session;
    ui.notice.textContent = "";
    if (session) {
      void showDemoControls(session);
      void refresh();
    } else {
      ui.calendar.replaceChildren();
      renderIssues();
    }
  });

  ui["sign-in-form"].addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    ui.notice.textContent = "";
    try {
      const { error } = await client.auth.signInWithPassword({
        email: ui.email.value.trim(),
        password: ui.password.value,
      });
      if (error) {
        ui.notice.textContent =
          "Could not sign in. Check your email and password and try again.";
      }
    } catch {
      ui.notice.textContent = "Could not reach ShiftSpace. Try again.";
    } finally {
      ui.password.value = "";
      button.disabled = false;
    }
  });

  ui["sign-out"].addEventListener("click", async () => {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) ui.notice.textContent = "Could not sign out. Try again.";
  });

  setInterval(() => {
    if (!document.hidden && session && renderedMonth !== currentMonth()) {
      request?.abort();
      request = undefined;
      void refresh();
    }
  }, 1_000);
  setInterval(() => {
    if (!document.hidden) void refresh();
  }, 30_000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });
}
