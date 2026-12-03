alter table public.groupme_webhook_receipts
    add column sender_user_id text check (sender_user_id ~ '^[A-Za-z0-9_-]{1,128}$');
grant update (sender_user_id) on public.groupme_webhook_receipts to service_role;

alter table public.employees
    add column groupme_user_id text unique check (groupme_user_id ~ '^[A-Za-z0-9_-]{1,128}$');
alter table public.shift_requests add column requester_user_id uuid references public.employees (user_id);

-- Keep the three-argument entry point available during the rollout.
create function public.start_shift_extraction(
    p_group_id text, p_message_id text, p_model text, p_sender_user_id text
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
    if not public.start_shift_extraction(p_group_id, p_message_id, p_model) then
        return false;
    end if;
    if p_sender_user_id is not null then
        update public.groupme_webhook_receipts set sender_user_id = p_sender_user_id
        where group_id = p_group_id and message_id = p_message_id;
    end if;
    return true;
end;
$$;
revoke all on function public.start_shift_extraction(text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.start_shift_extraction(text,text,text,text) to service_role;

create function public.shift_requester_account(p_shift uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
    select coalesce(s.requester_user_id, (
        select e.user_id from public.shift_storage_results as stored
        join public.groupme_webhook_receipts as receipt
            on receipt.group_id = stored.group_id and receipt.message_id = stored.message_id
        join public.employees as e on e.groupme_user_id = receipt.sender_user_id
        where stored.shift_id = s.shift_id and stored.status = 'stored'
    ))
    from public.shift_requests as s where s.shift_id = p_shift;
$$;
revoke all on function public.shift_requester_account(uuid) from public, anon, authenticated, service_role;

create table public.shift_email_notifications (
    id uuid primary key default gen_random_uuid(),
    shift_id uuid not null references public.shift_requests (shift_id),
    claim_id uuid references public.shift_claim_attempts (id),
    kind text not null check (kind in ('claimant', 'requester', 'reminder')),
    recipient_user_id uuid references auth.users (id),
    message text,
    status text not null default 'pending'
        check (status in ('pending', 'sent', 'failed', 'uncertain', 'expired')),
    created_at timestamptz not null default now(),
    unique (claim_id, kind),
    check ((kind = 'reminder' and claim_id is null and message is null)
        or (kind <> 'reminder' and claim_id is not null and message is not null))
);
create unique index shift_email_reminder_once
    on public.shift_email_notifications (shift_id) where kind = 'reminder';
create index shift_email_pending
    on public.shift_email_notifications (created_at, id) where status = 'pending';
alter table public.shift_email_notifications enable row level security;
revoke all on public.shift_email_notifications from public, anon, authenticated, service_role;
grant select (id, status), update (status) on public.shift_email_notifications to service_role;

create function public.remaining_shift_email_hours(p_shift uuid)
returns text language sql stable security invoker set search_path = '' as $$
    select string_agg(
        to_char(lower(span), 'FMHH12:MI AM') || '–' || to_char(upper(span), 'FMHH12:MI AM'),
        ', ' order by lower(span)
    )
    from public.shift_requests as s
    cross join lateral unnest(
        tsmultirange(tsrange(s.shift_date + s.start_time, s.shift_date + s.end_time))
        - coalesce((select range_agg(tsrange(s.shift_date + c.start_time, s.shift_date + c.end_time))
            from public.shift_claim_attempts as c where c.shift_id = s.shift_id and c.result = 'claimed'),
            '{}'::tsmultirange)
    ) as span
    where s.shift_id = p_shift and s.status = 'open';
$$;

create function public.queue_shift_claim_emails()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    requested public.shift_requests%rowtype;
    employee public.employees%rowtype;
    remaining_hours text;
    confirmation text;
begin
    if new.result <> 'claimed' then return new; end if;
    if tg_op = 'UPDATE' and old.result = 'claimed' then return new; end if;

    select * into strict requested from public.shift_requests where shift_id = new.shift_id;
    select * into strict employee from public.employees where user_id = new.employee_id;
    remaining_hours := public.remaining_shift_email_hours(new.shift_id);
    confirmation := format('%s %s. claimed coverage for %s, %s–%s Pacific time.',
        btrim(employee.first_name), btrim(employee.last_initial), to_char(requested.shift_date, 'Mon DD, YYYY'),
        to_char(requested.shift_date + new.start_time, 'FMHH12:MI AM'),
        to_char(requested.shift_date + new.end_time, 'FMHH12:MI AM')
    ) || E'\n\n' || case when remaining_hours is null then 'The shift is fully covered.'
        else 'Still open at the time of this claim: ' || remaining_hours || ' Pacific time.' end;

    insert into public.shift_email_notifications (shift_id, claim_id, kind, recipient_user_id, message)
    values (new.shift_id, new.id, 'claimant', new.employee_id, confirmation),
           (new.shift_id, new.id, 'requester', public.shift_requester_account(new.shift_id), confirmation)
    on conflict (claim_id, kind) do nothing;
    return new;
end;
$$;
create trigger queue_shift_claim_emails after insert or update of result on public.shift_claim_attempts
for each row execute function public.queue_shift_claim_emails();

create function public.queue_shift_email_reminders()
returns void language sql security definer set search_path = '' as $$
    insert into public.shift_email_notifications (shift_id, kind)
    select s.shift_id, 'reminder'
    from public.shift_requests as s
    where s.status = 'open'
        and (s.shift_date + s.start_time) at time zone 'America/Los_Angeles' > now()
        and (s.shift_date + s.start_time) at time zone 'America/Los_Angeles' <= now() + interval '24 hours'
    on conflict do nothing;
$$;

-- Resolve only verified account addresses. Never infer a recipient from a typed name.
create function public.shift_email_destination(notice public.shift_email_notifications)
returns text language sql stable security invoker set search_path = '' as $$
    select u.email
    from auth.users as u
    where u.id = case notice.kind
        when 'claimant' then notice.recipient_user_id
        when 'requester' then nullif(
            coalesce(notice.recipient_user_id, public.shift_requester_account(notice.shift_id)),
            (select c.employee_id from public.shift_claim_attempts as c where c.id = notice.claim_id)
        )
        when 'reminder' then public.shift_requester_account(notice.shift_id)
    end
    and u.email_confirmed_at is not null and nullif(btrim(u.email), '') is not null;
$$;

create function public.reserve_shift_emails(p_claim uuid default null)
returns table (id uuid, destination text, subject text, message text)
language plpgsql security definer set search_path = '' as $$
begin
    if p_claim is null then
        update public.shift_email_notifications as n set status = 'expired'
        from public.shift_requests as s
        where n.shift_id = s.shift_id and n.kind = 'reminder' and n.status = 'pending'
            and (s.status <> 'open' or (s.shift_date + s.start_time) at time zone 'America/Los_Angeles' <= now());
    end if;

    return query
    with candidates as (
        select n.id as notification_id, address.destination, s.shift_date, n.kind, n.message as confirmation,
            case when n.kind = 'reminder' then public.remaining_shift_email_hours(n.shift_id) end as hours
        from public.shift_email_notifications as n
        join public.shift_requests as s on s.shift_id = n.shift_id
        cross join lateral (select public.shift_email_destination(n) as destination) as address
        where n.status = 'pending'
            and (p_claim is null or n.claim_id = p_claim)
            and address.destination is not null
            and (n.kind <> 'reminder' or (s.status = 'open'
                and (s.shift_date + s.start_time) at time zone 'America/Los_Angeles' > now()))
        order by n.created_at, n.id
        limit 5 for update of n skip locked
    )
    update public.shift_email_notifications as n set status = 'uncertain'
    from candidates as c
    where n.id = c.notification_id and (c.kind <> 'reminder' or c.hours is not null)
    returning n.id, c.destination,
        case when c.kind = 'reminder' then 'ShiftSpace coverage reminder' else 'ShiftSpace coverage confirmation' end,
        case when c.kind = 'reminder' then format(
            'Coverage is still open for your shift on %s. Open hours: %s Pacific time.',
            to_char(c.shift_date, 'Mon DD, YYYY'), c.hours
        ) else c.confirmation end;
end;
$$;

create function public.shift_email_issues()
returns table (shift_id uuid, kind text, status text)
language sql stable security definer set search_path = '' as $$
    select n.shift_id, n.kind,
        case when n.status = 'pending' and public.shift_email_destination(n) is null
            then 'recipient_unavailable' else n.status end
    from public.shift_email_notifications as n
    where n.status not in ('sent', 'expired')
    order by n.created_at desc, n.id
    limit 20;
$$;

revoke all on function public.remaining_shift_email_hours(uuid), public.queue_shift_claim_emails(),
    public.queue_shift_email_reminders(), public.shift_email_destination(public.shift_email_notifications),
    public.reserve_shift_emails(uuid), public.shift_email_issues()
    from public, anon, authenticated, service_role;
grant execute on function public.queue_shift_email_reminders(), public.reserve_shift_emails(uuid),
    public.shift_email_issues() to service_role;
