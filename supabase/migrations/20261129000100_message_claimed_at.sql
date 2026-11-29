-- When a sender claimed a message (status 'sending'). Lets the worker put
-- back messages whose sender crashed mid-send, without touching sends that
-- are still in progress.
alter table public.messages add column claimed_at timestamptz;
create index messages_sending_idx on public.messages(claimed_at) where status = 'sending';
