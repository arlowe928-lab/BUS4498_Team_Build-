create table public.shift_skill_demo_attempts (
    skill text primary key check (skill in ('scoreboard', 'reminder')),
    attempted_at timestamptz not null
);
alter table public.shift_skill_demo_attempts enable row level security;
revoke all on public.shift_skill_demo_attempts from public, anon, authenticated, service_role;

create function public.reserve_shift_skill_demo(p_skill text)
returns boolean language sql security definer set search_path = '' as $$
    with reserved as (
        insert into public.shift_skill_demo_attempts as attempt (skill, attempted_at)
        values (p_skill, statement_timestamp())
        on conflict (skill) do update set attempted_at = excluded.attempted_at
        where attempt.attempted_at <= excluded.attempted_at - interval '1 minute'
        returning skill
    )
    select exists(select 1 from reserved);
$$;
revoke all on function public.reserve_shift_skill_demo(text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_shift_skill_demo(text) to service_role;
