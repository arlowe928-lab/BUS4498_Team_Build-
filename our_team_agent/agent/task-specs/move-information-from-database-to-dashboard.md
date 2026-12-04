# Move Information from Database to Dashboard Task Specification

## Basic Information

- **Task ID:** T4
- **Task name:** Move Information from Database to Dashboard
- **Task type:** Act
- **Task owner:** Manager

## 1. Task Description

ShiftSpace shows open shifts on the dashboard calendar for the current calendar month in Pacific time. The calendar switches to the new month on the first day of that month. Valid requests for future months are saved by T3 and appear when their month begins if the shifts are still open. Signed-in employees can see each shift’s coverage reason category. The Show claimed shifts toggle also displays covered hours from the same month, including coverage for part of a shift. The dashboard reads these records from Supabase across sign-ins and marks them with a Claimed badge and checkmark. Each claimed card lists the first name and last initial of the employees who accepted the hours shown. A partially covered shift shows its claimed and available hours separately when the toggle is on.

## 2. Inputs

### Input 1

- **Input name:** Stored Shift Coverage Record
- **Contents and format:** Database record containing shift ID, employee first name, last initial, shift date, start and end time, coverage reason, status, and created timestamp.
- **Source:** T3 Move Information to Database

- **If a required input is missing or invalid:** Log the failure, flag the issue on the Manager dashboard, and leave the record off the dashboard until it is fixed.

## 3. Outputs

### Output 1

- **Output name:** Open Shift on Dashboard
- **Contents and format:** Calendar entry on the ShiftSpace dashboard page showing shift date, start and end time, the requesting employee's first name and last initial, the coverage reason category, an "Open" status tag, and a Claim button.
- **Next task or recipient:** T5 Claim a Shift (employees viewing the dashboard)
- **Complete when:** The dashboard displays the shift as open.

## 4. Planned Tools

### Tool 1

- **Tool name:** Dashboard Page
- **Input:** Current-month rows in `shift_requests` with status "open" and, when requested, status "claimed". Open rows use the saved claim records to show the hours still available.
- **Output:** Calendar view of open shifts and, when the toggle is on, covered hours without a Claim button.
- **Implementation Route:** A page in the ShiftSpace web app that reads from our Supabase database
- **Integration approach:** The Supabase Edge Function verifies the caller’s sign-in and ShiftSpace access before returning the open shifts, including their coverage reason category.
- **Role in this task:** Displays open shifts and updates when a shift is added or claimed
- **Task timeout:** 10 seconds to load
- **Maximum retries:** 2
- **Retry only when:** The database read times out
- **On timeout, exhausted retries, or an error that cannot be retried:** Show an error message on the page and flag the issue on the Manager dashboard.
