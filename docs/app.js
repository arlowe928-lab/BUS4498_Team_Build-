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
    "month",
    "calendar",
    "calendar-note",
    "review",
    "issues",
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

function element(tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function currentMonth() {
  const parts = pacificMonth.formatToParts(new Date());
  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
  return `${year}-${month}-01`;
}

function formatTime(time) {
  return shiftTime.format(new Date(`2000-01-01T${time}:00Z`));
}

function renderCalendar(month, shifts) {
  renderedMonth = month;
  const start = new Date(`${month}T00:00:00Z`);
  ui.month.textContent = monthName.format(start);
  const last = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const dates = Array.from({ length: last }, (_, index) => {
    const day = index + 1;
    const date = `${month.slice(0, 8)}${String(day).padStart(2, "0")}`;
    const entries = shifts.filter((shift) => shift.date === date);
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
    for (const shift of entries) {
      const card = element("article", "shift");
      card.append(
        element("span", "open", "Open"),
        element(
          "p",
          "shift-time",
          `${formatTime(shift.start)}–${formatTime(shift.end)}`,
        ),
        element("p", "requester", shift.requester),
      );
      if (shift.reason) {
        card.append(element("p", "reason", `Reason · ${shift.reason}`));
      }
      const claim = element("button", "claim", "Claim");
      claim.type = "button";
      claim.disabled = true;
      card.append(claim);
      cell.append(card);
    }
    return cell;
  });
  ui.calendar.replaceChildren(...dates);
}

function renderIssues(issues) {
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
  if (!session || request) return;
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
    const response = await fetch(
      `${projectUrl}/functions/v1/list-open-shifts`,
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
    renderCalendar(result.month, result.shifts);
    renderIssues(result.issues);
    ui.notice.textContent = "";
    ui["calendar-note"].textContent = result.shifts.length
      ? "Claiming will be available in a later update."
      : "No open shifts this month.";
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
    session = nextSession;
    renderedMonth = undefined;
    ui["sign-in"].hidden = Boolean(session);
    ui["sign-out"].hidden = !session;
    ui.dashboard.hidden = !session;
    ui.notice.textContent = "";
    if (session) {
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
