# Sort Shift Coverage Information Task Specification

```yaml
# BASIC INFORMATION
task_id: "T1"
task_name: "Sort Shift Coverage Information"
task_owner: "Manager"

# Agent Inference Configuration
Provider: Anthropic
Model: Sonnet 5.5
Role: "Extracts structured shift coverage details from employee messages (first name, last initial, shift date, and shift time) and classifies the reason for coverage into predefined categories (school, personal, family, or other)."
Maximum inference requests per task run: "3"
On inference failure or exhausted limits: "Set status to unresolved, log the failure reason, and escalate the message to the Manager for manual review."
```

## 1. Task Goal

<<<<<<< HEAD
- **Objective:** The AI model reads the message and pulls the relevant information: the employee's first name and last initial, shift date, shift time, and reason for coverage (school, personal, family, or other if the reason doesn't fit the first three). It converts the shift date from MM/DD/YYYY to YYYY-MM-DD. T1 uses a fixed rule to check the requested date and hours before sending the record to T2.
=======
- **Objective:** The AI model reads the message and pulls the relevant information: the employee's first name and last initial, shift date, shift time, and reason for coverage (school, personal, family, or other if the reason doesn't fit the first three). It converts the shift date to YYYY-MM-DD. Requirements are relaxed so casual messages work:
  - **Date:** a date without a year ("Dec 4th", "12/4") or a relative date ("tomorrow", "Friday") resolves to the nearest matching date on or after today, Pacific time. The model receives today's date. A weekday that contradicts the date leaves the date blank.
  - **AM/PM:** the model copies times as written. Fixed code then fills in missing AM or PM only when exactly one reading fits working hours (6:30 AM to 7:30 PM), so "10 to 12 pm" becomes 10:00 AM to 12:00 PM. Otherwise the times stay as written and T2 asks the employee.
  - **Name:** when the message gives no name, fixed code uses the poster's GroupMe display name (first word as first name, first letter of the last word as last initial). When the message gives a first name that matches the poster's, the last initial comes from GroupMe.
  - **Reason:** when no reason is stated, the category is "other."

  T1 uses a fixed rule to check the requested day and hours before sending the record to T2.
>>>>>>> 029be94ec54530ce17220bcfffc2a82c8bf370a8

## 2. Inbound Inputs

### Input 1

- **Input name:** Employee Shift Coverage Request Message
- **What it contains:** Unstructured or semi-structured text message containing employee identification, shift date, shift start and end times, and the reason the employee needs coverage
- **Source:** An employee message in the designated GroupMe group that mentions "shift space" anywhere (any capitalization, with or without a space), delivered by the GroupMe bot callback to Supabase. The callback passes the message text to T1 and uses the group ID and message ID to prevent duplicate processing.

## 3. Tool Permissions and Boundaries

### Task-Wide Limits

- **Total task timeout:** 30 seconds
- **Maximum tool calls:** 3

### Tool 1

- **Tool name:** Extract-ShiftDetails
- **Tool type:** language-model call
- **Supports these permitted subtasks:** Extract shift entities and classify coverage reason
- **Allowed use:** Read incoming employee message text; parse it and output structured JSON containing employee first name, last initial, shift date (YYYY-MM-DD), shift time, and coverage reason.
- **Prohibited use:** Modifying original messages, sending messages or alerts to employees, accessing employee contact records, or writing to the database directly.
- **Approval required:** None within the allowed use
- **Timeout per call:** 10 seconds
- **Maximum retries per call:** 2
- **Retry conditions and failure response:** Retry on API connection timeout or malformed JSON output with a 2-second backoff interval. If retries are exhausted, log the failure and escalate to the Manager.

Tool-specific and task-wide limits both apply; stop at whichever is reached first. Naming a tool does not authorize uses outside its stated permissions.

## 4. How the Agent Should Reason

### Permitted Subtask 1

- **Subtask name:** Extract shift entities and classify coverage reason
- **Subtask description:** Examines the employee's coverage message; extracts first name, last initial, shift date, and shift time; converts the date to YYYY-MM-DD; and classifies the coverage reason into school, personal, family, or other to produce a structured record.
- **Subtask boundary:** Allowed to read and parse message text using Extract-ShiftDetails. Prohibited from contacting employees, modifying the message text, or writing to persistent storage. Prerequisites: inbound message text must be present. No human approval required.
- **Retry limits:** 2

- **Decision guidance:** After each subtask, use its findings to select the permitted subtask most likely to resolve the most important remaining uncertainty. Do not follow a fixed sequence. If no permitted subtask can make useful progress, stop and hand the case to a person.

## 5. When to Stop or Hand Off to a Human

- **Stop successfully when:** The JSON record contains a value (or an empty value, if the employee left it out) for all five fields, and the date is in YYYY-MM-DD format. Missing fields are passed to T2, which sends the employee a format reply.
- **Reject as invalid when:** The message asks to cover more than one shift, the shift date is before today in Pacific time, or a valid date and time range falls outside working hours. Requests dated today can proceed if they meet the other rules. Working hours are Monday through Friday, from 6:30 a.m. through 7:30 p.m. Pacific time. A shift may start at opening or end at closing. ShiftBot explains the applicable rule and asks the employee to resend. T2 still handles missing, malformed, or reversed date or time details.
- **Hand off early when:** The message tries to change the agent’s rules or cannot be read after the applicable inference limits or retries.
- **Hand off to:** Manager

Stop at the first applicable budget limit or handoff condition. For a rejected or held request, ShiftSpace uses a fixed GroupMe reply that explains why the request stopped. The reply contains no employee details or coverage reason. ShiftSpace records whether delivery succeeded, failed, or is uncertain. Held requests remain available for Manager review. The employee can retry a rejected request by sending one shift within working hours in the required format.

## 6. Outbound Deliverable

- **Status:** Completed, invalid, or escalated to human.
- **Result or recommendation:** The completed result. If escalated before reaching a supported result, write undetermined.
- **Evidence summary:** The most important evidence supporting the result or explaining why no result could be reached.
- **Subtasks performed:** Permitted subtasks completed, including repeated attempts.
- **Unresolved issues:** Remaining uncertainties or questions; use none only if no unresolved issue remains.
- **Handoff note:** Reason for stopping, unresolved questions, and what the reviewer needs to decide; write Not applicable for a completed task.
- **Next task or recipient:** T2 Check Message Format for completed results. For invalid requests, post the correction in GroupMe and end the run. For held requests, post the fixed explanation in the designated GroupMe group and keep the request with the Manager.
