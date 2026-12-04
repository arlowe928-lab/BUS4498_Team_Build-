# BUS4498_Team_Build-
# About the Agentic System

**BUS 4498 Team Build**

> **Problem to be solved**: Employees at the Transportation and Parking Center often need to find someone to cover their shifts, but relying on a group chat can make it difficult to keep track of who needs coverage, which shifts are still open, and who has agreed to take them. Important messages can get buried in the conversation, leading to confusion and missed shifts. Managers also have to manually keep track of coverage requests and updates.

This project aims to create a web app that uses AI to identify shift coverage requests posted in the employee GroupMe group chat (any message that mentions "shift space", in any capitalization and even with small typos, such as "yo shift space can someone cover me friday 10 to 12") and automatically add them to a dashboard in the ShiftSpace app. Employees can then view available shifts, claim shifts they are eligible to work, and see updated coverage information in one place. The ShiftSpace bot posts explanations when requests are rejected or held, format replies, and claim confirmations in the designated employee GroupMe group. It also posts a reminder for the Manager if a shift is still open 24 hours before it starts. Signed-in employees can see coverage reason categories on shift cards. This would make the shift coverage process more organized, reduce communication issues, and save managers time.


## Project Tools

- **GroupMe** receives coverage requests and carries bot replies, confirmations, and reminders in the designated work group.
- **GitHub** holds the project files, and GitHub Pages hosts the planned employee dashboard.
- **Supabase** handles sign-in, stores shifts and eligibility data, and runs the backend, including the GroupMe integration.

## Team Charter

### Team Name

The PROS 

### Team Members
Michael Hong &
Ethan Arlow

### System Name
ShiftSpace

### System Goal
For employees and managers, make shift coverage more organized and efficient, measured by the percentage of coverage requests successfully filled, moving from the current baseline of 50% to 90%, without allowing employees to claim shifts they are not eligible or scheduled to cover.

### Who Is Better Off When This Works?

Employees and managers will be better off because shift coverage will be easier to request, find, and track.
