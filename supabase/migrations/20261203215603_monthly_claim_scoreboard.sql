-- The scheduler reserves each closed month before handing it off to GroupMe.
create table public.monthly_claim_scoreboard_posts (
    month_start date primary key check (extract(day from month_start) = 1),
    message text not null check (char_length(message) between 1 and 1000),
    reply_status text not null check (reply_status in ('uncertain', 'sent', 'failed')),
    failure_reason text,
    created_at timestamptz not null default now()
);
alter table public.monthly_claim_scoreboard_posts enable row level security;
revoke all on public.monthly_claim_scoreboard_posts from public, anon, authenticated, service_role;
grant select (month_start, reply_status), insert (month_start, message, reply_status, failure_reason),
    update (reply_status, failure_reason) on public.monthly_claim_scoreboard_posts to service_role;

create function public.monthly_shift_claim_totals(p_month date, p_limit integer)
returns table (first_name text, last_initial text, claims integer, claimant_count integer)
language sql stable security definer set search_path = '' as $$
    with claimant_totals as (
        select c.employee_id, count(distinct c.shift_id)::integer as claims
        from public.shift_claim_attempts as c
        where c.result = 'claimed'
            and coalesce(c.reviewed_at, c.created_at) >= p_month::timestamp at time zone 'America/Los_Angeles'
            and coalesce(c.reviewed_at, c.created_at) < (p_month + interval '1 month') at time zone 'America/Los_Angeles'
        group by c.employee_id
    )
    select e.first_name, e.last_initial, t.claims, count(*) over ()::integer
    from claimant_totals as t
    join public.employees as e on e.user_id = t.employee_id
    order by t.claims desc, lower(e.first_name), lower(e.last_initial), t.employee_id
    limit least(greatest(p_limit, 0), 8);
$$;
revoke all on function public.monthly_shift_claim_totals(date, integer) from public, anon, authenticated, service_role;
grant execute on function public.monthly_shift_claim_totals(date, integer) to service_role;
