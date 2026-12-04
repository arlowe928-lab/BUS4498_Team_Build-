# Check Message Format Task Specification

## Basic Information

- **Task ID:** T2
- **Task name:** Check Message Format
- **Task type:** Verify
- **Task owner:** Manager

## 1. Task Description

ShiftSpace checks whether the shift date, shift time, and reason for coverage follow the required format. This check uses fixed rules in code, not the AI model, so the same message always gets the same result.

Format rules:

- First name and last initial are present.
- Shift date is a real date in YYYY-MM-DD format and is not in the past.
- Shift time has a start and an end time, and the end time is after the start time.
- Reason is one of: school, personal, family, or other.

These rules check the record after T1 has filled in what it can (year, AM or PM, name from GroupMe, and "other" for a missing reason), so most casual messages pass. When a field still fails, the reply names it and shows a casual example: `shift space, can someone cover me Friday 12/4 from 10 to 12pm for school?`

## 2. Inputs

### Input 1

- **Input name:** Structured Shift Coverage Data
- **Contents and format:** JSON object containing extracted fields: employee first name (string), employee last initial (single character), shift date (YYYY-MM-DD), shift time (start and end time), and coverage reason category (school, personal, family, or other)
- **Source:** T1 Sort Shift Coverage Information

- **If a required input is missing or invalid:** Post a reply in the designated GroupMe group listing the fields to fix and showing the correct format, with no coverage reason or private details (STOP1). The run ends, and the employee's resent message starts a new run at T1.

## 3. Outputs

### Output 1

- **Output name:** Verified Shift Coverage Record
- **Contents and format:** Validated JSON object containing confirmed shift details (employee first name, last initial, shift date, shift start and end time, and coverage category) paired with a validation status flag (isValid: true) and verification timestamp.
- **Next task or recipient:** T3 Move Information to Database
- **Complete when:** All required fields meet the format rules and the validation result is confirmed as valid.

### Output 2

- **Output name:** Format Error Reply
- **Contents and format:** GroupMe group post for the employee listing each field that failed and the correct format.
- **Next task or recipient:** Employee (STOP1)
- **Complete when:** The reply is posted in the designated GroupMe group.

## 4. Planned Tools

### Tool 1

- **Tool name:** Validate-ShiftRecord
- **Input:** Structured Shift Coverage Data from T1
- **Output:** isValid (true or false) and a list of the fields that failed
- **Implementation Route:** Code function (Supabase Edge Function)
- **Integration approach:** Called directly by the workflow after T1
- **Role in this task:** Applies the format rules above to every field
- **Task timeout:** 5 seconds
- **Maximum retries:** 1
- **Retry only when:** The function call times out
- **On timeout, exhausted retries, or an error that cannot be retried:** Log the failure and flag the issue on the Manager dashboard.

### Tool 2

- **Tool name:** Send-GroupMeReply
- **Input:** Format Error Reply text
- **Output:** Message posted in the designated GroupMe group
- **Implementation Route:** GroupMe Bot API (`POST /bots/post`)
- **Integration approach:** GroupMe bot ID stored in Supabase Edge Function Secrets
- **Role in this task:** Tells the employee how to fix their request
- **Task timeout:** 10 seconds
- **Maximum retries:** 2
- **Retry only when:** GroupMe returns a temporary error that confirms the post was rejected. If delivery is uncertain, record the status for the Manager to check before resending.
- **On timeout, exhausted retries, or an error that cannot be retried:** Log the failure and flag the issue on the Manager dashboard.
