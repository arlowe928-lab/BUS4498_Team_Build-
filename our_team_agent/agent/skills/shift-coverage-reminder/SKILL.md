---
name: "shift-coverage-reminder"
description: "Send the requester a private ShiftSpace email when their shift starts within 24 hours and still needs coverage."
---

# shift-coverage-reminder

## User inputs
The scheduled notification job supplies the run timing. Supabase supplies the shift's date, its remaining open hours in Pacific time, and the verified email on the linked requester's ShiftSpace account.

## Procedure
1. Use the existing Supabase reminder queue to find open shifts with a start time later than now and no more than 24 hours away.
2. Before sending, use the database reservation to confirm the shift still needs coverage and resolve the verified requester email. List only the time that remains open, including separate blocks after a partial claim.
3. Build the email with the greeting, the database's date and open hours, the responsibility reminder, then the sign-off and ShiftSpace footer. Send through the shared Resend sender and record its delivery result.

## Output
One private coverage reminder per shift, addressed to the requester. The scheduled worker reads this copy for each reminder it renders.

- Greeting: Hi there! 🌙 Here's a quick reminder as your shift gets closer.
- Responsibility: You are still responsible for working any hours of your shift that remain uncovered.
- Sign-off: Thanks for keeping your team in the loop. ✨

## Boundaries
Leave pending reminders for unlinked or unverified requesters for manager review. Let pending reminders expire when the shift is fully covered or starts. Keep coverage reasons out of the email. Use the existing delivery key when retrying a rate-limited send, and leave uncertain deliveries for review. The manager's GroupMe reminder follows its own setting.
