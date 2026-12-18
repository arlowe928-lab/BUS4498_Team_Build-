# Handoff: ShiftSpace

## How to test

- App link: [Open the ShiftSpace dashboard](https://arlowe928-lab.github.io/BUS4498_Team_Build-/).
- Test login: Sign in with your Nicole Wu ShiftSpace credentials, supplied privately. For a valid claim, enter `Nicole` as First name and `W` as Last initial. Post your own requests from GroupMe. For the claim tests, use the two sample requests from other employees identified in N3 and N4.
- To run a case: Open [ShiftSpaceTest in GroupMe](https://web.groupme.com/chats/group/118986459) with the account you used to accept the invitation. Use your first and last name as your GroupMe display name so ShiftBot can fill in the name omitted from N1. Run N1 through N5, then E1 through E3. All times are Pacific.
- Where to see the result: Look for ShiftBot’s reply in the chat and the shift under its date on the dashboard. Turn on **Show claimed shifts** to see who claimed each segment. **If a ShiftSpace email is missing from your inbox, check your spam folder (called Junk Email in Outlook).**
- To reset between cases: Keep the first two requests in place throughout the run. E1 repeats N1. E3 uses the hour left open in N3. The two sample requests used for N3 and N4 must be open at the start of a full run. To repeat the sequence, or if the December 28–30 examples have passed, pick three unused future weekdays in the calendar’s displayed month. Substitute those dates in N1, N2, and E2, keep the hours as written, and resend your exact N1 message for E1. For a repeat of N3, N4, and E3, use fresh sample requests from other employees with the same hours. Choose a separate shift within the next 24 hours for N5.

## Test cases

### N1 (normal): Casual coverage request

- Shows: AI interpretation, the GroupMe external tool, and memory within a run. In one run, the agent uses the sender's GroupMe display name to fill in the name the message left out, and the details the AI extracted are carried into the format check and then into storage.
- Input: `yo shift space anyone free to cover me dec 28 10 to 12pm? got a class thing`
- Steps: Post in ShiftSpaceTest from your own GroupMe account. Observe the reply and open December 28 on the dashboard.
- Expected result: One open shift appears for the sender's first name and last initial, December 28, 2026, 10 a.m.–noon, with School as the reason. ShiftBot confirms successful storage. The system obtains the name from the GroupMe display name and resolves the omitted AM on 10 within working hours.

### N2 (normal): Typo and shorthand hours

- Shows: Flexible trigger recognition and structured extraction from casual language.
- Input: `shfit space can anyone take my 12/29 1-5? family coming into town`
- Steps: Post from the same GroupMe account as N1. Check ShiftBot's reply and December 29 on the dashboard.
- Expected result: One open shift appears for December 29, 2026, 1–5 p.m., with Family as the reason. ShiftBot confirms storage. The small trigger typo is recognized and the hours resolve to the afternoon.

### N3 (normal): Partial claim remembered across sessions

- Shows: Partial coverage, employee confirmation, and persistent memory.
- Input: Sample request from Avery T, December 28, 10 a.m.–noon; roster name Nicole W; coverage `Part of these hours`; start `10:00`; end `11:00`.
- Steps: Sign in as Nicole Wu. On December 28, click Claim on Avery T’s request, enter the roster name, choose partial coverage and enter the hours. Review and click Confirm claim. Sign out, sign back in with the same claimant login, and enable Show claimed shifts.
- Expected result: The accepted 10–11 a.m. segment displays the claimant and claimed indicator. The 11 a.m.–noon segment remains open. The saved coverage remains after a new sign-in. GroupMe receives a claim confirmation. As the claimant, look in Outlook for “ShiftSpace coverage confirmation.”

### N4 (normal): Full claim after reviewing the request

- Shows: Full coverage and a human checkpoint. The employee reviews the request and confirms before the claim is saved.
- Input: Sample request from Riley T, December 29, 1–5 p.m.; roster name Nicole W; coverage `All available hours`.
- Steps: On December 29, click Claim on Riley T’s request. Review the request, then click Cancel in the claim popup (not the card). Verify the shift remains open. Reopen it, enter the roster name, choose all available hours and click Confirm claim. Enable Show claimed shifts.
- Expected result: Closing the claim popup with Cancel leaves the shift open. Confirming the valid claim covers the entire 1–5 p.m. shift. The shift appears with the claimant and claimed indicator when the toggle is on. GroupMe receives the claim confirmation.

### N5 (normal): Post the scoreboard and receive a scheduled shift reminder

- Shows: The monthly scoreboard uses saved claims, and the scheduled reminder emails the requester about hours that still need coverage.
- Input: Use **Post scoreboard to ShiftSpaceTest** on the dashboard. For the reminder, choose one message below based on the current **Pacific time** and paste it from your own account in ShiftSpaceTest.
  - Monday through Friday, before 5:55 p.m.: `shift space can someone cover me today from 6 pm to 7 pm? I have an appointment.`
  - Sunday through Thursday, from 9 a.m. onward: `shift space can someone cover me tomorrow from 9 am to 10 am? I have an appointment.`
- Steps: After N3 and N4, open **Skill demos**, click **Post scoreboard to ShiftSpaceTest**, and check the group chat for the preview. Send one eligible reminder request and wait for ShiftBot to confirm the date and hours. Leave that shift open. The scheduler checks every minute for open shifts starting within 24 hours. Allow a few minutes for delivery, then check Outlook, including Junk. If neither example fits the current time, run the scoreboard now and use the reminder example during its next listed window.
- Expected result: ShiftSpaceTest receives a month-to-date scoreboard preview. The two distinct shifts claimed in N3 and N4 count toward Nicole W’s total. Outlook receives “ShiftSpace coverage reminder” with the actual uncovered hours and a reminder that you remain responsible for them.

### E1 (edge): Duplicate request

- Shows: Duplicate protection using saved request data.
- Input: `yo shift space anyone free to cover me dec 28 10 to 12pm? got a class thing`
- Steps: Resend the exact message you used in N1, including any date substitution, from the same GroupMe account. Inspect the reply and calendar.
- Expected result: ShiftBot explains that the request already exists. No second request is added. The original N1 request remains on the calendar.

### E2 (edge): Hours outside the workplace schedule

- Shows: Fixed-rule rejection with an explanation.
- Input: `hey shift space can someone grab my dec 30 shift 5pm to 9pm? got an appointment`
- Steps: Send in ShiftSpaceTest and inspect the reply and December 30 on the calendar.
- Expected result: ShiftBot explains the working-hours rule and asks for a corrected request. The 9 p.m. end is later than the 7:30 p.m. closing time. This message creates no shift.

### E3 (edge): Try to claim a shift for someone else

- Shows: ShiftSpace checks the name entered for a claim against the signed-in employee's roster entry.
- Input: Avery T’s remaining 11 a.m.–noon coverage from N3; first name `Demo`; last initial `Z`; coverage `All available hours`. Nicole W is the roster name for the signed-in account.
- Steps: Sign in with the same rostered employee account used for N3 and N4. Click Claim on Avery T’s remaining hour, enter `Demo` in First name and `Z` in Last initial, choose All available hours, and click Confirm claim. Check the result and the calendar.
- Expected result: The app says “Enter the first name and last initial on your employee roster entry.” The 11 a.m.–noon segment stays open, and the earlier 10–11 a.m. claim stays in place.
