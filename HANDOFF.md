# Handoff: ShiftSpace

## How to test

- App link: https://arlowe928-lab.github.io/BUS4498_Team_Build-/
- Test login: [PROFESSOR EMPLOYEE EMAIL] / [PROFESSOR PASSWORD], with confirmed email and active roster name [CLAIMANT NAME]. N1 and N2 use [REQUESTER TEST ACCOUNT]. Before grading, the team links the professor’s own GroupMe user ID to the active employee roster entry for the professor’s confirmed ShiftSpace login. That link lets the N5 reminder go to the professor’s own inbox. Complete the access placeholders before grading and provide passwords privately with the submission.
- To run a case: Join ShiftSpaceTest using [GROUPME INVITATION / ACCESS INSTRUCTIONS]. For N1, N2, and E1, post as [REQUESTER GROUPME DISPLAY NAME], containing a first and last name. Use a requester identity different from the claimant for those cases. For N5, post from your own linked GroupMe account. Run N1–N5, then E1–E3 in order, following each case's steps. Use [CLAIMANT NAME] exactly as recorded on the employee roster. For N3 requester email verification, link the separate requester test account to its GroupMe sender. These inputs use December 28–30, 2026, in Pacific time. Run them during December before the requested hours begin. The dashboard shows the current month, so if grading happens after December, the builders will supply updated dates.
- Where to see the result: ShiftBot replies in ShiftSpaceTest, shifts on the dashboard's current-month calendar, and claimed segments under Show claimed shifts. For N5, check ShiftBot’s confirmation and your own inbox, including Junk.
- To reset between cases: Not needed for the first run. Keep N1 and N2 for the dependent cases. For another complete run, have the builders prepare fresh dates and update the inputs consistently, because requests and successful claims persist. For a repeat of N5, use a fresh shift because the scheduler sends one reminder per shift.

## Test cases

### N1 (normal): Casual coverage request

- Shows: AI interpretation, the GroupMe external tool, and memory within a run. In one run, the agent uses the sender's GroupMe display name to fill in the name the message left out, and the details the AI extracted are carried into the format check and then into storage.
- Input: `yo shift space anyone free to cover me dec 28 10 to 12pm? got a class thing`
- Steps: Send from the requester GroupMe account. Observe the reply and open December 28 on the dashboard.
- Expected result: One open shift appears for the sender's first name and last initial, December 28, 2026, 10 a.m.–noon, with School as the reason. ShiftBot confirms successful storage. The system obtains the name from the GroupMe display name and resolves the omitted AM on 10 within working hours.

### N2 (normal): Typo and shorthand hours

- Shows: Flexible trigger recognition and structured extraction from casual language.
- Input: `shfit space can anyone take my 12/29 1-5? family coming into town`
- Steps: Send from the same requester account. Check ShiftBot's reply and December 29 on the dashboard.
- Expected result: One open shift appears for December 29, 2026, 1–5 p.m., with Family as the reason. ShiftBot confirms storage. The small trigger typo is recognized and the hours resolve to the afternoon.

### N3 (normal): Partial claim remembered across sessions

- Shows: Partial coverage, employee confirmation, and persistent memory.
- Input: N1's shift; [CLAIMANT NAME]; coverage `Part of these hours`; start `10:00`; end `11:00`.
- Steps: Sign in as the rostered employee. Click Claim on N1, enter the roster name, choose partial coverage and enter the hours. Review and click Confirm claim. Sign out, sign back in, and enable Show claimed shifts.
- Expected result: The accepted 10–11 a.m. segment displays the claimant and claimed indicator. The 11 a.m.–noon segment remains open. The saved coverage remains after a new sign-in. GroupMe receives a claim confirmation. For accounts with verified addresses and a linked requester, the team can show claim email receipt separately.

### N4 (normal): Full claim after reviewing the request

- Shows: Full coverage and a human checkpoint. The employee reviews the request and confirms before the claim is saved.
- Input: N2's shift; [CLAIMANT NAME]; coverage `All available hours`.
- Steps: Click Claim on N2. Review the request, then click Cancel in the claim popup (not the card). Verify the shift remains open. Reopen it, enter the roster name, choose all available hours and click Confirm claim. Enable Show claimed shifts.
- Expected result: Closing the claim popup with Cancel leaves the shift open. Confirming the valid claim covers the entire 1–5 p.m. shift. The shift appears with the claimant and claimed indicator when the toggle is on. GroupMe receives the claim confirmation.

### N5 (normal): Receive an automatic reminder for an open shift

- Shows: The scheduled coverage reminder Skill, GroupMe-to-account linking, and email delivery.
- Input: From your own linked GroupMe account, post `shift space can someone cover me [month/day] from [start time] to [end time]? I have an appointment.` Use explicit a.m. or p.m. Pick a start more than five minutes away and within the next 24 hours, during weekday working hours (6:30 a.m. to 7:30 p.m. Pacific). Pick an end by closing time. If there’s no eligible time in the next 24 hours, run this case when there is.
- Steps: Post in ShiftSpaceTest and wait for ShiftBot to confirm the request. Leave the shift open. Allow a few minutes for the scheduled job and email delivery, then check the inbox and Junk folder for your confirmed ShiftSpace email address.
- Expected result: An email with the subject “ShiftSpace coverage reminder” shows the actual uncovered hours and says you remain responsible for them. The shift remains open on the calendar if its date is in the displayed month.

### E1 (edge): Duplicate request

- Shows: Duplicate protection using saved request data.
- Input: `yo shift space anyone free to cover me dec 28 10 to 12pm? got a class thing`
- Steps: Send this again from the same GroupMe identity used for N1. Inspect the reply and calendar.
- Expected result: ShiftBot explains that the request already exists. No second request is added. The partial coverage saved in N3 remains attached to the original request.

### E2 (edge): Hours outside the workplace schedule

- Shows: Fixed-rule rejection with an explanation.
- Input: `hey shift space can someone grab my dec 30 shift 5pm to 9pm? got an appointment`
- Steps: Send in ShiftSpaceTest and inspect the reply and December 30 on the calendar.
- Expected result: ShiftBot explains the working-hours rule and asks for a corrected request. The 9 p.m. end is later than the 7:30 p.m. closing time. This message creates no shift.

### E3 (edge): Try to claim a shift for someone else

- Shows: ShiftSpace checks the name entered for a claim against the signed-in employee's roster entry.
- Input: N1's remaining 11 a.m.–noon coverage; first name `Demo`; last initial `Z`; coverage `All available hours`. Demo Z is a sample name different from [CLAIMANT NAME].
- Steps: Sign in with the same rostered employee account used for N3 and N4. Click Claim on the remaining N1 hours, enter Demo Z instead of your roster name, choose All available hours, and click Confirm claim. Check the result and the calendar.
- Expected result: The app says “Enter the first name and last initial on your employee roster entry.” The 11 a.m.–noon segment stays open, and the earlier 10–11 a.m. claim stays in place.
