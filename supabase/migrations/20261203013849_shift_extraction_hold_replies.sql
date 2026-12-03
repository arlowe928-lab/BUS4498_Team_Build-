alter table public.shift_extractions
    add column hold_reply_status text not null default 'not_required',
    add column hold_reply_failure_reason text,
    add constraint shift_extractions_hold_reply_status_check check (
        (hold_reply_status = 'not_required' and hold_reply_failure_reason is null)
        or (status = 'held' and (
            (hold_reply_status in ('pending', 'sent') and hold_reply_failure_reason is null)
            or (hold_reply_status in ('uncertain', 'failed') and hold_reply_failure_reason is not null)
        ))
    );

create function public.queue_shift_extraction_hold_reply()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    new.hold_reply_status := 'pending';
    return new;
end;
$$;

revoke all on function public.queue_shift_extraction_hold_reply()
    from public, anon, authenticated;

create trigger queue_shift_extraction_hold_reply
before update of status on public.shift_extractions
for each row
when (old.status = 'processing' and new.status = 'held')
execute function public.queue_shift_extraction_hold_reply();
