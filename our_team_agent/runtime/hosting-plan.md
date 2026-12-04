# Hosting plan

Written in plain words with the BUS 4498 Agent Builder Kit. Our AI assistant turns it into a GitHub Pages website and a Supabase backend, following `runtime/hosting-rules.md`. Where this plan and our task specifications disagree, this plan wins.

## Our project

- GitHub repository: https://github.com/arlowe928-lab/BUS4498_Team_Build-
- Our agent’s folder: `our_team_agent` (our plans are in `our_team_agent/runtime/`)
- Supabase project: https://zobxtuoinctsljnpsxij.supabase.co
- Owner of the repository and the Supabase project: Ethan Arlow
- Teammate: Ethan Arlow, a collaborator on GitHub and a Developer in the Supabase organization
- We say “I’m working on it” and “pushed” in: Our group chat. One of us works at a time.

## What our agent does

ShiftSpace reads shift coverage requests that employees post in the designated employee GroupMe group, checks that each one includes a date, time and reason, and adds valid requests to a shared calendar dashboard so coworkers can see which shifts still need coverage.

## Our tasks

Use the tasks in our task specifications: `our_team_agent/agent/workflow-of-tasks.md` and `our_team_agent/agent/task-specs/`.

## Who can see or change what

Employees can post coverage requests and see open shifts and their coverage reason categories for the current calendar month on the dashboard, but they can only claim shifts they’re eligible to work. Managers and the Shift Supervisor see all requests, handle anything the agent flags, and are the only people who can edit or remove a shift record.

## External tools and applications

| # | Tool or application | What the agent uses it for | What it does with it | Most sensitive data it touches | How it connects |
|---|---|---|---|---|---|
| 1 | GroupMe | Receives coverage requests and posts request replies, claim confirmations, and unclaimed-shift reminders | Receives and sends in the designated employee group | Internal | GroupMe bot callback to a Supabase Edge Function and the GroupMe Bot API for outgoing posts |
| 2 | Resend | Sends private claim confirmations and reminders about open coverage | Sends to the requester and claimant | Verified employee email addresses and shift times | Supabase Edge Functions call the Resend Email API |

Register the ShiftSpace bot in the designated employee group. The Supabase callback checks its configured shared secret and expected group ID, ignores bot and system messages, and processes only employee messages that mention "shift space" anywhere (any capitalization, with or without a space). Keep the callback secret and bot ID in Supabase Edge Function Secrets. Supabase sign-in still controls dashboard access.

The bot posts only to its designated group. Keep coverage reason categories on the signed-in dashboard. Private review details are visible to reviewers. Bot posts leave out coverage reasons and private review details. See the [GroupMe Bots Tutorial](https://dev.groupme.com/tutorials/bots) for how callbacks and group posts work.

## Files people upload

None.
