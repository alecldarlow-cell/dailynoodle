-- Event archive and retention (18 Dec 2026, Alec). Keeps the free 500 MB database in bounds
-- through 2027 without losing row detail.
--
--   * public.events keeps raw rows for insights.events_retention.keep_months (12): admin's
--     date ranges (up to 400 days) read them.
--   * Each finished UTC month is exported, whole, by the "Event archive" workflow in the private
--     repo alecldarlow-cell/dailynoodle-backups, as a compressed CSV on its release
--     "events-archive". The workflow records a receipt here (insights.events_archive) with the
--     row count and checksum.
--   * The nightly digi-roll-up-old-events job (public.roll_up_old_events) then rolls a month into
--     public.daily_stats and deletes its raw rows only when: the switch prune_enabled is on, the
--     month is older than keep_months, and the month has a receipt whose row count still matches
--     the live rows. Until then nothing is deleted.
--   * Privacy page ("Detailed records are kept for 13 months, then reduced to daily totals"): the
--     13-month backstop below still reduces anything older, receipt or not, and the workflow
--     removes the device and session codes from an archive file once its month is 13 months old.
--
-- Safe to re-run. Applied with apply_migration "events_archive".

create table if not exists insights.events_archive (
  month       date primary key check (month = date_trunc('month', month)::date),  -- first day of the UTC month
  rows        bigint not null check (rows >= 0),
  sha256      text   not null,
  asset       text   not null,              -- file name on the dailynoodle-backups release "events-archive"
  archived_at timestamptz not null default now(),
  stripped_at timestamptz                   -- when the archive copy lost its device/session codes
);

create table if not exists insights.events_retention (
  id            boolean primary key default true check (id),
  keep_months   int     not null default 12 check (keep_months between 3 and 13),
  prune_enabled boolean not null default false,   -- off until Alec approves the first deletion
  updated_at    timestamptz not null default now()
);
insert into insights.events_retention default values on conflict (id) do nothing;

alter table insights.events_archive   enable row level security;
alter table insights.events_retention enable row level security;
revoke all on insights.events_archive, insights.events_retention from anon, authenticated;

-- Roll [p_from, p_to) into daily totals and delete it, as the job always has.
create or replace function public._roll_up_events_range(p_from timestamptz, p_to timestamptz)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  insert into public.daily_stats (day, section, event, item_path, events, browsers)
  select occurred_at::date, section, event, coalesce(item_path, ''), count(*), count(distinct anon_id)
  from public.events
  where occurred_at >= p_from and occurred_at < p_to
  group by 1, 2, 3, 4
  on conflict (day, section, event, item_path) do update
    set events = public.daily_stats.events + excluded.events,
        browsers = greatest(public.daily_stats.browsers, excluded.browsers);
  delete from public.events where occurred_at >= p_from and occurred_at < p_to;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._roll_up_events_range(timestamptz, timestamptz) from public, anon, authenticated;

-- p_now only for tests; the nightly cron job calls it with no argument.
drop function if exists public.roll_up_old_events();
create or replace function public.roll_up_old_events(p_now timestamptz default now())
returns void language plpgsql security definer set search_path = '' as $$
declare
  cfg  insights.events_retention;
  soft timestamptz;
  a    record;
begin
  select * into cfg from insights.events_retention where id;
  -- a month is rolled up once its last day is keep_months old
  soft := p_now - make_interval(months => coalesce(cfg.keep_months, 12));
  if coalesce(cfg.prune_enabled, false) then
    for a in
      select r.month,
             (r.month::timestamp at time zone 'UTC') as m_from,
             ((r.month + interval '1 month')::timestamp at time zone 'UTC') as m_to,
             r.rows
      from insights.events_archive r
      where (r.month + interval '1 month')::timestamp at time zone 'UTC' <= soft
      order by r.month
    loop
      -- only a month whose archive holds every row still here
      if a.rows = (select count(*) from public.events e where e.occurred_at >= a.m_from and e.occurred_at < a.m_to) then
        perform public._roll_up_events_range(a.m_from, a.m_to);
      end if;
    end loop;
  end if;
  -- privacy backstop: detailed records are kept for 13 months at most, archived or not
  perform public._roll_up_events_range('-infinity', date_trunc('day', p_now - interval '13 months'));
end $$;
revoke all on function public.roll_up_old_events(timestamptz) from public, anon, authenticated;

-- What the workflow and admin can read: months with raw rows still live, and their receipts.
create or replace function public.events_archive_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'retention', (select to_jsonb(r) - 'id' from insights.events_retention r where id),
    'months', coalesce((
      select jsonb_agg(jsonb_build_object(
               'month', m.month, 'live_rows', m.n,
               'archived_rows', a.rows, 'archived_at', a.archived_at, 'stripped_at', a.stripped_at)
             order by m.month)
      from (select (date_trunc('month', occurred_at at time zone 'UTC'))::date as month, count(*) n
            from public.events group by 1) m
      left join insights.events_archive a using (month)), '[]'::jsonb));
$$;
revoke all on function public.events_archive_status() from public, anon, authenticated;
