# Handoff: ShiftSpace

## How to test

- App link: https://arlowe928-lab.github.io/BUS4498_Team_Build-/
- Test login: [PROFESSOR EMPLOYEE EMAIL] / [PROFESSOR PASSWORD], with confirmed email and active roster name [CLAIMANT NAME]. Additional accounts for the cases are [REQUESTER TEST ACCOUNT], [AUTHORIZED PRESENTER LOGIN] for N5, [PROFESSOR MANAGER EMAIL] / [MANAGER PASSWORD] and [UNROSTERED TEST EMAIL] / [UNROSTERED PASSWORD] for E3. Prepare the unrostered account with confirmed email and employee dashboard access, without an employee roster entry. Complete the access placeholders before grading and provide passwords privately with the submission.
- To run a case: Join ShiftSpaceTest using [GROUPME INVITATION / ACCESS INSTRUCTIONS]. Post as [REQUESTER GROUPME DISPLAY NAME], containing a first and last name. Use a requester identity different from the claimant. Run N1–N5, then E1–E3 in order, following each case's steps. Use [CLAIMANT NAME] exactly as recorded on the employee roster. Link the requester test account to its GroupMe sender for requester email tests. These inputs use December 28–30, 2026, in Pacific time. Run them during December before the requested hours begin. For later grading, update all dependent inputs to future weekdays in the displayed calendar month. The complete sequence still needs a rehearsal with the professor test accounts.
- Where to see the result: ShiftBot replies in ShiftSpaceTest, shifts on the dashboard's current-month calendar, claimed segments under Show claimed shifts, and manager holds under Dashboard issues. Check email delivery through [TEST INBOX ACCESS / DELIVERY VIEW], including Spam/Junk. N5 requires access to the configured presenter account and demo inbox.
- To reset between cases: Not needed for the first run. Keep N1 and N2 for the dependent cases. For another complete run, have the builders prepare fresh dates and update the inputs consistently, because requests and successful claims persist. Wait at least one minute before repeating the same Skill demo button.

## Test cases

### N1 (normal): Casual coverage request

- Shows: AI interpretation, GroupMe integration, and extraction details carried through validation and storage in one run. This saved intermediate state is the proposed evidence for within-run memory and needs confirmation against the course requirement.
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
- Expected result: The accepted 10–11 a.m. segment displays the claimant and claimed indicator. The 11 a.m.–noon segment remains open. The saved coverage remains after a new sign-in. GroupMe receives a claim confirmation. Claim emails are observable for accounts whose verified addresses and requester linkage have been prepared.

### N4 (normal): Full claim after reviewing the request

- Shows: Full coverage and deliberate user confirmation before committing the claim.
- Input: N2's shift; [CLAIMANT NAME]; coverage `All available hours`.
- Steps: Open Claim for N2. Review the request and click Cancel once. Verify it remains open. Reopen it, enter the roster name, choose all available hours and click Confirm claim. Enable Show claimed shifts.
- Expected result: Cancelling the dialog leaves the shift open. Confirming the valid claim covers the entire 1–5 p.m. shift. The shift appears with the claimant and claimed indicator when the toggle is on. GroupMe receives the claim confirmation.

### N5 (normal): Run both recurring Skills through the demo controls

- Shows: Skill execution, stored claims reused for a scoreboard, GroupMe delivery, and Resend email delivery.
- Input: The buttons `Post scoreboard to ShiftSpaceTest` and `Email a test reminder` under Skill demos.
- Steps: Sign in with [AUTHORIZED PRESENTER LOGIN]. Click the scoreboard button and inspect ShiftSpaceTest. Click the reminder button and inspect the configured test inbox.
- Expected result: GroupMe receives a message marked as a month-to-date demo preview. Successful claims from N3 and N4 contribute two distinct shifts to the claimant's total. Existing claims may raise that total or change the rank. Rankings use Jupiter, Saturn, Uranus, Neptune, Earth, Venus, Mars and Mercury. The inbox receives a demo reminder with sample 2–4 p.m. coverage hours and a statement that the requester remains responsible for uncovered hours. The dashboard reports delivery results. This tests the manual Skill demo paths. Scheduled 24-hour reminder selection and month-end timing require separate verification.

### E1 (edge): Duplicate request

- Shows: Duplicate protection using saved request data.
- Input: `yo shift space anyone free to cover me dec 28 10 to 12pm? got a class thing`
- Steps: Send this again from the same GroupMe identity used for N1. Inspect the reply and calendar.
- Expected result: ShiftBot explains that the request already exists. No second request is added. The partial coverage saved in N3 remains attached to the original request.

### E2 (edge): Hours outside the workplace schedule

- Shows: Fixed-rule rejection with an explanation.
- Input: `hey shift space can someone grab my dec 30 shift 5-9pm? got an appointment`
- Steps: Send in ShiftSpaceTest and inspect the reply and December 30 on the calendar.
- Expected result: ShiftBot explains the working-hours rule and asks for a corrected request. The 9 p.m. end is later than the 7:30 p.m. closing time. This message creates no shift.

### E3 (edge): Human review of a claim without a roster entry

- Shows: A held action, a visible explanation, and a manager decision. Confirm this checkpoint meets the course requirement before submission, since routine bot replies and configured notifications are automatic.
- Input: N1's remaining 11 a.m.–noon coverage; first name `Demo`; last initial `Z`; coverage `All available hours`.
- Steps: Sign in using [UNROSTERED TEST EMAIL]. Attempt the claim with these inputs. Then sign in as [PROFESSOR MANAGER EMAIL]. Open Dashboard issues and locate Claims on hold. Review the displayed name, hours, shift reference and Roster entry needed reason. Click Decline.
- Expected result: The unrostered account receives a held-claim result and the hours remain open. The manager sees why the claim is held and can decline it. Declining resolves that attempt without assigning coverage. The account and manager access must be prepared before this case can be independently verified.
