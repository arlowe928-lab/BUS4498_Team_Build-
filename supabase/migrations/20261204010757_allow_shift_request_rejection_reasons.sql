-- T1 queues a GroupMe correction after saving an invalid request.
alter table public.shift_extractions
    drop constraint shift_extractions_check,
    add constraint shift_extractions_check check (
        (status = 'processing' and details is null and reason is null and finished_at is null)
        or (status = 'ready_for_validation' and details is not null and reason is null and finished_at is not null)
        or (status in ('held', 'invalid') and details is null and reason is not null
            and finished_at is not null
            and (status = 'held' or reason in ('multiple_shifts', 'outside_working_hours', 'past_shift_date')))
    );
