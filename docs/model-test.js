// Model comparison page: runs the test cases through the agent's test mode
// on each chosen model and shows passes, seconds, and cost per case.
const projectUrl = "https://rjstuphujbiejiwwfcob.supabase.co";
const publishableKey = "sb_publishable_DrLbwWyXkC43o4NWDtA-hw_AmaGYUfn";
const endpoint = `${projectUrl}/functions/v1/extract-shift-details`;

// Dollars per million tokens (input, output). Thinking counts as output.
const prices = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, label: "Haiku 5.5" },
  "claude-sonnet-5-5": { input: 2, output: 10, label: "Sonnet 5.5" },
  "claude-opus-5-5": { input: 4, output: 20, label: "Opus 5.5" },
};
const configs = [
  { model: "claude-sonnet-5-5", effort: "low", note: "what the live bot uses now", checked: true },
  { model: "claude-sonnet-5-5", effort: "high", note: "what the bot used before (for before/after)", checked: true },
  { model: "claude-haiku-5-5", effort: "low", note: "cheapest", checked: true },
  { model: "claude-opus-5-5", effort: "low", note: "strongest", checked: false },
];

const $ = (id) => document.getElementById(id);
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const configName = (c) => `${prices[c.model].label} · ${c.effort} effort`;
const dollars = (value) => value >= 0.01 ? `$${value.toFixed(3)}` : `$${value.toFixed(4)}`;
const cost = (usage) => {
  const price = prices[usage.model];
  return (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
};

let session;
let cases;
let senderName;

function renderConfigs() {
  const list = $("mt-config-list");
  list.replaceChildren(...configs.map((c, index) => {
    const label = el("label");
    const box = el("input");
    box.type = "checkbox";
    box.checked = c.checked;
    box.dataset.index = index;
    box.addEventListener("change", () => {
      c.checked = box.checked;
      renderEstimate();
    });
    label.append(box, configName(c), " ", el("small", "", `(${c.note})`));
    return label;
  }));
  renderEstimate();
}

function renderEstimate() {
  const chosen = configs.filter((c) => c.checked);
  const runs = chosen.length * (cases?.cases.length ?? 0);
  $("mt-estimate").textContent = runs
    ? `${runs} AI runs (${cases.cases.length} cases × ${chosen.length} models). Each run costs a fraction of a cent; the page shows the measured total when it finishes.`
    : "Pick at least one model.";
  $("mt-run").disabled = !runs;
}

// Does a test-mode answer match what the case expects?
function check(expect, result) {
  if (result.status !== expect.status) {
    return `expected ${expect.status}, got ${result.status}${result.reasons?.length ? ` (${result.reasons.join(", ")})` : ""}`;
  }
  for (const reason of expect.reasons ?? []) {
    if (!result.reasons?.includes(reason)) {
      return `expected reason ${reason}, got ${result.reasons?.join(", ") || "none"}`;
    }
  }
  const record = result.record ?? {};
  for (const [field, want] of Object.entries(expect.fields ?? {})) {
    const got = record[field];
    if (typeof want === "string" && want.startsWith("weekday:")) {
      const day = got ? new Date(`${got}T00:00:00Z`).getUTCDay() : -1;
      if (day !== Number(want.slice(8))) return `${field}: ${got} is not the expected weekday`;
    } else if (Array.isArray(want) ? !want.includes(got) : got !== want) {
      return `${field}: expected ${Array.isArray(want) ? want.join(" or ") : want}, got ${got ?? "nothing"}`;
    }
  }
  return "";
}

async function runCase(c, testCase) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
      "x-shiftspace-session": session.access_token,
    },
    body: JSON.stringify({
      dry_run: true,
      text: testCase.text,
      sender_name: senderName,
      model: c.model,
      effort: c.effort,
    }),
    signal: AbortSignal.timeout(40_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.status ?? `HTTP ${response.status}`);
  return result;
}

async function run() {
  const chosen = configs.filter((c) => c.checked);
  $("mt-run").disabled = true;
  $("mt-summary").replaceChildren();
  $("mt-cases").replaceChildren();
  const results = chosen.map(() => []);
  const total = chosen.length * cases.cases.length;
  let done = 0;
  try {
    // One case at a time, so the seconds are measured fairly.
    for (const testCase of cases.cases) {
      for (const [index, c] of chosen.entries()) {
        $("mt-progress").textContent = `Running ${testCase.id} on ${configName(c)} (${++done} of ${total})…`;
        let result;
        try {
          result = await runCase(c, testCase);
        } catch (error) {
          if (["sign_in_required", "access_required"].includes(error.message)) throw error;
          result = { status: "error", reasons: [error.message], ms: 0, usage: { model: c.model, input_tokens: 0, output_tokens: 0 } };
        }
        results[index].push({ testCase, result, why: check(testCase.expect, result) });
      }
    }
    $("mt-progress").textContent = "Done.";
    renderResults(chosen, results);
  } catch (error) {
    $("mt-progress").textContent = error.message === "access_required"
      ? "Test mode is for managers and supervisors. This account can't run it."
      : "Your session expired. Sign in again.";
  } finally {
    $("mt-run").disabled = false;
  }
}

function renderResults(chosen, results) {
  const rows = chosen.map((c, index) => {
    const list = results[index];
    const passed = list.filter((r) => !r.why).length;
    const seconds = list.reduce((sum, r) => sum + r.result.ms, 0) / list.length / 1000;
    const spend = list.reduce((sum, r) => sum + cost(r.result.usage), 0);
    return { c, passed, count: list.length, seconds, perCase: spend / list.length, spend };
  });
  const best = {
    passed: Math.max(...rows.map((r) => r.passed)),
    seconds: Math.min(...rows.map((r) => r.seconds)),
    perCase: Math.min(...rows.map((r) => r.perCase)),
  };
  const table = el("table", "mt-table");
  const head = el("tr");
  for (const title of ["Model", "Passed", "Seconds per case", "Cost per case", "Cost of this run"]) head.append(el("th", "", title));
  table.append(head);
  for (const r of rows) {
    const tr = el("tr");
    tr.append(
      el("td", "", configName(r.c)),
      el("td", `num${r.passed === best.passed ? " mt-best" : ""}`, `${r.passed} / ${r.count}`),
      el("td", `num${r.seconds === best.seconds ? " mt-best" : ""}`, r.seconds.toFixed(2)),
      el("td", `num${r.perCase === best.perCase ? " mt-best" : ""}`, dollars(r.perCase)),
      el("td", "num", dollars(r.spend)),
    );
    table.append(tr);
  }
  const totalSpend = rows.reduce((sum, r) => sum + r.spend, 0);
  $("mt-summary").replaceChildren(
    el("h2", "", "Summary"),
    table,
    el("p", "mt-muted", `Total spent on this run: ${dollars(totalSpend)}. Seconds are measured on the server, for the whole read (AI plus rules). Best values are highlighted.`),
  );

  const caseTable = el("table", "mt-table");
  const caseHead = el("tr");
  caseHead.append(el("th", "", "Case"));
  for (const c of chosen) caseHead.append(el("th", "", configName(c)));
  caseTable.append(caseHead);
  cases.cases.forEach((testCase, caseIndex) => {
    const tr = el("tr");
    const name = el("td");
    name.append(el("strong", "", `${testCase.id} `), testCase.name, el("div", "mt-why", testCase.text));
    tr.append(name);
    chosen.forEach((_, index) => {
      const { result, why } = results[index][caseIndex];
      const td = el("td");
      td.append(
        el("span", why ? "mt-fail" : "mt-pass", why ? "Fail" : "Pass"),
        el("div", "mt-why", `${result.status} · ${(result.ms / 1000).toFixed(2)}s`),
      );
      if (why) td.append(el("div", "mt-why", why));
      tr.append(td);
    });
    caseTable.append(tr);
  });
  const scroll = el("div", "mt-scroll");
  scroll.append(caseTable);
  $("mt-cases").replaceChildren(el("h2", "", "Case by case"), scroll);
}

async function start() {
  if (!globalThis.supabase) {
    $("mt-notice").textContent = "ShiftSpace could not load. Reload the page.";
    return;
  }
  try {
    cases = await (await fetch("./test-data/model-cases.json", { cache: "no-store" })).json();
    senderName = cases.sender_name;
  } catch {
    $("mt-notice").textContent = "The test cases could not load.";
    return;
  }
  const client = globalThis.supabase.createClient(projectUrl, publishableKey);
  client.auth.onAuthStateChange((_event, next) => {
    session = next;
    $("mt-sign-in").hidden = Boolean(session);
    $("mt-runner").hidden = !session;
  });
  $("mt-sign-in-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const { error } = await client.auth.signInWithPassword({
      email: $("mt-email").value.trim(),
      password: $("mt-password").value,
    });
    $("mt-password").value = "";
    $("mt-notice").textContent = error ? "Could not sign in. Check your email and password." : "";
  });
  $("mt-run").addEventListener("click", run);
  renderConfigs();
}

start();
