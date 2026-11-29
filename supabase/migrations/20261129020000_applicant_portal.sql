-- Applicant portal: candidates sign in with a one-time emailed link (no
-- password, no Supabase Auth account) and get a short session cookie scoped
-- to one organisation. Both tables hold only hashes of the secrets and are
-- server-only (service role).

create table public.applicant_login_tokens (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organisations(id) on delete cascade,
  email       text not null check (email = lower(email)),
  locale      text not null default 'en' check (locale in ('en', 'ms')),
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '30 minutes',
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create table public.applicant_sessions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organisations(id) on delete cascade,
  email       text not null check (email = lower(email)),
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '7 days',
  created_at  timestamptz not null default now()
);
create index applicant_sessions_email_idx on public.applicant_sessions(org_id, email);

alter table public.applicant_login_tokens enable row level security;
alter table public.applicant_sessions     enable row level security;
revoke all on public.applicant_login_tokens, public.applicant_sessions from anon, authenticated;
grant all on public.applicant_login_tokens, public.applicant_sessions to service_role;

-- Single-use exchange of a login token for a session, atomically.
create or replace function public.redeem_applicant_login(p_token_hash text, p_session_hash text)
returns table (org_id uuid, email text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tok public.applicant_login_tokens;
begin
  update public.applicant_login_tokens t set used_at = now()
   where t.token_hash = p_token_hash and t.used_at is null and t.expires_at > now()
  returning * into v_tok;
  if not found then
    raise exception 'Login link invalid, used or expired' using errcode = 'MC410';
  end if;
  insert into public.applicant_sessions(org_id, email, token_hash) values (v_tok.org_id, v_tok.email, p_session_hash);
  org_id := v_tok.org_id;
  email := v_tok.email;
  return next;
end $$;
revoke execute on function public.redeem_applicant_login(text, text) from public, anon, authenticated;
grant execute on function public.redeem_applicant_login(text, text) to service_role;

-- Old tokens and sessions are cleared by the daily retention job.
create or replace function public.purge_applicant_auth()
returns int language sql security definer set search_path = '' as $$
  with a as (delete from public.applicant_login_tokens where expires_at < now() - interval '1 day' returning 1),
       b as (delete from public.applicant_sessions     where expires_at < now() returning 1)
  select ((select count(*) from a) + (select count(*) from b))::int;
$$;
revoke execute on function public.purge_applicant_auth() from public, anon, authenticated;
grant execute on function public.purge_applicant_auth() to service_role;

-- Erasing a candidate (request or retention) also signs them out.
create or replace function private.candidates_end_sessions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.applicant_sessions where org_id = old.org_id and email = old.email;
  delete from public.applicant_login_tokens where org_id = old.org_id and email = old.email;
  return old;
end $$;
create trigger candidates_end_sessions after delete on public.candidates
  for each row execute function private.candidates_end_sessions();
