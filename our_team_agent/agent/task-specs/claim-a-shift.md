# Claim a Shift Task Specification

## Basic Information

- **Task ID:** T5
- **Task name:** Claim a Shift
- **Task type:** Act
- **Task owner:** Manager

## 1. Task Description

An employee signs in to the ShiftSpace dashboard, clicks Claim on an open shift, and enters their first name and last initial. They can cover the entire available time or select a start and end time within it. A successful claim takes only those hours off the calendar. The original shift becomes claimed when all of its hours are covered. ShiftBot posts the exact hours and who claimed them in the designated GroupMe group. Supabase checks eligibility with fixed rules.

Eligibility rules (all must be true):

- The employee is signed in and on the active employee roster. The first name and last initial entered must match the roster entry linked to that account.
- The employee is not the person who requested coverage.
- The selected hours do not overlap the employee’s scheduled work or existing claims. The Manager maintains the schedule and confirms which dates it covers.
- The selected hours are still open. Back-to-back coverage is allowed.

## 2. Inputs

### Input 1

- **Input name:** Claim Request
- **Contents and format:** Shift ID, the signed-in employee's ID, first name, last initial, and the selected hours
- **Source:** Employee, through the Claim button on the ShiftSpace dashboard

### Input 2

- **Input name:** Employee Roster and Schedule
- **Contents and format:** The `employees` and `schedule` tables in our Supabase database, kept up to date by the Manager
- **Source:** Manager

- **If a required input is missing or invalid:** Hold the claim for the Manager if roster or schedule information is missing. Keep the selected hours open. The Manager can recheck eligibility after fixing the records or decline the claim. Other invalid inputs show an error and can be flagged on the Manager dashboard.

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

If a shift is still open 24 hours before it starts, the bot posts a reminder for the Manager in the designated GroupMe group.

## 4. Planned Tools

### Tool 1

- **Tool name:** Claim-Shift
- **Input:** Claim Request, Employee Roster and Schedule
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
