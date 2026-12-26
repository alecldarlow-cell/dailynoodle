-- Abuse caps on the three functions anyone can call without signing in (5 Dec 2026, Alec's
-- go-ahead after the security review: project doc claude/security-review-2026-12-05.md).
--
-- Before this, public.log_events had no limit at all, and public.lab_vote and
-- public.log_app_error only a site-wide hourly cap, which one caller could fill to shut
-- everyone else out. A script could have filled the free plan's 500 MB with events, or
-- stuffed a Lab vote.
--
--   * board.rate: one row per caller address (the salted board.ip_hash(), never the address
--     itself), action and clock hour, holding a count. RLS on, no grants. Rows older than two
--     days are pruned as it goes.
--   * board.throttle(act, weight, ip_cap, site_cap): true and counted if this caller and the
--     whole site are both still under their caps for this hour, else false and not counted.
--   * log_events: at most `ip_events_hour` events an hour from one address (600) and
--     `site_events_hour` from everyone (10,000; the busiest real hour to date was 344, and the
--     busiest device 290 in a day). Over the cap the batch is dropped and 0 returned, which
--     the tracker already treats as nothing to do. Batches are counted before validation.
--   * lab_vote: `ip_vote_hour` (30) an address; the old 600 site-wide stays.
--   * log_app_error: `ip_apperr_hour` (60) an address; the old 300 site-wide stays.
--   The four numbers live in board.settings 'limits' with the league limits, so they can be
--   changed without a migration. Function bodies are otherwise as live on 5 Dec 2026.
--
-- Sign-in sync needed nothing: sync.saves already refuses unknown keys and documents over
-- 256 KB (sync_key_allowed, sync_doc_size).
--
-- Applied to the live database 5 Dec 2026 (migration abuse_caps), then checked there in a
-- rolled-back transaction: a batch at the cap is kept, the next is dropped.
-- Safe to re-run. Rollback: re-apply the three functions from 2026-10-20-admin-live-definitions.sql
-- (log_events), 2026-11-20-lab-cryptic.sql (lab_vote) and 2026-11-05-app-errors.sql
-- (log_app_error), then drop board.throttle and board.rate.

create table if not exists board.rate (
  ip_hash text        not null,
  action  text        not null check (action ~ '^[a-z_]{3,20}$'),
  hour    timestamptz not null,
  n       integer     not null default 0,
  primary key (action, hour, ip_hash)
);
alter table board.rate enable row level security;
revoke all on board.rate from public, anon, authenticated;

update board.settings
   set value = '{"ip_events_hour": 600, "site_events_hour": 10000, "ip_vote_hour": 30, "ip_apperr_hour": 60}'::jsonb || value
 where key = 'limits';

create or replace function board.throttle(act text, weight integer, ip_cap integer, site_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me text := coalesce(board.ip_hash(), 'unknown');
        h timestamptz := date_trunc('hour', now());
        w integer := greatest(coalesce(weight, 1), 1);
        mine integer; total bigint;
begin
  select coalesce(sum(n), 0) into total from board.rate where action = act and hour = h;
  if site_cap is not null and total + w > site_cap then return false; end if;
  select coalesce(max(n), 0) into mine from board.rate where action = act and hour = h and ip_hash = me;
  if ip_cap is not null and mine + w > ip_cap then return false; end if;
  insert into board.rate as r (ip_hash, action, hour, n) values (me, act, h, w)
  on conflict (action, hour, ip_hash) do update set n = r.n + excluded.n;
  if random() < 0.02 then delete from board.rate where hour < now() - interval '2 days'; end if;
  return true;
end $$;
revoke all on function board.throttle(text, integer, integer, integer) from public, anon, authenticated;

create or replace function public.log_events(batch jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) > 25 then
    raise exception 'bad batch';
  end if;
  if jsonb_array_length(batch) = 0 then return 0; end if;
  if not board.throttle('events', jsonb_array_length(batch),
                        coalesce(board.lim('ip_events_hour'), 600), coalesce(board.lim('site_events_hour'), 10000)) then
    return 0;
  end if;
  insert into public.events (anon_id, session_id, section, event, item_path, props)
  select (e->>'a')::uuid, (e->>'s')::uuid, e->>'sec', e->>'ev',
         left(e->>'p', 200),
         case when jsonb_typeof(e->'x') = 'object' and pg_column_size(e->'x') < 2048
              then e->'x' else '{}'::jsonb end
  from jsonb_array_elements(batch) e
  where jsonb_typeof(e) = 'object'
    and e->>'a' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and e->>'s' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and e->>'sec' in ('news','puzzles','games','site')
    and e->>'ev' ~ '^[a-z_]{3,40}$';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.lab_vote(p_anon uuid, p_type text, p_vote boolean, p_source text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  if p_type is null or p_type not in ('tilt', 'redact', 'tumbler', 'cryptic') or p_vote is null
     or p_source is null or p_source not in ('web', 'app') then
    return false;
  end if;
  who := case when auth.uid() is not null then 'u:' || auth.uid()::text
              when p_anon is not null then 'a:' || p_anon::text end;
  if who is null then return false; end if;
  if (select count(*) from insights.lab_votes where at > now() - interval '1 hour') >= 600 then
    return false;
  end if;
  if not board.throttle('vote', 1, coalesce(board.lim('ip_vote_hour'), 30), null) then
    return false;
  end if;
  insert into insights.lab_votes (voter, type, vote, source)
  values (who, p_type, p_vote, p_source)
  on conflict (voter, type) do update
    set vote = excluded.vote, source = excluded.source, at = now();
  return true;
end $$;

create or replace function public.log_app_error(p jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) <> 'object' or coalesce(p->>'kind', '') !~ '^[a-z_]{3,20}$'
     or coalesce(p->>'message', '') = '' then
    return false;
  end if;
  if (select count(*) from insights.app_errors where at > now() - interval '1 hour') >= 300 then
    return false;
  end if;
  if not board.throttle('apperr', 1, coalesce(board.lim('ip_apperr_hour'), 60), null) then
    return false;
  end if;
  delete from insights.app_errors where at < now() - interval '90 days';
  insert into insights.app_errors (kind, message, stack, screen, version, update_id, platform)
  values (p->>'kind', left(p->>'message', 300), left(p->>'stack', 1500), left(p->>'screen', 100),
          left(p->>'version', 20), left(p->>'update', 20), left(p->>'platform', 20));
  return true;
end $$;
