create table public.shift_dashboard_issues (
    issue_key text primary key,
    kind text not null check (kind in ('invalid_shift', 'load_failed')),
    shift_id uuid,
    last_seen_at timestamptz not null default now()
);

alter table public.shift_dashboard_issues enable row level security;
revoke all on public.shift_dashboard_issues from public, anon, authenticated, service_role;
grant select, insert, update on public.shift_dashboard_issues to service_role;
