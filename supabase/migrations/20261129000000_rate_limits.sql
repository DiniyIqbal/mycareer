-- Rate limits for public endpoints (application form, data requests). A
-- fixed-window counter in Postgres, so limits hold across every serverless
-- instance. Keys contain only hashes (an IP address is personal data).

create table public.rate_limits (
  key           text        not null,
  window_start  timestamptz not null,
  hits          int         not null default 1,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;  -- no policies: server only
revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

-- Counts one hit and says whether it is within the limit. Atomic, so
-- parallel requests cannot slip past it.
create or replace function public.hit_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits   int;
begin
  insert into public.rate_limits as r (key, window_start) values (p_key, v_window)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

-- Old windows are cleared by the daily retention job.
create or replace function public.purge_rate_limits()
returns int language sql security definer set search_path = '' as $$
  with d as (delete from public.rate_limits where window_start < now() - interval '2 days' returning 1)
  select count(*)::int from d;
$$;
revoke execute on function public.purge_rate_limits() from public, anon, authenticated;
grant execute on function public.purge_rate_limits() to service_role;
