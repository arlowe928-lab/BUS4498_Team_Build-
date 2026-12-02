create table public.groupme_webhook_receipts (
    group_id text not null,
    message_id text not null,
    received_at timestamptz not null default now(),
    primary key (group_id, message_id)
);

alter table public.groupme_webhook_receipts enable row level security;

revoke all on table public.groupme_webhook_receipts
    from public, anon, authenticated, service_role;
grant select, insert on table public.groupme_webhook_receipts to service_role;
