create table public.employees (
    user_id uuid primary key references auth.users (id),
    first_name text not null check (length(btrim(first_name)) between 1 and 80),
    last_initial text not null check (length(btrim(last_initial)) = 1),
    active boolean not null default true,
    schedule_verified_from date,
    schedule_verified_through date,
    check ((schedule_verified_from is null and schedule_verified_through is null)
        or (schedule_verified_from is not null and schedule_verified_through is not null
            and schedule_verified_through >= schedule_verified_from))
);

create table public.schedule (
    id uuid primary key default gen_random_uuid(),
    employee_id uuid not null references public.employees (user_id),
    starts_at timestamp not null,
    ends_at timestamp not null check (ends_at > starts_at)
);
create index schedule_employee_start on public.schedule (employee_id, starts_at);

alter table public.shift_requests
    add column claimed_by uuid references public.employees (user_id),
    add column claimed_at timestamptz;

create table public.shift_claim_attempts (
    id uuid primary key,
    shift_id uuid not null references public.shift_requests (shift_id),
    employee_id uuid not null references auth.users (id),
    first_name text not null,
    last_initial text not null,
    start_time time not null,
    end_time time not null check (end_time > start_time),
    result text not null check (result in ('claimed', 'roster_missing', 'schedule_missing')),
    reviewed_by uuid references auth.users (id),
    reviewed_at timestamptz,
    created_at timestamptz not null default now()
);
create index shift_claims_shift on public.shift_claim_attempts (shift_id, start_time)
    where result = 'claimed';
create index shift_claims_employee on public.shift_claim_attempts (employee_id)
    where result = 'claimed';
create index shift_claim_review on public.shift_claim_attempts (created_at)
    where result <> 'claimed' and reviewed_at is null;

create table public.shift_notifications (
    id uuid primary key default gen_random_uuid(),
    shift_id uuid not null references public.shift_requests (shift_id),
    claim_id uuid unique references public.shift_claim_attempts (id),
    message text not null,
    reply_status text not null default 'pending'
        check (reply_status in ('pending', 'sent', 'failed', 'uncertain')),
    failure_reason text,
    created_at timestamptz not null default now()
);
create unique index shift_reminder_once on public.shift_notifications (shift_id) where claim_id is null;
create index shift_notifications_pending on public.shift_notifications (created_at) where reply_status = 'pending';

create table public.shift_reminder_settings (
    singleton boolean primary key default true check (singleton),
    hours_before integer not null default 24 check (hours_before > 0),
    changed_by uuid references auth.users (id),
    changed_at timestamptz,
    reason text
);
insert into public.shift_reminder_settings default values;

alter table public.employees enable row level security;
alter table public.schedule enable row level security;
alter table public.shift_claim_attempts enable row level security;
alter table public.shift_notifications enable row level security;
alter table public.shift_reminder_settings enable row level security;
revoke all on public.employees, public.schedule, public.shift_claim_attempts,
    public.shift_notifications, public.shift_reminder_settings from public, anon, authenticated, service_role;
grant select on public.shift_claim_attempts, public.shift_notifications, public.shift_reminder_settings to service_role;
grant update (reply_status, failure_reason) on public.shift_notifications to service_role;
grant update (hours_before, changed_by, changed_at, reason) on public.shift_reminder_settings to service_role;

-- Each multirange element is a contiguous span still available to claim.
create function public.open_shift_segments(p_from date, p_until date, p_after uuid, p_limit integer)
returns jsonb language sql stable security definer set search_path = '' as $$
    with requests as (
        select s.* from public.shift_requests as s
        where s.status = 'open' and s.shift_date >= p_from and s.shift_date < p_until
            and (p_after is null or s.shift_id > p_after)
        order by s.shift_id
        limit p_limit
    ), segments as (
    select s.shift_id, s.shift_date, s.first_name, s.last_initial,
        lower(span)::time as start_time, upper(span)::time as end_time,
        s.coverage_reason, s.status, s.created_at
    from requests as s
    cross join lateral unnest(
        tsmultirange(tsrange(s.shift_date + s.start_time, s.shift_date + s.end_time))
        - coalesce((
            select range_agg(tsrange(s.shift_date + c.start_time, s.shift_date + c.end_time))
            from public.shift_claim_attempts as c
            where c.shift_id = s.shift_id and c.result = 'claimed'
        ), '{}'::tsmultirange)
    ) as span
    )
    select jsonb_build_object(
        'segments', coalesce((select jsonb_agg(segments order by shift_id, start_time) from segments), '[]'::jsonb),
        'next', case when (select count(*) from requests) = p_limit
            then (select shift_id from requests order by shift_id desc limit 1) end
    );
$$;

-- The authenticated actor is supplied by the Edge Function after verifying their session.
create function public.claim_shift(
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
    blocked boolean;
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

    -- All attempts lock the shift first and the employee second. The shift
    -- lock prevents two overlapping covers, and the employee lock serializes
    -- that employee's claims across different shifts.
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

    select * into employee from public.employees where user_id = claimant for update;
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
    elsif employee.schedule_verified_from is null
        or request.shift_date not between employee.schedule_verified_from and employee.schedule_verified_through then
        outcome := 'schedule_missing';
    else
        -- Keep the schedule stable from the overlap check through commit.
        lock table public.schedule in share mode;
        select exists (
            select 1 from public.schedule as s where s.employee_id = claimant
                and s.starts_at < request.shift_date + p_end and s.ends_at > request.shift_date + p_start
            union all
            select 1 from public.shift_claim_attempts as c
                join public.shift_requests as s on s.shift_id = c.shift_id
            where c.employee_id = claimant and c.result = 'claimed'
                and s.shift_date = request.shift_date and c.start_time < p_end and c.end_time > p_start
        ) into blocked;
        if blocked then return 'schedule_conflict'; end if;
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

create function public.queue_shift_reminders()
returns void language sql security definer set search_path = '' as $$
    insert into public.shift_notifications (shift_id, message)
    select s.shift_id, format('ShiftSpace reminder for the Manager: coverage is still open on %s, %s Pacific time.',
        to_char(s.shift_date, 'Mon DD, YYYY'), remaining.times)
    from public.shift_requests as s
    cross join public.shift_reminder_settings as timing
    cross join lateral (
        select string_agg(
            to_char(lower(span), 'FMHH12:MI AM') || '–' || to_char(upper(span), 'FMHH12:MI AM'),
            ', ' order by lower(span)
        ) as times
        from unnest(
            tsmultirange(tsrange(s.shift_date + s.start_time, s.shift_date + s.end_time))
            - coalesce((select range_agg(tsrange(s.shift_date + c.start_time, s.shift_date + c.end_time))
                from public.shift_claim_attempts as c where c.shift_id = s.shift_id and c.result = 'claimed'),
                '{}'::tsmultirange)
        ) as span
    ) as remaining
    where s.status = 'open' and remaining.times is not null
        and ((s.shift_date + s.start_time) at time zone 'America/Los_Angeles') > now()
        and ((s.shift_date + s.start_time) at time zone 'America/Los_Angeles')
            <= now() + make_interval(hours => timing.hours_before)
    on conflict do nothing;
$$;

revoke all on function public.open_shift_segments(date,date,uuid,integer),
    public.claim_shift(uuid,uuid,uuid,text,text,time,time,boolean,boolean,boolean),
    public.queue_shift_reminders() from public, anon, authenticated, service_role;
grant execute on function public.open_shift_segments(date,date,uuid,integer),
    public.claim_shift(uuid,uuid,uuid,text,text,time,time,boolean,boolean,boolean),
    public.queue_shift_reminders() to service_role;

alter table public.shift_dashboard_issues
    drop constraint shift_dashboard_issues_kind_check,
    add check (kind in ('invalid_shift', 'load_failed', 'claim_issue'));
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('shiftspace-notifications', '* * * * *', $job$
    select net.http_post(
        url := endpoint.decrypted_secret,
        headers := jsonb_build_object('x-shiftspace-job', job_key.decrypted_secret)
    )
    from vault.decrypted_secrets as endpoint
    cross join vault.decrypted_secrets as job_key
    where endpoint.name = 'shiftspace_notification_job_url'
        and job_key.name = 'shiftspace_notification_job_key'
        and endpoint.decrypted_secret is not null and job_key.decrypted_secret is not null;
$job$);
