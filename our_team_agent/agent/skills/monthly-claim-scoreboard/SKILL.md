---
name: "monthly-claim-scoreboard"
description: "Tally accepted ShiftSpace claims and post the planet-ranked scoreboard to the designated GroupMe group when a Pacific calendar month closes."
---

# monthly-claim-scoreboard

## User inputs
The scheduled ShiftSpace job supplies the current time and the approved GroupMe destination. Supabase supplies successful claim counts for the closed Pacific calendar month and the first name and last initial from the roster.

## Procedure
1. At the start of the first day of a Pacific calendar month, select the just-completed month. Count each shift once per employee by the time the claim succeeded. Count a partial claim, and use the manager approval time for a held claim that was approved.
2. Sort by claim count descending. Break display ties by roster name and give equal counts the same rank. Show the top eight employees. Use the list below to map rank to planet.

- Planet ranks: Jupiter, Saturn, Uranus, Neptune, Earth, Venus, Mars, Mercury

3. Use the ShiftSpace month-end title and show each planet, claimant name, and total. If there were no claims, say so. If the display is capped, state how many claimants are omitted.
4. Reserve delivery for the month before posting to GroupMe. Record the result after attempting the post.

## Output
One GroupMe message titled **ShiftSpace Monthly Scoreboard**. It names the month and shows up to eight ranked claimants, or reports that nobody claimed a shift that month.

## Boundaries
Use only committed claims and the configured ShiftBot in the designated group. Include only first name, last initial, rank and count. Omit shift reasons, emails, and account IDs. Stop on an uncertain result and leave it for the builders to verify in GroupMe before attempting a resend.
