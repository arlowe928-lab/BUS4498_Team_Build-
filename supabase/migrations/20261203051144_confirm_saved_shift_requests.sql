-- Existing stored requests keep their original notification state.
alter table public.shift_storage_results
    drop constraint shift_storage_results_check,
    add constraint shift_storage_results_check check (
        (status = 'stored' and shift_id is not null
            and ((reply_status in ('not_required', 'pending', 'sent') and failure_reason is null)
                or (reply_status in ('uncertain', 'failed') and failure_reason is not null)))
        or (status = 'duplicate' and shift_id is not null and reply_status <> 'not_required')
        or (status in ('rejected', 'failed') and shift_id is null
            and reply_status = 'not_required' and failure_reason is not null)
    );

create or replace function public.store_verified_shift(p_group_id text, p_message_id text)
returns table (storage_status text, stored_shift_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    verified boolean;
    details jsonb;
    existing public.shift_storage_results%rowtype;
    employee_first text;
    employee_initial text;
    request_date date;
    request_start time;
    id uuid;
    result_status text := 'rejected';
begin
    -- Serialize replays of the same message before checking for an existing outcome.
    select checks.is_valid, checks.verified_record into verified, details
    from public.shift_format_checks as checks
    where checks.group_id = p_group_id and checks.message_id = p_message_id
    for update;

    if not found then
        return query select 'source_missing'::text, null::uuid;
        return;
    end if;

    select results.* into existing
    from public.shift_storage_results as results
    where results.group_id = p_group_id and results.message_id = p_message_id;

    if found then
        return query select existing.status, existing.shift_id;
        return;
    end if;

    if verified is true
        and details -> 'isValid' = 'true'::jsonb
        and jsonb_typeof(details -> 'first_name') = 'string'
        and jsonb_typeof(details -> 'last_initial') = 'string'
        and details ->> 'shift_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and details ->> 'start_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and details ->> 'end_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    then
        begin
            employee_first := btrim(details ->> 'first_name');
            employee_initial := btrim(details ->> 'last_initial');
            request_date := (details ->> 'shift_date')::date;
            request_start := (details ->> 'start_time')::time;

            -- Check before INSERT because ON CONFLICT can skip constraints on a duplicate.
            if employee_first <> '' and char_length(employee_initial) = 1
                and (details ->> 'end_time')::time > request_start
                and details ->> 'coverage_reason' in ('school', 'personal', 'family', 'other')
            then
                insert into public.shift_requests as shifts
                    (first_name, last_initial, shift_date, start_time, end_time, coverage_reason)
                values (employee_first, employee_initial, request_date, request_start,
                    (details ->> 'end_time')::time, details ->> 'coverage_reason')
                on conflict (lower(first_name), lower(last_initial), shift_date, start_time) do nothing
                returning shifts.shift_id into id;

                if found then
                    result_status := 'stored';
                else
                    select shifts.shift_id into strict id
                    from public.shift_requests as shifts
                    where lower(shifts.first_name) = lower(employee_first)
                        and lower(shifts.last_initial) = lower(employee_initial)
                        and shifts.shift_date = request_date and shifts.start_time = request_start;
                    result_status := 'duplicate';
                end if;
            end if;
        exception
            when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow then
                id := null;
                result_status := 'rejected';
        end;
    end if;

    insert into public.shift_storage_results
        (group_id, message_id, status, shift_id, reply_status, failure_reason)
    values (p_group_id, p_message_id, result_status, id,
        case when result_status in ('stored', 'duplicate') then 'pending' else 'not_required' end,
        case when result_status = 'rejected' then 'invalid_verified_record' end);
    return query select result_status, id;
end;
$$;
