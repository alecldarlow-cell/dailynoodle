-- 27 Dec 2026: the admin page's Trax tab (Alec: a dashboard on the admin page that measures published market benchmarks).
-- One new read-only function. It reads trax.laps (laps players chose to share) and answers counts only: never an install number,
-- an id or a thumb line. Nothing else changes. Undo: drop function public.admin_trax(text);
-- Which copy of the app a lap came from is in its version: Google Play builds are numbered from 1000, hand-given test builds below
-- that, and the iPhone sends its version without a build number.
create or replace function public.admin_trax(p_copy text default 'play')
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare out jsonb; today date := (now() at time zone 'Europe/London')::date;
begin
  perform insights.admin_check(null, null);
  if p_copy is null or p_copy not in ('play', 'iphone', 'test') then raise exception 'bad_copy'; end if;
  with
  every as (
    select t.id, t.install, t.got_at, (t.got_at at time zone 'Europe/London')::date as day, t.track, t.done, t.falls, t.hits,
      coalesce(t.medal, '') as medal, t.fps, least(coalesce(t.lap_time, 0), 600) as secs, t.app, t.info,
      case when t.app ~ ' build [0-9]{4,}$' then 'play' when t.app ~ ' build [0-9]{1,3}$' then 'test' else 'iphone' end as copy
    from trax.laps t where t.track <> 'speed-test'),
  l as (select * from every where copy = p_copy),
  phones as (select install, min(day) as first_day, max(got_at) as last_at, count(distinct day) as days from l group by install),
  -- how the first visits went, as each phone last told it
  fv as (select distinct on (install) install, info->'set'->'first' as f from l
         where jsonb_typeof(info->'set'->'first') = 'object' order by install, got_at desc),
  v as (select install,
      case when jsonb_typeof(f->'starts') = 'number' then (f->>'starts')::numeric end as starts,
      case when jsonb_typeof(f->'days') = 'number' then (f->>'days')::numeric end as days,
      case when jsonb_typeof(f->'back') = 'number' then (f->>'back')::numeric end as back,
      case when jsonb_typeof(f->'touch') = 'number' then (f->>'touch')::numeric end as touch,
      case when jsonb_typeof(f->'done') = 'number' then (f->>'done')::numeric end as done,
      case when jsonb_typeof(f->'medal') = 'number' then (f->>'medal')::numeric end as medal,
      case when jsonb_typeof(f->'second') = 'number' then (f->>'second')::numeric end as second,
      case when jsonb_typeof(f->'medal_lap') = 'number' then (f->>'medal_lap')::numeric end as medal_lap from fv),
  -- one row a phone: came back exactly one day, and exactly seven days, after its first (the usual meaning of D1 and D7).
  -- D1 counts from the first opening where the phone says so, else from its first shared lap.
  coh as (select p.install, p.first_day,
      case when v.install is not null then coalesce(v.back = 1, false)
           else exists (select 1 from l where l.install = p.install and l.day = p.first_day + 1) end as d1,
      exists (select 1 from l where l.install = p.install and l.day = p.first_day + 7) as d7
    from phones p left join v using (install)),
  pd as (select install, day, sum(secs) as secs, count(*) as laps from l group by install, day),
  dates as (select g::date as day from generate_series(greatest(today - 30, coalesce((select min(day) from l), today)), today, interval '1 day') g),
  daily as (select d.day, count(pd.install) as phones, coalesce(sum(pd.laps), 0) as laps,
      (select count(*) from phones p where p.first_day = d.day) as new
    from dates d left join pd on pd.day = d.day group by d.day),
  last_lap as (select distinct on (install) install, case when track like 'daily-%' then 'daily' else track end as track, got_at from l order by install, got_at desc),
  tracks as (select x.track, count(distinct x.install) as phones, count(*) as goes, count(*) filter (where x.done) as finished,
      count(*) filter (where x.done and x.medal <> '') as medals, count(*) filter (where x.done and x.medal in ('gold', 'trax')) as gold,
      count(distinct x.install) filter (where x.done and x.medal <> '') as phones_medal,
      count(*) filter (where x.falls > 0) as fell,
      round((percentile_cont(0.5) within group (order by x.secs) filter (where x.done))::numeric, 1) as med_secs,
      (select count(*) from last_lap y where y.track = x.track and y.got_at < now() - interval '7 days') as stopped
    from (select case when l.track like 'daily-%' then 'daily' else l.track end as track, l.install, l.done, l.medal, l.falls, l.secs from l) x
    group by x.track),
  models as (select left(coalesce(info->>'android', 'Not said'), 60) as model, count(distinct install) as phones, count(*) as laps,
      round(avg(fps)::numeric, 0) as fps, count(*) filter (where fps < 30) as slow30, count(*) filter (where fps < 20) as slow20
    from l where fps is not null group by 1)
  select jsonb_build_object(
    'copy', p_copy, 'today', today, 'generated_at', now(),
    'copies', (select jsonb_object_agg(c, (select jsonb_build_object('phones', count(distinct e.install), 'laps', count(*)) from every e where e.copy = c))
               from unnest(array['play', 'iphone', 'test']) c),
    'phones', (select count(*) from phones), 'laps', (select count(*) from l),
    'first_day', (select min(first_day) from phones), 'last_at', (select max(last_at) from phones),
    'phones_7', (select count(distinct install) from l where day > today - 7),
    'phones_today', (select count(distinct install) from l where day = today),
    'daily', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day), '[]'::jsonb) from daily d),
    'd1', (select jsonb_build_object('n', count(*) filter (where first_day < today - 1), 'k', count(*) filter (where first_day < today - 1 and d1)) from coh),
    'd7', (select jsonb_build_object('n', count(*) filter (where first_day < today - 7), 'k', count(*) filter (where first_day < today - 7 and d7)) from coh),
    'stick', (select jsonb_build_object('days', count(*), 'avg_daily', round(avg(phones), 2),
        'phones_30', (select count(distinct install) from l where day between today - 30 and today - 1)) from daily where day < today),
    'opens', (select jsonb_build_object('n', count(*), 'per_day', round(sum(starts) / nullif(sum(days), 0), 2)) from v where starts is not null and days > 0),
    'drive', (select jsonb_build_object('n', count(*), 'mins', round((avg(secs) / 60)::numeric, 1), 'laps', round(avg(laps), 1)) from pd where day > today - 30),
    'first', (select jsonb_build_object('n', count(*),
        'touch', count(touch), 'touch_60', count(*) filter (where touch <= 60), 'done', count(done), 'medal', count(medal), 'second', count(second), 'back', count(back),
        'touch_s', round((percentile_cont(0.5) within group (order by touch))::numeric), 'done_s', round((percentile_cont(0.5) within group (order by done))::numeric),
        'medal_s', round((percentile_cont(0.5) within group (order by medal))::numeric), 'second_s', round((percentile_cont(0.5) within group (order by second))::numeric),
        'medal_lap', round((percentile_cont(0.5) within group (order by medal_lap))::numeric)) from v),
    'fps', (select jsonb_build_object('n', count(*), 'phones', count(distinct install), 'avg', round(avg(fps)::numeric, 0),
        'slow30', count(*) filter (where fps < 30), 'slow20', count(*) filter (where fps < 20), 'smooth', count(*) filter (where fps >= 55)) from l where fps is not null),
    'tracks', (select coalesce(jsonb_agg(to_jsonb(t) order by t.goes desc, t.track), '[]'::jsonb) from tracks t),
    'models', (select coalesce(jsonb_agg(to_jsonb(m) order by m.fps, m.model), '[]'::jsonb) from (select * from models order by fps, model limit 40) m)
  ) into out;
  return out;
end $function$;
revoke all on function public.admin_trax(text) from public, anon;
grant execute on function public.admin_trax(text) to authenticated;
