# Claim a Shift Task Specification

## Basic Information

- **Task ID:** T5
- **Task name:** Claim a Shift
- **Task type:** Act
- **Task owner:** Manager

## 1. Task Description

An employee signs in to the ShiftSpace dashboard, clicks Claim on an open shift, and enters their first name and last initial. They can cover the entire available time or select a start and end time within it. A successful claim takes only those hours off the calendar. The original shift becomes claimed when all of its hours are covered. ShiftBot posts the exact hours and who claimed them in the designated GroupMe group. ShiftSpace also emails the requester and claimant separately. Supabase checks eligibility with fixed rules.

Employees are responsible for checking their own availability before claiming.

Eligibility rules (all must be true):

- The employee is signed in and on the active employee roster. The first name and last initial entered must match the roster entry linked to that account.
- The employee is not the person who requested coverage.
- The selected hours are still open. Back-to-back coverage is allowed.

## 2. Inputs

### Input 1

- **Input name:** Claim Request
- **Contents and format:** Shift ID, the signed-in employee's ID, first name, last initial, and the selected hours
- **Source:** Employee, through the Claim button on the ShiftSpace dashboard

### Input 2

- **Input name:** Employee Roster
- **Contents and format:** The `employees` table in Supabase, kept up to date by the Manager
- **Source:** Manager

- **If a required input is missing or invalid:** Hold the claim for the Manager if the roster entry is missing. Keep the selected hours open. The Manager can recheck eligibility after fixing the records or decline the claim. Other invalid inputs show an error and can be flagged on the Manager dashboard.

## 3. Outputs

### Output 1

- **Output name:** Claimed Shift Record
- **Contents and format:** A record of who claimed the selected hours and when, plus an updated `shift_requests` status once the original shift is fully covered. If several employees share coverage, each person’s ID and hours are recorded on their own claim.
- **Next task or recipient:** END · Complete Workflow
- **Complete when:** The database confirms the update and the bot posts the confirmation in the designated GroupMe group.

### Output 2

- **Output name:** Not Eligible Message
- **Contents and format:** Message on the dashboard telling the employee which eligibility rule they didn't meet.
- **Next task or recipient:** Employee (STOP2). The shift stays open.
- **Complete when:** The message is shown.

The database checks and saves the claim in one transaction so two employees can never claim overlapping hours on the same shift.

If hours are still open 24 hours before a shift starts, ShiftSpace emails the requester with the hours that still need coverage. The GroupMe reminder for the Manager follows its own dashboard setting.

## 4. Planned Tools

### Tool 1

- **Tool name:** Claim-Shift
- **Input:** Claim Request, Employee Roster
- **Output:** Claimed Shift Record or Not Eligible Message
- **Implementation Route:** Code function (Supabase Edge Function)
- **Integration approach:** API key stored in Supabase Secrets
- **Role in this task:** Applies the eligibility rules and updates the shift record
- **Task timeout:** 10 seconds
- **Maximum retries:** 1
- **Retry only when:** The database connection times out
- **On timeout, exhausted retries, or an error that cannot be retried:** Leave the shift open, show the employee an error, and flag the issue on the Manager dashboard.

### Tool 2

- **Tool name:** Send-GroupMeNotification
- **Input:** A Claimed Shift Record or an open shift due for a reminder
- **Output:** A confirmation or reminder posted in the designated GroupMe group. Include the shift date and time and, for confirmations, who claimed it. Keep coverage reasons and private details on the dashboard.
- **Implementation Route:** GroupMe Bot API (`POST /bots/post`)
- **Integration approach:** GroupMe bot ID stored in Supabase Edge Function Secrets
- **Role in this task:** Confirms who is covering a shift or reminds the Manager it still needs coverage
- **Task timeout:** 10 seconds
- **Maximum retries:** 2
- **Retry only when:** GroupMe returns a temporary error that confirms the post was rejected. If delivery is uncertain, record the status for the Manager to check before resending.
- **On timeout, exhausted retries, or an error that cannot be retried:** Preserve the shift status and show the Manager the notification delivery status on the dashboard.

### Tool 3

- **Tool name:** Send shift emails
- **Input:** A saved claim or open coverage within 24 hours of the original shift start, and a verified email on the recipient’s ShiftSpace account
- **Output:** One private confirmation per claimant and requester per claim, and at most one reminder per shift to the requester. A partial claim confirmation includes the hours claimed and the hours still open at the time. A reminder lists only the hours still open when it is prepared. Coverage reasons stay out of the emails.
- **Integration approach:** Supabase Edge Functions use Resend. The existing Supabase Cron job checks once per minute for reminders and pending emails. The 24-hour email reminder timing is independent of the GroupMe reminder setting.
- **Recipient lookup:** The claimant’s account comes from sign-in. For new GroupMe requests, the manager links the employee’s GroupMe sender ID in `employees.groupme_user_id`. For requests saved before sender IDs were recorded, the manager can set `shift_requests.requester_user_id` after verifying the requester. A missing link is flagged for review. Confirmations wait for an address, and reminders expire when the shift starts or is fully covered.
- **Reminder Skill:** The worker reads the bundled [Shift Coverage Reminder Skill](../skills/shift-coverage-reminder/SKILL.md) to render each reminder. To update the Skill's copy, edit its Markdown and run `deno run --allow-read --allow-write our_team_agent/agent/skills/shift-coverage-reminder/scripts/bundle.ts` from the repository before deploying the notification worker.
- **Delivery:** Provider acceptance is recorded as sent. The worker retries a rate-limited send up to twice with the same delivery key. Uncertain sends are flagged for review. Claims stay saved even if an email cannot be sent.

### Deployment settings

Set `RESEND_API_KEY` and `SHIFTSPACE_NOTIFICATION_EMAIL_FROM` in Supabase Edge Function Secrets. Use a sender on a domain verified in Resend. Ensure the `shiftspace-notifications` Cron job can call `send-groupme-notification`; it uses `shiftspace_notification_job_url` and `shiftspace_notification_job_key` in Vault and `SHIFTSPACE_NOTIFICATION_JOB_KEY` in Edge Function Secrets. Deploy the database migration before the updated Edge Functions, and deploy the extraction function before the GroupMe webhook.
