-- Phase 1 of editing and deleting: the person who posted an unclaimed shift
-- can cancel it, and a manager can remove one. Nothing is deleted: the shift
-- is marked cancelled with who, when, and why, so history stays intact.

-- 1. A cancelled status that records who cancelled, when, and why.
alter table public.shift_requests
    add column cancelled_at timestamptz,
    add column cancelled_by uuid,
    add column cancel_reason text check (char_length(cancel_reason) <= 300),
    drop constraint shift_requests_status_check,
    add constraint shift_requests_status_check
        check (status in ('open', 'claimed', 'cancelled')),
    add constraint shift_requests_cancelled_check
        check ((status = 'cancelled') = (cancelled_at is not null and cancelled_by is not null));

-- 2. A cancelled shift no longer blocks the same person reposting the same shift.
drop index public.shift_requests_employee_start;
create unique index shift_requests_employee_start
    on public.shift_requests (lower(first_name), lower(last_initial), shift_date, start_time)
    where status <> 'cancelled';

-- 3. Same store_verified_shift as 20261203051437 (which matched the live
-- definition when this was written), with the duplicate check skipping
-- cancelled shifts to match the index above.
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
                on conflict (lower(first_name), lower(last_initial), shift_date, start_time)
                    where status <> 'cancelled' do nothing
                returning shifts.shift_id into id;

                if found then
                    result_status := 'stored';
                else
                    select shifts.shift_id into strict id
                    from public.shift_requests as shifts
                    where lower(shifts.first_name) = lower(employee_first)
                        and lower(shifts.last_initial) = lower(employee_initial)
                        and shifts.shift_date = request_date and shifts.start_time = request_start
                        and shifts.status <> 'cancelled';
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

-- 4. The GroupMe queue can hold one "no longer needed" post per shift, apart
-- from the one Manager reminder per shift.
alter table public.shift_notifications
    add column kind text not null default 'standard' check (kind in ('standard', 'cancelled'));
drop index public.shift_reminder_once;
create unique index shift_reminder_once on public.shift_notifications (shift_id)
    where claim_id is null and kind = 'standard';
create unique index shift_cancel_once on public.shift_notifications (shift_id)
    where kind = 'cancelled';

-- 5. Cancel (requester) or remove (manager) one open shift with no claimed hours.
create function public.cancel_shift(
    p_actor uuid, p_shift uuid, p_reason text default null, p_dry_run boolean default false
)
returns text language plpgsql security definer set search_path = '' as $$
declare
    request public.shift_requests%rowtype;
    actor_role text;
    reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
    if p_actor is null or p_shift is null or p_dry_run is null
        or char_length(coalesce(reason, '')) > 300 then
        return 'invalid_input';
    end if;
    select raw_app_meta_data->>'shiftspace_role' into actor_role from auth.users where id = p_actor;
    if actor_role is null or actor_role not in ('employee', 'manager', 'supervisor') then
        return 'access_required';
    end if;

    select * into request from public.shift_requests where shift_id = p_shift for update;
    if request.shift_id is null or request.status <> 'open' then
        return 'unavailable';
    end if;
    -- Phase 1 leaves claimed hours alone: someone already planned around them.
    if exists (select 1 from public.shift_claim_attempts as c
        where c.shift_id = p_shift and c.result = 'claimed') then
        return 'has_claims';
    end if;

    if actor_role = 'manager' then
        if reason is null then return 'reason_required'; end if;
    else
        -- The account that posted it, never a name typed in a message.
        if public.shift_requester_account(p_shift) is distinct from p_actor then
            return 'not_yours';
        end if;
        if request.shift_date + request.start_time <= (now() at time zone 'America/Los_Angeles') then
            return 'already_started';
        end if;
    end if;

    if p_dry_run then return 'cancelled'; end if;

    update public.shift_requests
        set status = 'cancelled', cancelled_at = now(), cancelled_by = p_actor, cancel_reason = reason
        where shift_id = p_shift;
    -- An unsent Manager reminder about this shift no longer applies.
    delete from public.shift_notifications
        where shift_id = p_shift and claim_id is null and kind = 'standard' and reply_status = 'pending';
    insert into public.shift_notifications (shift_id, kind, message)
    values (p_shift, 'cancelled', format(
        'ShiftSpace: %s %s.''s shift on %s, %s–%s Pacific time no longer needs coverage (%s).',
        btrim(request.first_name), btrim(request.last_initial),
        to_char(request.shift_date, 'Mon DD, YYYY'),
        to_char(request.shift_date + request.start_time, 'FMHH12:MI AM'),
        to_char(request.shift_date + request.end_time, 'FMHH12:MI AM'),
        case when actor_role = 'manager' then 'removed by the Manager' else 'cancelled by the requester' end
    ))
    on conflict do nothing;
    return 'cancelled';
end;
$$;
revoke all on function public.cancel_shift(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.cancel_shift(uuid, uuid, text, boolean) to service_role;

-- What the signed-in person may do with each open shift this month: cancel
-- their own unclaimed shift, or (manager) remove any unclaimed shift.
create function public.shift_cancel_options(p_actor uuid, p_from date, p_until date)
returns table (shift_id uuid, mine boolean, has_claims boolean)
language sql stable security definer set search_path = '' as $$
    select s.shift_id,
        public.shift_requester_account(s.shift_id) is not distinct from p_actor
            and p_actor is not null as mine,
        exists (select 1 from public.shift_claim_attempts as c
            where c.shift_id = s.shift_id and c.result = 'claimed') as has_claims
    from public.shift_requests as s
    where s.status = 'open' and s.shift_date >= p_from and s.shift_date < p_until;
$$;
revoke all on function public.shift_cancel_options(uuid, date, date) from public, anon, authenticated;
grant execute on function public.shift_cancel_options(uuid, date, date) to service_role;
