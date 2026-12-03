create table public.shift_requests (
    shift_id uuid primary key default gen_random_uuid(),
    first_name text not null check (btrim(first_name) <> ''),
    last_initial text not null check (char_length(last_initial) = 1 and btrim(last_initial) <> ''),
    shift_date date not null,
    start_time time not null,
    end_time time not null check (end_time > start_time),
    coverage_reason text not null check (coverage_reason in ('school', 'personal', 'family', 'other')),
    status text not null default 'open' check (status in ('open', 'claimed')),
    created_at timestamptz not null default now()
);

create unique index shift_requests_employee_start
    on public.shift_requests (lower(first_name), lower(last_initial), shift_date, start_time);

create table public.shift_storage_results (
    group_id text not null,
    message_id text not null,
    status text not null check (status in ('stored', 'duplicate', 'rejected', 'failed')),
    shift_id uuid references public.shift_requests (shift_id),
    reply_status text not null default 'not_required'
        check (reply_status in ('not_required', 'pending', 'uncertain', 'sent', 'failed')),
    failure_reason text,
    needs_manager_review boolean generated always as (
        status in ('rejected', 'failed') or reply_status in ('pending', 'uncertain', 'failed')
    ) stored,
    created_at timestamptz not null default now(),
    primary key (group_id, message_id),
    foreign key (group_id, message_id)
        references public.shift_format_checks (group_id, message_id),
    check (
        (status = 'stored' and shift_id is not null and reply_status = 'not_required'
            and failure_reason is null)
        or (status = 'duplicate' and shift_id is not null and reply_status <> 'not_required')
        or (status in ('rejected', 'failed') and shift_id is null
            and reply_status = 'not_required' and failure_reason is not null)
    )
);

alter table public.shift_requests enable row level security;
alter table public.shift_storage_results enable row level security;
revoke all on public.shift_requests, public.shift_storage_results
    from public, anon, authenticated, service_role;
grant select, insert on public.shift_requests to service_role;
grant select, insert, update on public.shift_storage_results to service_role;

create function public.store_verified_shift(p_group_id text, p_message_id text)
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
        case when result_status = 'duplicate' then 'pending' else 'not_required' end,
        case when result_status = 'rejected' then 'invalid_verified_record' end);
    return query select result_status, id;
end;
$$;

revoke all on function public.store_verified_shift(text, text)
    from public, anon, authenticated, service_role;
grant execute on function public.store_verified_shift(text, text) to service_role;
