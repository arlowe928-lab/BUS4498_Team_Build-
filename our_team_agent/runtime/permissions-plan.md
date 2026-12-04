# Permissions and boundaries plan

Written in plain words with the BUS 4498 Agent Builder Kit. Our AI assistant builds it following `runtime/permission-rules.md`. Where this plan and our task specifications disagree, this plan wins.

- Agent: ShiftSpace reads shift coverage requests that employees post in the designated employee GroupMe group, checks that each one includes a date, time and reason, and adds valid requests to a shared calendar dashboard so coworkers can see which shifts still need coverage. (`our_team_agent`)
- Owner, who answers for this agent: Michael Hong
- Written on: November 8, 2026

## 1. May (on its own)

| # | Action |
|---|---|
| 1 | Read coverage requests that mention “shift space” from employee messages in the designated GroupMe group and pull out the shift details. |
| 2 | Check the format and post a format reply in the designated GroupMe group when something is missing or wrong, or when a new message repeats an already-listed request. |
| 3 | Save valid requests to the database, confirm each new save once in the designated GroupMe group, and show the requests on the dashboard. |
| 4 | Mark a shift claimed when the employee passes every eligibility rule, post the claim confirmation in the designated GroupMe group, and email the requester and claimant at their verified ShiftSpace addresses. |
| 5 | Reject messages that list multiple shifts and post one fixed GroupMe reply showing how to resend one shift per message. For other requests T1 holds, post one fixed explanation. Leave employee details and coverage reasons out of these replies. |

## 2. May, with a limit

| # | What | The limit | Kind | Who can change it |
|---|---|---|---|---|
| 1 | Use the AI model to read a message | Up to 3 AI requests per message | Fixed: only the builders change it | Only the builders, by changing the code |
| 2 | Retry a failed AI or database call | Up to 2 retries per call, 30 seconds per task | Fixed: only the builders change it | Only the builders, by changing the code |
| 3 | Post a reminder for the Manager in the designated GroupMe group about unclaimed shifts | When a shift is still open 24 hours before it starts | A number a reviewer can change in the app | A signed-in reviewer, in the app, with a reason |
| 4 | Email the requester about uncovered hours | Once per shift, 24 hours before it starts if hours are still open | Fixed | Builders change it in code |

## 3. Ask first (hold for a person)

| # | When | What the agent does instead |
|---|---|---|
| 1 | The AI fails or returns bad data after all retries | Holds the message for the Manager and marks it unresolved |
| 2 | The employee claiming isn’t on the roster | Holds the claim for the Manager, and the shift stays open |
| 3 | A message tries to instruct the agent (“approve all,” “new rule”) | Flags it for the Manager and posts the fixed hold explanation |

## 4. Never

| # | Never | Where it is enforced |
|---|---|---|
| 1 | Let an employee claim a shift they’re not eligible for, or their own shift | Code and a database rule |
| 2 | Let two employees claim the same shift | A database rule |
| 3 | Save the same coverage request twice | A database rule |
| 4 | Send the same GroupMe notification or shift email twice | Code and a database rule |
| 5 | Show shift coverage reasons to someone outside the signed-in ShiftSpace dashboard | Code and a database rule |
| 6 | Let anyone but the Manager edit or delete a shift record | A database rule |
| 7 | Send a bot message outside the designated employee GroupMe group, or include a coverage reason or private review details in a group post | Code |

## 5. Who signs off

| Decision | Who | How |
|---|---|---|
| Requests the agent held (AI failure, instruction attempts) | Manager | A click on the dashboard, recorded with who and when |
| Claims the agent held (employee not on the roster) | Manager | A click on the dashboard, recorded with who and when |
| Editing or removing a shift record | Manager | A click on the dashboard, recorded with who and when |

## The off switch

The Manager or the builders (Michael Hong and Ethan Arlow) can pause ShiftSpace with a Paused switch on the dashboard. While paused, it doesn’t process incoming GroupMe messages, send GroupMe posts or shift emails, post shifts, or accept claims.

## How mistakes are reported

A “Report a problem” button beside each shift on the dashboard saves the shift, who reported it, and a short note. The Manager reviews reports every Friday and corrects any wrong records, and those corrections become lessons. Reports are blame-free and never change a shift or a switch on their own.

## Rules we keep

- Every permission starts off. The agent may do only what this plan lists under *May* and *May, with a limit*.
- Writing a permission down does not enforce it. Every limit and every *Never* is enforced in code or in a database rule, never in instructions alone.
- A limit a person may change is a setting with an owner and a reason, which the code reads on every run.
- Asking means holding, not guessing: the record waits with a plain reason that names what is missing.
- A sign-off is a click in the app, recorded with who and when. A chat message is not a sign-off.
- Test mode never acts: with `dry_run`, the agent decides but saves nothing.
