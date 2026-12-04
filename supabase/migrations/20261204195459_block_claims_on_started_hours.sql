-- Refuse claims for hours that have already started (Pacific time).
-- Same claim_shift as 20261203043147_remove_claim_schedule_check.sql (which
-- matched the live definition when this was written) plus one check.
create or replace function public.claim_shift(
    p_actor uuid, p_id uuid, p_shift uuid, p_first text, p_initial text,
    p_start time, p_end time, p_review boolean default false, p_dry_run boolean default false,
    p_reject boolean default false
)
returns text language plpgsql security definer set search_path = '' as $$
declare
    request public.shift_requests%rowtype;
    employee public.employees%rowtype;
    previous public.shift_claim_attempts%rowtype;
    claimant uuid := p_actor;
    employee_exists boolean;
    board_month date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
    outcome text;
begin
    if p_actor is null or p_id is null or p_dry_run is null then
        return 'invalid_input';
    end if;

    if not exists (select 1 from auth.users where id = p_actor
        and raw_app_meta_data->>'shiftspace_role' in ('employee', 'manager', 'supervisor')) then
        return 'access_required';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
    select * into previous from public.shift_claim_attempts where id = p_id for update;
    if p_review then
        if not exists (select 1 from auth.users where id = p_actor
            and raw_app_meta_data->>'shiftspace_role' = 'manager') then
            return 'access_required';
        end if;
        if previous.id is null or previous.result = 'claimed' or previous.reviewed_at is not null then
            return 'unavailable';
        end if;
        if p_reject then
            if not p_dry_run then
                update public.shift_claim_attempts set reviewed_by = p_actor, reviewed_at = now() where id = p_id;
            end if;
            return 'rejected';
        end if;
        claimant := previous.employee_id;
        if not exists (select 1 from auth.users where id = claimant
            and raw_app_meta_data->>'shiftspace_role' in ('employee', 'manager', 'supervisor')) then
            return 'access_required';
        end if;
        p_shift := previous.shift_id;
        p_first := previous.first_name;
        p_initial := previous.last_initial;
        p_start := previous.start_time;
        p_end := previous.end_time;
    elsif previous.id is not null then
        if previous.employee_id = claimant and previous.shift_id = p_shift
            and previous.start_time = p_start and previous.end_time = p_end
            and lower(previous.first_name) = lower(btrim(p_first))
            and lower(previous.last_initial) = lower(btrim(p_initial)) then
            return case when previous.reviewed_at is not null and previous.result <> 'claimed'
                then 'rejected' else previous.result end;
        end if;
        return 'invalid_input';
    end if;

    if p_shift is null or p_start is null or p_end is null or p_end <= p_start
        or btrim(coalesce(p_first, '')) = '' or length(btrim(p_first)) > 80
        or length(btrim(coalesce(p_initial, ''))) <> 1 then
        return 'invalid_input';
    end if;

    -- Serialize attempts for this shift so the same hours can only be claimed once.
    select * into request from public.shift_requests where shift_id = p_shift for update;
    if request.shift_id is null or request.status <> 'open'
        or request.shift_date < board_month
        or request.shift_date >= (board_month + interval '1 month')::date
        or p_start < request.start_time or p_end > request.end_time
        or exists (select 1 from public.shift_claim_attempts as c
            where c.shift_id = p_shift and c.result = 'claimed'
                and c.start_time < p_end and c.end_time > p_start) then
        return 'unavailable';
    end if;

    -- Hours that have already started can't be claimed, including when a
    -- manager approves a held claim after the fact.
    if request.shift_date + p_start <= (now() at time zone 'America/Los_Angeles') then
        return 'already_started';
    end if;

    select * into employee from public.employees where user_id = claimant for share;
    employee_exists := found;
    if not employee_exists then
        outcome := 'roster_missing';
    elsif not employee.active then
        return 'inactive';
    elsif lower(btrim(employee.first_name)) <> lower(btrim(p_first))
        or lower(btrim(employee.last_initial)) <> lower(btrim(p_initial)) then
        return 'name_mismatch';
    elsif lower(btrim(request.first_name)) = lower(btrim(employee.first_name))
        and lower(btrim(request.last_initial)) = lower(btrim(employee.last_initial)) then
        return 'own_shift';
    else
        outcome := 'claimed';
    end if;

    if p_dry_run then return outcome; end if;
    if p_review then
        if outcome <> 'claimed' then return outcome; end if;
        update public.shift_claim_attempts
            set result = 'claimed', reviewed_by = p_actor, reviewed_at = now() where id = p_id;
    else
        insert into public.shift_claim_attempts (id, shift_id, employee_id, first_name, last_initial, start_time, end_time, result)
        values (p_id, p_shift, claimant, btrim(p_first), btrim(p_initial), p_start, p_end, outcome);
    end if;
    if outcome <> 'claimed' then return outcome; end if;

    if (select sum(c.end_time - c.start_time) from public.shift_claim_attempts as c
        where c.shift_id = p_shift and c.result = 'claimed') = request.end_time - request.start_time then
        update public.shift_requests set status = 'claimed', claimed_at = now(),
            claimed_by = (select case when count(distinct c.employee_id) = 1 then claimant end
                from public.shift_claim_attempts as c where c.shift_id = p_shift and c.result = 'claimed')
        where shift_id = p_shift and status = 'open';
    end if;

    insert into public.shift_notifications (shift_id, claim_id, message)
    values (p_shift, p_id, format(
        'ShiftSpace: %s %s. claimed coverage for %s, %s–%s Pacific time.',
        btrim(employee.first_name), btrim(employee.last_initial), to_char(request.shift_date, 'Mon DD, YYYY'),
        to_char(request.shift_date + p_start, 'FMHH12:MI AM'),
        to_char(request.shift_date + p_end, 'FMHH12:MI AM')
    ));
    return 'claimed';
end;
$$;
