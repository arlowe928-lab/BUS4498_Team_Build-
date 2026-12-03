create table public.shift_extractions (
    group_id text not null,
    message_id text not null,
    status text not null default 'processing'
        check (status in ('processing', 'ready_for_validation', 'held')),
    details jsonb,
    reason text,
    model text not null,
    attempts integer not null default 0 check (attempts between 0 and 3),
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    primary key (group_id, message_id),
    foreign key (group_id, message_id)
        references public.groupme_webhook_receipts (group_id, message_id),
    check (
        (status = 'processing' and details is null and reason is null and finished_at is null)
        or (status = 'ready_for_validation' and details is not null and reason is null and finished_at is not null)
        or (status = 'held' and details is null and reason is not null and finished_at is not null)
    )
);

create table public.shift_extraction_daily_usage (
    usage_date date primary key,
    call_count integer not null check (call_count between 1 and 100)
);

alter table public.shift_extractions enable row level security;
alter table public.shift_extraction_daily_usage enable row level security;

revoke all on public.shift_extractions, public.shift_extraction_daily_usage
    from public, anon, authenticated, service_role;
grant select, insert, update on public.shift_extractions, public.shift_extraction_daily_usage
    to service_role;

create function public.start_shift_extraction(
    p_group_id text, p_message_id text, p_model text
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
    insert into public.groupme_webhook_receipts (group_id, message_id)
    values (p_group_id, p_message_id)
    on conflict (group_id, message_id) do nothing;

    if not found then
        update public.shift_extractions
        set status = 'held', reason = 'processing_interrupted', finished_at = now()
        where group_id = p_group_id and message_id = p_message_id
            and status = 'processing' and started_at < now() - interval '1 minute';
        return false;
    end if;

    insert into public.shift_extractions (group_id, message_id, model)
    values (p_group_id, p_message_id, p_model);
    return true;
end;
$$;

create function public.reserve_shift_extraction_call(
    p_group_id text, p_message_id text
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
    perform 1 from public.shift_extractions
    where group_id = p_group_id and message_id = p_message_id
        and status = 'processing' and attempts < 3
    for update;

    if not found then
        return false;
    end if;

    insert into public.shift_extraction_daily_usage as usage (usage_date, call_count)
    values ((now() at time zone 'UTC')::date, 1)
    on conflict (usage_date) do update
    set call_count = usage.call_count + 1
    where usage.call_count < 100;

    if not found then
        return false;
    end if;

    update public.shift_extractions set attempts = attempts + 1
    where group_id = p_group_id and message_id = p_message_id;

    return true;
end;
$$;

revoke all on function public.start_shift_extraction(text, text, text),
    public.reserve_shift_extraction_call(text, text)
    from public, anon, authenticated, service_role;
grant execute on function public.start_shift_extraction(text, text, text),
    public.reserve_shift_extraction_call(text, text)
    to service_role;
