alter table public.shift_extractions
    drop constraint shift_extractions_status_check,
    drop constraint shift_extractions_check,
    drop constraint shift_extractions_hold_reply_status_check,
    add constraint shift_extractions_status_check
        check (status in ('processing', 'ready_for_validation', 'held', 'invalid')),
    add constraint shift_extractions_check check (
        (status = 'processing' and details is null and reason is null and finished_at is null)
        or (status = 'ready_for_validation' and details is not null and reason is null and finished_at is not null)
        or (status in ('held', 'invalid') and details is null and reason is not null
            and finished_at is not null and (status = 'held' or reason = 'multiple_shifts'))
    ),
    add constraint shift_extractions_hold_reply_status_check check (
        (hold_reply_status = 'not_required' and hold_reply_failure_reason is null)
        or (status in ('held', 'invalid') and (
            (hold_reply_status in ('pending', 'sent') and hold_reply_failure_reason is null)
            or (hold_reply_status in ('uncertain', 'failed') and hold_reply_failure_reason is not null)
        ))
    );

create trigger queue_shift_extraction_invalid_reply
before update of status on public.shift_extractions
for each row
when (old.status = 'processing' and new.status = 'invalid')
execute function public.queue_shift_extraction_hold_reply();
