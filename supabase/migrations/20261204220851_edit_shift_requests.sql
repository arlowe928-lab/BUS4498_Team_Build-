-- Phase 2 of editing and deleting: the person who posted an unclaimed shift
-- (before it starts), or a manager, can change its date, times, and reason.
-- The new details must pass the same rules as a new request.

-- GroupMe posts can now announce an update (any number per shift).
alter table public.shift_notifications
    drop constraint shift_notifications_kind_check,
    add constraint shift_notifications_kind_check
        check (kind in ('standard', 'cancelled', 'updated'));

create function public.edit_shift(
    p_actor uuid, p_shift uuid, p_date date, p_start time, p_end time,
    p_reason text, p_dry_run boolean default false
)
returns text language plpgsql security definer set search_path = '' as $$
declare
    request public.shift_requests%rowtype;
    actor_role text;
    pacific_now timestamp := now() at time zone 'America/Los_Angeles';
begin
    if p_actor is null or p_shift is null or p_date is null or p_start is null
        or p_end is null or p_dry_run is null
        or p_reason is null or p_reason not in ('school', 'personal', 'family', 'other') then
        return 'invalid_input';
    end if;
    if p_end <= p_start then return 'time_order'; end if;
    select raw_app_meta_data->>'shiftspace_role' into actor_role from auth.users where id = p_actor;
    if actor_role is null or actor_role not in ('employee', 'manager', 'supervisor') then
        return 'access_required';
    end if;

    select * into request from public.shift_requests where shift_id = p_shift for update;
    if request.shift_id is null or request.status <> 'open' then
        return 'unavailable';
    end if;
    -- Claimed hours stay as they are: someone already planned around them.
    if exists (select 1 from public.shift_claim_attempts as c
        where c.shift_id = p_shift and c.result = 'claimed') then
        return 'has_claims';
    end if;
    if actor_role <> 'manager' then
        -- The account that posted it, never a name typed in a message.
        if public.shift_requester_account(p_shift) is distinct from p_actor then
            return 'not_yours';
        end if;
        if request.shift_date + request.start_time <= pacific_now then
            return 'already_started';
        end if;
    end if;

    -- Same rules as a new request (extraction.ts and validation.ts):
    -- weekdays only, 6:30 AM to 7:30 PM, and not already started.
    if extract(isodow from p_date) in (6, 7) or p_start < time '06:30' or p_end > time '19:30' then
        return 'outside_working_hours';
    end if;
    if p_date + p_start <= pacific_now then return 'in_the_past'; end if;
    if p_date = request.shift_date and p_start = request.start_time
        and p_end = request.end_time and p_reason = request.coverage_reason then
        return 'unchanged';
    end if;
    if exists (select 1 from public.shift_requests as other
        where other.shift_id <> p_shift and other.status <> 'cancelled'
            and lower(other.first_name) = lower(request.first_name)
            and lower(other.last_initial) = lower(request.last_initial)
            and other.shift_date = p_date and other.start_time = p_start) then
        return 'duplicate';
    end if;

    if p_dry_run then return 'updated'; end if;

    update public.shift_requests
        set shift_date = p_date, start_time = p_start, end_time = p_end, coverage_reason = p_reason
        where shift_id = p_shift;
    -- Unsent reminders were timed for the old shift; they queue again for the new time.
    delete from public.shift_email_notifications
        where shift_id = p_shift and kind = 'reminder' and status in ('pending', 'expired');
    delete from public.shift_notifications
        where shift_id = p_shift and claim_id is null and kind = 'standard' and reply_status = 'pending';
    if request.shift_date <> p_date or request.start_time <> p_start or request.end_time <> p_end then
        insert into public.shift_notifications (shift_id, kind, message)
        values (p_shift, 'updated', format(
            'ShiftSpace: %s %s.''s coverage request was updated%s. Now %s, %s–%s Pacific time (was %s, %s–%s).',
            btrim(request.first_name), btrim(request.last_initial),
            case when actor_role = 'manager' then ' by the Manager' else '' end,
            to_char(p_date, 'Mon DD, YYYY'),
            to_char(p_date + p_start, 'FMHH12:MI AM'), to_char(p_date + p_end, 'FMHH12:MI AM'),
            to_char(request.shift_date, 'Mon DD'),
            to_char(request.shift_date + request.start_time, 'FMHH12:MI AM'),
            to_char(request.shift_date + request.end_time, 'FMHH12:MI AM')
        ));
    end if;
    return 'updated';
end;
$$;
revoke all on function public.edit_shift(uuid, uuid, date, time, time, text, boolean) from public, anon, authenticated;
grant execute on function public.edit_shift(uuid, uuid, date, time, time, text, boolean) to service_role;
