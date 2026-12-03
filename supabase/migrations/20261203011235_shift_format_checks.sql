create table public.shift_format_checks (
    group_id text not null,
    message_id text not null,
    is_valid boolean,
    failed_fields text[] not null default array[]::text[],
    verified_record jsonb,
    checked_at timestamptz not null default now(),
    reply_status text not null default 'not_required'
        check (reply_status in ('not_required', 'sent', 'failed', 'uncertain')),
    failure_reason text,
    needs_manager_review boolean generated always as (
        is_valid is null or reply_status in ('failed', 'uncertain')
    ) stored,
    primary key (group_id, message_id),
    foreign key (group_id, message_id)
        references public.shift_extractions (group_id, message_id),
    check (
        (is_valid is true and cardinality(failed_fields) = 0
            and verified_record is not null and reply_status = 'not_required'
            and failure_reason is null)
        or (is_valid is false and cardinality(failed_fields) > 0
            and verified_record is null and reply_status <> 'not_required')
        or (is_valid is null and cardinality(failed_fields) = 0
            and verified_record is null and reply_status = 'not_required'
            and failure_reason is not null)
    )
);

alter table public.shift_format_checks enable row level security;

revoke all on public.shift_format_checks
    from public, anon, authenticated, service_role;
grant select, insert, update on public.shift_format_checks to service_role;
