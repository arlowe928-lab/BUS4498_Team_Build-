# Workflow of Tasks

## 1. Workflow Goal

This workflow supports the goal in our completed [team charter](https://github.com/arlowe928-lab/BUS4498_Team_Build-/blob/main/README.md). The workflow coordinates Sort Shift Coverage Information, Check Message Format, Move Information to Database, Move Information from Database to Dashboard, and Claim a Shift. Its intended result is: every valid coverage request posted in the designated GroupMe group shows up as an open shift on the ShiftSpace dashboard, and an eligible employee claims it.

## 2. Workflow Trigger

An employee posts in the designated GroupMe group. For example: `ShiftSpace: Jamie L. needs coverage on 12/10/2026 from 8:00 am to 12:00 pm for school.`

## 3. Completion Condition at Runtime

Claimed hours leave the list of open hours on the dashboard. ShiftBot posts a confirmation in the designated GroupMe group, and ShiftSpace emails the requester and claimant separately.

## 4. General Workflow

The GroupMe bot sends new group messages to a Supabase callback. It starts the workflow for a new employee message from the designated group that mentions "shift space" anywhere, in any capitalization and with or without a space (for example `ShiftSpace:` or `yo shift space`).

T1 · Sort Shift Coverage Information: The AI model reads the message and pulls the employee's first name and last initial, shift date, shift time, and reason for coverage (school, personal, family, or other). It converts the date to YYYY-MM-DD.

T1 routes completed results to T2 · Check Message Format, where ShiftSpace checks every field against the format rules. If a message lists multiple shifts, T1 marks it invalid and ShiftBot shows the employee how to resend one shift per message. If the shift date is before today in Pacific time, T1 marks it invalid and ShiftBot asks the employee to resend with today’s date or a future date. If a request falls on a weekend or outside 6:30 a.m.–7:30 p.m. Pacific time on a weekday, T1 marks it invalid and ShiftBot asks the employee to resend it within working hours. If T1 holds the request for another reason, ShiftBot posts a brief explanation and the request stays with the Manager for review.

T2 routes to D1 · Message Correctly Formatted?

- If yes, D1 routes to T3 · Move Information to Database, where ShiftSpace saves the request to the `shift_requests` table in our Supabase (PostgreSQL) database with the status "open." T3 routes to T4 · Move Information from Database to Dashboard, where the shift appears on the dashboard page in the ShiftSpace app.
- If no, D1 routes to STOP1 · Formatting Error. The bot posts a format reply in the designated GroupMe group naming the fields to fix. This run ends. When the employee resends the request, a new run starts at T1.

T4 routes to T5 · Claim a Shift. An employee signs in to the dashboard and clicks Claim on an open shift. D2 · Employee Eligible? checks the eligibility rules in the T5 specification.

- If yes, ShiftSpace saves the claimed hours. ShiftBot posts a confirmation in the designated GroupMe group, and ShiftSpace emails the requester and claimant separately. The workflow routes to END · Complete Workflow.
- If no, D2 routes to STOP2 · Not Eligible. The dashboard tells the employee why they can't claim the shift, and the shift stays open for others.

## 5. Exception Handling

- If any task fails after its retries, ShiftSpace flags the record on the Manager dashboard. If a GroupMe post or an email cannot be confirmed, the dashboard shows its delivery status. No task retries forever or skips ahead.
- If coverage remains open 24 hours before the shift starts, ShiftSpace emails the requester. The Manager continues to receive GroupMe reminders based on the dashboard setting.
- Only the Manager can edit or remove a shift record.

## 6. Workflow Diagram

```mermaid
flowchart TD
    START(["Employee posts a request mentioning 'shift space' in GroupMe"])
    T1["T1: Sort Shift Coverage Information"]
    T2["T2: Check Message Format"]
    D1{"Message Correctly Formatted?"}
    T3["T3: Move Information to Database"]
    T4["T4: Move Information from Database to Dashboard"]
    T5["T5: Claim a Shift"]
    D2{"Employee Eligible?"}
    END(["Complete Workflow: shift claimed"])
    STOP1(["Formatting Error: reply sent, employee resends"])
    STOP2(["Not Eligible: shift stays open"])
    START --> T1
    T1 -->|"Details extracted"| T2
    T1 -->|"Multiple shifts"| INVALID1(["Reject and show how to resend one shift per message"])
    T1 -->|"Outside working hours"| INVALID2(["Reject and explain weekday hours"])
    T1 -->|"Past date"| INVALID3(["Reject and ask for today or a future date"])
    T1 -->|"Held"| HOLD1(["Reply with reason and hold for Manager review"])
    T2 --> D1
    D1 -->|"Yes"| T3
    D1 -->|"No"| STOP1
    T3 --> T4
    T4 --> T5
    T5 --> D2
    D2 -->|"Yes"| END
    D2 -->|"No"| STOP2
```

## 7. Monthly claim scoreboard

On the first scheduled run after the Pacific calendar month closes, the notification job uses the [Monthly Claim Scoreboard Skill](skills/monthly-claim-scoreboard/SKILL.md) to rank claims from the previous month. ShiftBot posts one scoreboard in the designated GroupMe group. The delivery record prevents repeat posts and records whether GroupMe confirmed the request.

The existing notification cron job drives this run. Deploy the scoreboard migration before redeploying `send-groupme-notification`. If the Skill changes, run `deno run --allow-read --allow-write our_team_agent/agent/skills/monthly-claim-scoreboard/scripts/bundle.ts` from the checkout to rebuild the Markdown bundled with the function.


## 8. Skill demos

The designated presenter signs in and uses **Skill demos** at the top of the dashboard. **Post scoreboard to ShiftSpaceTest** uses the current Pacific month’s saved claims and labels the GroupMe post as a month-to-date preview. **Email a test reminder** sends the same reminder wording with sample hours to the configured Gmail inbox. The demo uses its own send limit and leaves scheduled delivery records and shifts intact.

To enable the buttons, apply the demo reservation migration, deploy `demo-skills`, and set `SHIFTSPACE_DEMO_PRESENTER_EMAIL` to the presenter’s verified ShiftSpace sign-in, `SHIFTSPACE_DEMO_RECIPIENT_EMAIL` to the demo inbox, and `SHIFTSPACE_DEMO_GROUP_ID` to the ShiftSpaceTest group ID. The bot must belong to that group, and it must match `GROUPME_GROUP_ID`. The demo also uses the existing ShiftBot and Resend credentials.
