# ShiftSpace project transfer

Prepared December 8, 2026 for Ethan Arlow's move from a class AI account to a personal account. The class account ends December 9. This file gives a new assistant the context needed to continue. Evidence comes from this conversation and the repository inspected on December 8. No live database or full application health audit was performed for this transfer.

## 1. Project and users

ShiftSpace helps employees at the Transportation and Parking Center request and find shift coverage. Requests previously got buried in GroupMe. Employees now send casual messages mentioning “shift space,” receive bot feedback, and use a signed-in calendar to claim open hours. Managers review issues and claims that need attention.

The team is The PROS, Michael Hong and Ethan Arlow. The permissions plan names Michael Hong as the accountable agent owner. Ethan operates the GitHub/Supabase setup in this conversation. Exact service ownership, billing and collaborators must be verified during the account transfer.

The current implementation includes request extraction and validation, duplicate detection, current-month calendar, full and partial claims, claimed-segment toggle with claimant names, coverage reason categories visible to signed-in employees, GroupMe confirmations, private claim emails, coverage reminders, a monthly scoreboard, and manual Skill demo buttons. Request editing and cancellation are also present in code and recent commits. Their deployed behavior was not independently checked in this transfer.

## 2. Locations and repository state

| Location | Purpose |
| --- | --- |
| https://arlowe928-lab.github.io/BUS4498_Team_Build-/ | Public dashboard, requiring an authorized Supabase login. |
| https://github.com/arlowe928-lab/BUS4498_Team_Build- | GitHub repository. |
| `/Users/ethanarlow/Documents/BUS4498_Team_Build-` | Actual local checkout used by GitHub Desktop in this conversation. |
| `/Users/ethanarlow/Desktop/BUS4498_TeamBuild` | Chat workspace and resources folder, distinct from the actual Git checkout. |
| https://rjstuphujbiejiwwfcob.supabase.co | Supabase project URL used by the frontend and deployed work in this chat. |
| https://supabase.com/dashboard/project/rjstuphujbiejiwwfcob | Supabase dashboard for ShiftSpace. |
| `docs/index.html` | Dashboard structure, login, claim/edit/cancel dialogs and demo controls. |
| `docs/app.js` | Authentication, calendar requests, claims, reviewer controls, demos and frontend Supabase configuration. |
| `docs/styles.css`, `docs/abduction.js`, `docs/space-dog.js` | Styling and visual behavior. Shooting stars and a waving-alien UFO were requested and approved. Other visual files exist; do not infer approval history from filenames. |
| `docs/assets/shiftspace-logo.png` | Published logo asset. |
| `Web App Visual Design/dashboard.md` | User-editable visual brief. |
| `Web App Visual Design/shiftspace-logo.png` | Source logo asset. |
| `our_team_agent/agent/task-specs/` | Specifications for T1 through T5. |
| `our_team_agent/agent/workflow-of-tasks.md`, `task-summary.md` in the same folder | Workflow and task overview. |
| `our_team_agent/agent/skills/` | Source Markdown for the two recurring Skills and their bundling scripts. |
| `our_team_agent/runtime/` | Hosting, memory and permissions plans/rules, including older statements that need reconciliation. |
| `supabase/functions/` | Deno Edge Function source. |
| `supabase/functions/_shared/` | Shared notifications, email, date/time, trigger, key handling and bundled Skills. |
| `supabase/migrations/` | Ordered SQL history for tables, constraints, stored procedures and features. |
| `supabase/config.toml` | Function deployment settings. Authentication checks are implemented inside the functions. |
| `docs/model-test.html`, `docs/model-test.js`, `docs/model-test.css` | Model comparison UI. |
| `docs/test-data/model-cases.json` | Model test inputs and expected outcomes. These differ from the eight professor handoff cases. |
| `HANDOFF.md` | Professor-facing instructions with N1–N5 and E1–E3, plus access placeholders. |
| `README.md` | Project overview and team charter, with some older wording. |
| `PROJECT_TRANSFER.md` | Continuity document for the next assistant. |
| `/Users/ethanarlow/Desktop/BUS4498_TeamBuild/Prof_Resources/BUS4498_Team_Build_Final_Criteria_and_Grading.pdf` | Professor's rubric. It is outside the Git checkout and should be retained during transfer. |

At the start of this transfer, local main and remote main both pointed to `491091573ba458cc3f3984dd4f39468b23d6eb0a` (“Create HANDOFF.md”). The checkout was clean. Prior commits include `6340e34` (“Demo Skills”), `c0adb7e` (editing unclaimed shifts), `2e0219a` (accepting GroupMe HTTP 202 as delivery), and `ee9f6cf` (cancelling/removing unclaimed shifts). This transfer file is being left as a local reviewable change. Recheck Git status before working.

### Important source conflicts

- `runtime/hosting-plan.md` still names Supabase project `zobxtuoinctsljnpsxij`. The frontend and this chat use `rjstuphujbiejiwwfcob`. Do not deploy into the old project based on that plan.
- The README goal still mentions avoiding employees' scheduled work. The user explicitly removed that eligibility check. T5 and migration `20261203043147_remove_claim_schedule_check.sql` reflect the decision.
- Older runtime plans describe manager-only edits, a dashboard pause switch, report-a-problem controls, and learning from manager corrections. Treat these as plans requiring implementation verification. Recent code allows requester editing/cancellation under restrictions.
- Plans are not proof that a feature exists. Read implementation and inspect current deployments before describing uncertain functionality as working.

## 3. How the agent works

### Request and claim flow

1. GroupMe calls `groupme-webhook` when a message arrives. The handler checks the shared callback secret, expected group, enabled setting and sender type. Trigger matching accepts “shift space” with flexible capitalization/spacing and small typos. Group/message IDs protect against duplicate callback processing.
2. T1, `extract-shift-details`, calls Anthropic to extract structured details and classify the reason as school, personal, family or other. Local code currently selects `claude-sonnet-5-5` with low effort. This is the model string in the repository, not a fresh verification of provider availability. The API call uses structured output and a 400-token output limit.
3. Code fills in a missing name from GroupMe, resolves dates using Pacific time, and disambiguates missing AM/PM only when one interpretation fits working hours. Missing reasons become other. It rejects multiple shifts, past dates, and hours outside Monday–Friday, 6:30 a.m.–7:30 p.m. Rejected requests receive an explanation. Instruction attempts and exhausted inference failures can be held for review.
4. T2, `validate-shift-record`, checks required fields and formats and sends correction feedback when needed.
5. T3, `store-shift-request`, saves validated requests, detects duplicates, and confirms newly saved requests through GroupMe.
6. T4, `list-open-shifts`, supplies the current calendar month's open segments and optional claimed segments to the dashboard.
7. T5, `claim-shift`, verifies the signed-in account, active roster membership, entered name, requester exclusion, and availability of the selected hours. Database transactions protect against concurrent overlapping claims. The implementation also blocks claiming already-started hours. Claims can cover all or part of a shift. The original request becomes fully claimed once all hours are covered.
8. Shared helpers and `send-groupme-notification` handle GroupMe posts, claim emails, reminder queues and the scoreboard. A failed notification should preserve the saved claim and expose delivery status for review.

Normal dashboard requests use an authenticated session checked by server code. `verify_jwt = false` in the function configuration does not mean all endpoints permit unauthenticated operations. Preserve callback-secret, server-key, job-key and user-session checks appropriate to each route.

### External tools and recurring Skills

GroupMe is the incoming chat interface and outgoing bot service. Resend sends private email. Anthropic supplies AI inference. GitHub Pages hosts the frontend, while Supabase provides Auth, Postgres, Edge Functions and scheduled work.

- **Monthly claim scoreboard** lives in `our_team_agent/agent/skills/monthly-claim-scoreboard/SKILL.md`. It counts distinct shifts per employee by successful claim time for the completed Pacific month, including partial claims. Equal counts share rank. Planet order is Jupiter, Saturn, Uranus, Neptune, Earth, Venus, Mars, Mercury. It shows up to eight claimants and reserves month delivery before sending.
- **Shift coverage reminder** lives in `our_team_agent/agent/skills/shift-coverage-reminder/SKILL.md`. It uses remaining uncovered hours, the linked requester's verified email, and the responsibility reminder. At most one scheduled reminder is intended per shift. The scheduled selection is within 24 hours of the original start.
- Each Skill has a `scripts/bundle.ts`. The runtime consumes generated copies in `_shared/monthly-claim-scoreboard-skill.ts` and `_shared/shift-coverage-reminder-skill.ts`. Run the corresponding bundle script after editing the source Markdown, then deploy affected consumers. Inspect each script before executing it.
- `demo-skills` provides an immediate current-month scoreboard preview and a sample reminder email. The sample email is not evidence that the scheduled reminder selection fired. The demo access check uses the configured presenter email, confirmed account and permitted app role. It enforces a one-minute cooldown per Skill and verifies the bot's actual GroupMe destination for scoreboard posts.

### Memory and checkpoints

Postgres stores webhook receipts, extractions, format checks, storage results, requests, roster records, claim attempts and notification outcomes. These persist across sessions. Claimed shifts and partial coverage remain visible through the toggle, and scoreboard generation reads saved claims.

Within a request run, extraction and validation results are passed forward and recorded for downstream work. This is the proposed evidence for within-run memory. The course's memory criterion needs explicit verification. There is no evidence here of general conversational memory or implemented learning from corrections, even though the memory plan proposes lessons.

Employees see a claim dialog and confirm the selected hours. Missing-roster claims can be held for manager review, with Recheck and approve or Decline controls. Routine request confirmations and configured notifications run automatically. The rubric asks for approval before consequential external actions. Whether current checkpoints fully satisfy that requirement remains unresolved; do not claim full rubric compliance without a review.

### Key user decisions

- GroupMe replaced Teams.
- The calendar shows only the current month, using Pacific time.
- Employees may claim part or all of a shift, with their account-linked first name and last initial.
- The user removed schedule-overlap eligibility because maintaining schedules was too complicated. Employees check their own availability. Same-shift overlapping coverage still must be prevented.
- Invalid requests should receive a useful bot explanation even if they stop before T2/T3. Multiple-shift messages should be rejected with instructions to retry one shift at a time.
- Working hours are Monday–Friday, 6:30 a.m.–7:30 p.m. Requests before the current date are rejected.
- Coverage reason categories are visible to all signed-in employees. Bot posts and emails omit those reasons.
- Email notifications were explored, removed temporarily, then reinstated. Current scope includes GroupMe announcements plus claimant/requester emails and a requester reminder.
- Reminder emails must say the requester remains responsible for uncovered hours. The user requested warmer wording, space emojis, a logo footer and separate email threads.
- Fully and partially claimed hours should remain available through a toggle, with claimant names and a small claimed indicator.
- The visual direction is clean, minimalist space styling with dim stars, occasional shooting stars and an occasional waving-alien UFO. Keep the brief in `Web App Visual Design`.
- A domain was verified for Resend. The user abandoned BIMI/logo-certificate work. Do not restart that project without a request.

## 4. Current status and test evidence

### Confirmed by this conversation

| Item | Evidence and limits |
| --- | --- |
| Webhook integration | User reported ready true and a new Supabase receipt row. This is historical evidence, not a current uptime check. |
| T2 bot reply | User explicitly reported ShiftBot replied. |
| Dashboard and claims | User reported seeing a shift and successfully claiming it. |
| Email delivery | User reported an email was delivered to Junk. Delivery and inbox placement are distinct. |
| Skill demo buttons | After deployment, both controls were seen on the live dashboard. User explicitly said “cool it works.” No fresh test was run during this transfer. |
| Michael demo shifts | Three open requests were inserted for Michael H. on Dec 8, 7–10 a.m.; Dec 9, 11 a.m.–3 p.m.; Dec 11, 3–7 p.m. Their presence was verified through the calendar's `open_shift_segments` query. Reasons were sample School, Personal and Family. They were intentionally unlinked from Michael's login. Their current claim state is unknown. |
| Professor handoff | Created and reformatted to the exact requested template. It is now on local and remote main as commit `4910915`. |

Earlier bugs included no reply for a multiple-shift message, an outside-hours request receiving no reply, and treating GroupMe HTTP 202 incorrectly. Fixes/migrations were requested and approved, and the repository includes related changes. A full fresh regression of all historical fixes is still required.

### Professor's eight cases

Exact text, inputs and steps are in `HANDOFF.md`. All eight are drafted expected outcomes; the complete sequence has not been executed and recorded with professor accounts.

| Case | Input or action | Expected result | Recorded result |
| --- | --- | --- | --- |
| N1 | Casual Dec 28, 10–noon school request | Saved once, School category, GroupMe confirmation | Pending rehearsal |
| N2 | Typo trigger, Dec 29, 1–5, family reason | Saved as afternoon shift, Family category | Pending rehearsal |
| N3 | Claim N1 from 10–11, then sign out/in | Claimed segment/name persists; 11–noon remains open | Exact case pending; partial claims historically user-confirmed |
| N4 | Cancel dialog, then fully claim N2 | Cancel leaves open; confirmed claim covers full shift | Pending rehearsal |
| N5 | Click both Skill demo buttons | Scoreboard preview and sample reminder email | Demo controls historically user-confirmed; full case with N3/N4 totals pending |
| E1 | Resend N1 from the same sender | Duplicate reply, no second request | Pending rehearsal |
| E2 | Dec 30, 5–9 p.m. request | Explanation and rejection after closing time | Pending rehearsal |
| E3 | Unrostered account claims remaining N1 hours; manager declines | Claim held with reason, then declined; hours stay open | Pending account setup and rehearsal |

The dates assume December testing before December 28. Later runs require future weekdays in the calendar's displayed month and consistent updates to dependent cases. Repeated claims persist, so prepare fresh data for repeated runs. These are expected outcomes, not fabricated pass results.

The model test dataset contains N1–N6 and E1–E8 for casual formats, bare times, relative dates, typos, multiple shifts, instruction attempts, weekend/past requests, missing/ambiguous fields and nonrequests. The UI compares Sonnet low/high effort, Haiku and optionally Opus, with timing, token usage and estimated cost. No saved comparative scores or confirmed benchmark results were found during this inspection. Verify available model IDs and pricing before running and reporting benchmarks.

### Unfinished or uncertain

- Professor employee, requester, manager and unrostered test accounts, GroupMe invitation and test inbox access remain placeholders in HANDOFF.md.
- Demo buttons are presenter-restricted. A professor login will not automatically get them.
- Current deployment parity, cron health, notification retries, domain DNS and service billing need read-only checks after transfer.
- Scheduled email reminder timing and actual month-end posting have not been newly verified by this transfer. Manual demo success is narrower evidence.
- GroupMe requests are not proven restricted to individually authenticated ShiftSpace accounts. Group validation and callback-secret checks are established. The user deferred broad account-link onboarding because of effort.
- Requester email delivery requires an actual account link. A name alone is insufficient.
- Within-run memory and human checkpoint rubric coverage need evaluation. Learned lessons, universal pause controls and other old plan promises are unverified.
- Older plans/README need reconciliation with current code and user decisions, after review.
- No confirmed current outage is known from this transfer. Treat this as an evidence inventory, not a health certification.

## 5. Next steps for the December 18 deliverable

1. **Before December 9, preserve access.** Keep this checkout, the grading PDF, this transfer file and the professor handoff. On the personal AI account, connect the same repository and needed services. Confirm who owns each service and billing. The class AI account ending does not itself prove GitHub, Supabase, Anthropic or Resend must be migrated. Ask which service access actually expires before moving infrastructure.
2. **Check the baseline.** Read this file and HANDOFF.md, inspect Git status, verify main, then check the live dashboard, deployed functions, applied migrations and scheduled notification job. Keep user changes intact. Do not reapply already-existing tables to fix a migration mismatch.
3. **Prepare grading access.** Resolve the HANDOFF placeholders with dedicated test accounts, roster entries and GroupMe access. Arrange presenter-only demo access and safe test inbox access. Put credentials in a private submission channel, not a public repository.
4. **Review rubric gaps.** Confirm how within-run memory is demonstrated and whether the current manager hold/claim confirmation checkpoints meet the rubric. Ask the user before adding capabilities. Reconcile stale documentation only within approved scope.
5. **Run the eight exact cases.** Use the public app and record actual pass/fail results, errors and evidence. Verify remaining hours, duplicate prevention, rejected requests, held claims and both notification destinations. Prepare fresh test data between complete rehearsals.
6. **Verify scheduled behavior.** Check the one-minute notification job, linked requester email, pending/expired/uncertain states and closed-month scoreboard delivery reservation. Any test that sends external messages must have user authorization for the destination and purpose.
7. **Measure model choice and efficiency.** Compare at least two models on the model dataset, recording pass counts, seconds and estimated cost per case. Also record the manual baseline. Do not invent metrics or claim comparison outcomes from model labels.
8. **Finalize HANDOFF.md.** Preserve the professor's exact two-section format. Fill access details through the agreed private channel, ensure all eight tests can be independently followed, and ask another team to try it. Update dates if necessary.
9. **Review, publish and submit.** Leave changes locally for Ethan's GitHub Desktop review. After explicit approval, push/deploy the approved changes and verify Pages. Submit the working public app URL, public GitHub repo and HANDOFF.md to Canvas by December 18, 2026, 11:59 p.m. Confirm both teammates are collaborators/contributors. The rubric does not specify the deadline timezone in the extracted text.

The rubric allocates 20 team points to the final deliverable and 8 to the live demo. It calls for a working frontend/backend with AI judgment, an external tool, a recurring Skill, memory within/across sessions, human checkpoints, and five normal plus three edge cases. Demo dates listed are Dec 4 or Dec 11; the team's assigned date is unconfirmed here. The demo is 10 minutes plus six minutes of defense, with both partners participating. Preserve a backup recording and measured model/cost/time evidence.

## 6. Services, accounts and configuration

| Service | Role and access continuity |
| --- | --- |
| Personal AI/Codex account | New assistant workspace. Reconnect tools and open the actual Git checkout. Do not assume this chat's tool sessions or permissions transfer. |
| GitHub and GitHub Desktop | Repository review, version control and Pages hosting under `arlowe928-lab`. Verify owner/collaborator access. |
| Supabase | ShiftSpace Auth, database, functions and cron. Organization was displayed as arlowe928-lab's Org. Verify personal access and billing. |
| GroupMe | ShiftSpaceTest group, Shift Bot and callback configuration. Confirm the user's bot-management account remains available. |
| Anthropic | Claude API inference and billing. Verify the API account continues after class access ends. |
| Resend | Email API, sender/domain verification and delivery logs. Verify continued ownership and billing. |
| Cloudflare | DNS management for `shiftspace.bid` was discussed. Domain verification was user-confirmed; current DNS/DMARC state was not inspected here. |
| Gmail/test inboxes | Destination for demo/test messages. Confirm access separately from Supabase Auth credentials. |

Previously configured presenter was Ethan's `arlowe928@gmail.com`, and demo email destination was `shiftspacey@gmail.com`. These are account identifiers, not passwords. Confirm they remain intended after the move. The known test GroupMe group ID is `118986459`. Ordinary email delivery uses verified account addresses resolved by backend logic.

### Secret/configuration names only

The following names are referenced by current code. Values must remain in their services.

| Name | Storage and purpose |
| --- | --- |
| `Claude_API_Key` | Supabase Edge Function Secrets; Anthropic inference credential. |
| `Test_ShiftBot_ID` | Supabase Edge Function Secrets; GroupMe posting credential. Keep private. |
| `GroupMe_Token` | Supabase Edge Function Secrets; GroupMe API token used to verify demo bot destination. |
| `GROUPME_GROUP_ID` | Supabase Edge Function Secrets; expected incoming/outgoing group setting. |
| `GROUPME_WEBHOOK_SECRET` | Supabase Edge Function Secrets; shared callback key. Also represented in the private GroupMe callback configuration. Never copy the complete callback URL into public docs. |
| `GROUPME_WEBHOOK_ENABLED` | Supabase Edge Function Secrets; processing/sending enable setting. Read current function behavior before using it as a pause mechanism. |
| `RESEND_API_KEY` | Supabase Edge Function Secrets; email API credential. |
| `SHIFTSPACE_NOTIFICATION_EMAIL_FROM` | Supabase Edge Function Secrets; verified sender identity and display name. |
| `SHIFTSPACE_NOTIFICATION_JOB_KEY` | Supabase Edge Function Secrets; scheduled-worker authentication. |
| `SHIFTSPACE_DEMO_PRESENTER_EMAIL` | Supabase Edge Function Secrets; authorized demo presenter. |
| `SHIFTSPACE_DEMO_RECIPIENT_EMAIL` | Supabase Edge Function Secrets; demo email destination. |
| `SHIFTSPACE_DEMO_GROUP_ID` | Supabase Edge Function Secrets; approved demo group. |
| `SUPABASE_URL` | Supabase function environment; project endpoint. |
| `SUPABASE_SECRET_KEYS` | Function environment supported by `_shared/server-key.ts`; inspect existing provisioning rather than replacing it. |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged function environment fallback supported by `_shared/server-key.ts`. Never expose in frontend code. |
| `shiftspace_notification_job_url` | Supabase Vault, according to T5 deployment instructions; cron endpoint. |
| `shiftspace_notification_job_key` | Supabase Vault, according to T5; must match the worker's job authentication. |

The documented cron job is `shiftspace-notifications`, intended to run once per minute. Verify its actual presence, configuration and run history. The frontend includes a public Supabase publishable key and project URL in `docs/app.js`; this transfer deliberately omits the key value. Old `Test_ShiftSpaceGroupMe_ID` naming was replaced by `GROUPME_GROUP_ID` during setup. Do not add old names without checking consumers.

Supabase Auth stores application identities. Roles use trusted application metadata such as `shiftspace_role`; employee roster entries link to Auth through `employees.user_id`. Use the actual Auth user UUID, not a randomly invented ID. `employees.groupme_user_id` links new GroupMe requests to accounts. Verified legacy requests may need `shift_requests.requester_user_id`. Secrets, user passwords and service access tokens must never be committed.

### Deployment continuity

Use the existing connector if available, otherwise the authenticated service UI or an authorized CLI. A prior CLI attempt lacked `SUPABASE_ACCESS_TOKEN`; do not assume the next account is logged in. Existing migration history and Edge Function deployments must be inspected before changes. The T5 specification says to apply required migrations before dependent functions and deploy extraction before the webhook. Bundle edited Skills before deploying their consumers. GitHub Pages serves the `docs` frontend in the established setup; verify current Pages settings before changing it.

## 7. Instructions for the next assistant

- Ethan wants plain language and small, concrete next steps. He prefers avoiding terminal work when the dashboard or tools can handle it.
- “Put it in GitHub Desktop first” means make local changes in the checkout for his review. It does not mean push to GitHub. Push/deploy only after approval for the relevant changes. Previously granted approval does not authorize unrelated future releases.
- Build tasks as written. If you think a feature or requirement should be added or improved, ask before implementing it. This preference was explicit.
- Preserve the professor's requested HANDOFF.md template with How to test, Test cases, N1–N5/E1–E3, and Shows/Input/Steps/Expected result fields.
- Distinguish user-confirmed tests, source inspection, successful deployment and a fresh end-to-end test. Report unknowns honestly.
- Keep the visual instructions editable in the exact `Web App Visual Design` folder.
- Read relevant task specs and code before answering project-specific questions. Several older planning documents conflict with decisions made later.
- Do not change service ownership, create new infrastructure, grant broad roles or recreate the database merely because the user moved AI accounts. First establish what access actually needs transferring.
- The user approved sending full ShiftSpace test message text from ShiftSpaceTest to Anthropic and said they would use made-up details. Do not extrapolate that approval to unrelated private data or new destinations.
- Sending emails, posting GroupMe messages, and mutating live test data require task-specific authorization. Read-only checks and local drafts can proceed within the user's request.
- Leave the current transfer document locally reviewable. Do not commit credentials, embed callback keys in links, or claim the transfer of external accounts is complete simply because this document exists.

The immediate next action after opening this project on the personal account is to verify repository/service access, read the professor handoff, and resolve its grading-access placeholders with Ethan. No further feature expansion is authorized by this document.
