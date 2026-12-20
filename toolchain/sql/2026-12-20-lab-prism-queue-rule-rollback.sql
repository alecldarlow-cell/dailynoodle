-- Rollback for 2026-12-20-lab-prism-queue-rule.sql: the five objects exactly as they were on live before it
-- (read 20 Dec 2026). Run with: delete from sync.saves where key ~ '^digi-(prism|queue|rule)-'; first.

CREATE OR REPLACE FUNCTION public.lab_vote(p_anon uuid, p_type text, p_vote boolean, p_source text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_lab(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me text := lower(coalesce(auth.jwt()->>'email', ''));
  out jsonb;
begin
  if me = '' or not exists (select 1 from insights.admins a where lower(a.email) = me) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'bad_range';
  end if;
  with plays as (
    select substring(item_path, '(logic-tilt|word-redact|word-tumbler|word-cryptic)') as slug,
           anon_id, day, started, outcome, solve_secs
    from insights.page_loads
    where section = 'puzzles' and day between p_from and p_to
      and item_path ~ '(logic-tilt|word-redact|word-tumbler|word-cryptic)'
  ),
  p as (
    select case slug when 'logic-tilt' then 'tilt' when 'word-redact' then 'redact' when 'word-tumbler' then 'tumbler' else 'cryptic' end as type,
      count(distinct anon_id) as players,
      count(distinct anon_id) filter (where started) as starters,
      count(distinct anon_id) filter (where outcome is not null) as finishers,
      count(*) filter (where started) as starts,
      count(*) filter (where outcome is not null) as finishes,
      count(*) filter (where started and outcome is null) as abandons,
      (percentile_cont(0.5) within group (order by solve_secs::double precision)
         filter (where outcome = 'solved'))::integer as median_solve_secs
    from plays group by 1
  ),
  pp as (
    select case slug when 'logic-tilt' then 'tilt' when 'word-redact' then 'redact' when 'word-tumbler' then 'tumbler' else 'cryptic' end as type,
      anon_id, count(distinct day) as days
    from plays where started group by 1, 2
  ),
  r as (
    select type,
      count(*) filter (where days >= 2) as returners,
      count(*) filter (where days >= 3) as regulars,
      round(avg(days)::numeric, 1) as avg_days
    from pp group by type
  ),
  d as (
    select case slug when 'logic-tilt' then 'tilt' when 'word-redact' then 'redact' when 'word-tumbler' then 'tumbler' else 'cryptic' end as type,
      count(distinct day) as trial_days
    from plays where started group by 1
  ),
  v as (
    select type,
      count(*) filter (where vote) as yes,
      count(*) filter (where not vote) as no,
      count(*) filter (where vote and source = 'app') as yes_app,
      count(*) filter (where not vote and source = 'app') as no_app,
      count(*) filter (where vote and source = 'web') as yes_web,
      count(*) filter (where not vote and source = 'web') as no_web
    from insights.lab_votes
    where (at at time zone 'Europe/London')::date between p_from and p_to
    group by type
  ),
  t as (select unnest(array['tilt', 'redact', 'tumbler', 'cryptic']) as type)
  select coalesce(jsonb_agg(jsonb_build_object(
      'type', t.type,
      'players', coalesce(p.players, 0), 'starters', coalesce(p.starters, 0),
      'finishers', coalesce(p.finishers, 0),
      'starts', coalesce(p.starts, 0), 'finishes', coalesce(p.finishes, 0),
      'abandons', coalesce(p.abandons, 0),
      'pct_abandoned', case when coalesce(p.starts, 0) > 0
                            then round(100.0 * p.abandons / p.starts)::int end,
      'median_solve_secs', p.median_solve_secs,
      'pct_finished', case when coalesce(p.starters, 0) > 0
                           then round(100.0 * p.finishers / p.starters)::int end,
      'trial_days', coalesce(d.trial_days, 0),
      'returners', coalesce(r.returners, 0), 'regulars', coalesce(r.regulars, 0),
      'pct_returned', case when coalesce(p.starters, 0) > 0
                           then round(100.0 * coalesce(r.returners, 0) / p.starters)::int end,
      'avg_days', r.avg_days,
      'yes', coalesce(v.yes, 0), 'no', coalesce(v.no, 0),
      'pct_yes', case when coalesce(v.yes, 0) + coalesce(v.no, 0) > 0
                      then round(100.0 * v.yes / (v.yes + v.no))::int end,
      'app', jsonb_build_object('yes', coalesce(v.yes_app, 0), 'no', coalesce(v.no_app, 0)),
      'web', jsonb_build_object('yes', coalesce(v.yes_web, 0), 'no', coalesce(v.no_web, 0))
    ) order by t.type), '[]'::jsonb)
  into out
  from t left join p using (type) left join v using (type) left join r using (type) left join d using (type);
  return jsonb_build_object('from', p_from, 'to', p_to, 'types', out);
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_dashboard(p_from date, p_to date, p_ghosts boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me text := lower(coalesce(auth.jwt()->>'email', ''));
  out jsonb;
begin
  if me = '' or not exists (select 1 from insights.admins a where lower(a.email) = me) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'bad_range';
  end if;

  with
  gh as (
    select anon_id from insights.ev group by anon_id
    having count(distinct pv) filter (where event = 'page_view') <= 1
       and bool_and(event in ('page_view', 'page_exit'))
  ),
  ev as (select e.*, case when e.item_path = 'index.html' and (e.day < date '2026-11-22' or e.section = 'news') then 'site' else e.section end as rsec
         from insights.ev e where day between p_from and p_to
         and (p_ghosts or not exists (select 1 from gh where gh.anon_id = e.anon_id))),
  pl as (select *, item_path ~ '(word-tangle|geo-borders|quiz-reckon)' as is_scored from insights.page_loads p where day between p_from and p_to
         and (p_ghosts or not exists (select 1 from gh where gh.anon_id = p.anon_id))),
  firsts as (select anon_id, min(day) as first_day from insights.ev e
             where p_ghosts or not exists (select 1 from gh where gh.anon_id = e.anon_id)
             group by anon_id),
  rd as (select anon_id, min(day) as d0, max(day) as d1, count(distinct day) as days from ev group by anon_id),
  kpi as (
    select
      (select count(*) from rd) as readers,
      (select count(*) from rd join firsts f using (anon_id) where f.first_day between p_from and p_to) as new_readers,
      (select count(*) from rd join firsts f using (anon_id) where f.first_day < rd.d1) as returning_readers,
      (select count(distinct pv) from ev where event = 'page_view') as page_loads,
      (select count(distinct session_id) from ev) as visits,
      (select round(avg(secs)) from pl where section = 'news' and secs is not null) as avg_article_secs,
      (select percentile_cont(0.5) within group (order by secs)::int from pl where section = 'news' and secs is not null) as median_article_secs,
      (select round(100.0 * count(*) filter (where depth >= 75) / nullif(count(depth), 0)) from pl where section = 'news') as pct_articles_read_75,
      (select count(*) from pl where section = 'news') as article_opens,
      (select count(distinct anon_id) from pl where section = 'news') as article_readers,
      (select count(*) from pl where section = 'puzzles' and started) as puzzle_starts,
      (select count(*) from pl where section = 'puzzles' and started and not is_scored) as solvable_starts,
      (select count(*) from pl where section = 'puzzles' and outcome = 'solved') as puzzles_solved,
      (select count(*) from pl where section = 'puzzles' and outcome = 'scored') as puzzles_scored,
      (select count(*) from ev where event = 'game_start') as game_runs,
      (select count(*) from ev) as events
  ),
  days as (select d::date as day from generate_series(p_from, p_to, interval '1 day') d),
  daily as (
    select d.day,
      count(distinct e.anon_id) as readers,
      count(distinct e.anon_id) filter (where f.first_day = d.day) as new_readers,
      count(distinct e.pv) filter (where e.event = 'page_view') as page_loads,
      count(distinct e.anon_id) filter (where e.rsec = 'news') as news,
      count(distinct e.anon_id) filter (where e.rsec = 'puzzles') as puzzles,
      count(distinct e.anon_id) filter (where e.rsec = 'games') as games,
      count(*) filter (where e.event = 'puzzle_end' and e.props->>'outcome' = 'solved'
                         and e.item_path !~ '(word-tangle|geo-borders|quiz-reckon)') as solved
    from days d
    left join ev e on e.day = d.day
    left join firsts f on f.anon_id = e.anon_id
    group by d.day order by d.day
  ),
  items as (
    select item_path, section, max(topic) as topic,
      count(distinct anon_id) as readers, count(*) as page_loads,
      percentile_cont(0.5) within group (order by secs)::int as median_secs,
      round(100.0 * count(*) filter (where depth >= 75) / nullif(count(depth), 0))::int as pct_read_75,
      round(100.0 * count(*) filter (where secs < 10) / nullif(count(secs), 0))::int as pct_bounced,
      sum(charts_seen)::int as charts_seen, sum(sources_opened)::int as sources_opened,
      count(*) filter (where started) as starts,
      count(*) filter (where outcome = 'solved') as solved,
      count(*) filter (where outcome = 'failed') as failed,
      count(*) filter (where outcome = 'revealed') as revealed,
      count(*) filter (where outcome = 'scored') as scored,
      bool_or(is_scored) as is_scored,
      case when bool_or(is_scored) then null else
        round(100.0 * count(*) filter (where outcome = 'solved') / nullif(count(*) filter (where started), 0))::int end as pct_solved,
      percentile_cont(0.5) within group (order by solve_secs) filter (where outcome = 'solved')::int as median_solve_secs,
      percentile_cont(0.5) within group (order by score)::int as median_score,
      percentile_cont(0.5) within group (order by got)::int as median_got,
      max(of_n) as of_n,
      percentile_cont(0.5) within group (order by words)::int as median_words,
      round(avg(mistakes), 1) as avg_mistakes
    from pl group by item_path, section
  ),
  ptypes as (
    select substring(item_path from '(crossword-mini|logic-doku|logic-path|logic-sweep|word-link|geo-borders|word-tangle|quiz-reckon|logic-tally|logic-tilt|word-redact|word-tumbler|word-cryptic)') as type,
      bool_or(is_scored) as is_scored,
      count(distinct anon_id) as players, count(*) as page_loads,
      count(*) filter (where started) as starts,
      count(*) filter (where outcome = 'solved') as solved,
      count(*) filter (where outcome = 'failed') as failed,
      count(*) filter (where outcome = 'revealed') as revealed,
      count(*) filter (where outcome = 'scored') as scored,
      count(*) filter (where started and outcome is null) as abandoned,
      percentile_cont(0.5) within group (order by solve_secs) filter (where outcome = 'solved')::int as median_solve_secs,
      count(*) filter (where help_used > 0) as used_help,
      count(*) filter (where outcome is not null) as finished,
      percentile_cont(0.5) within group (order by score)::int as median_score,
      percentile_cont(0.5) within group (order by got)::int as median_got,
      max(of_n) as of_n,
      percentile_cont(0.5) within group (order by words)::int as median_words,
      round(avg(mistakes), 1) as avg_mistakes,
      count(score) + count(got) + count(words) + count(mistakes) as results_recorded
    from pl where section = 'puzzles' group by 1
  ),
  games as (
    select game, count(distinct anon_id) as players,
      count(*) filter (where event = 'game_start') as runs,
      count(*) filter (where event = 'game_end' and win is true) as wins,
      count(*) filter (where event = 'game_end' and win is false) as losses,
      greatest(count(*) filter (where event = 'game_start') - count(*) filter (where event = 'game_end'), 0) as abandoned,
      max(lvl) as furthest,
      round(avg(lvl) filter (where event = 'game_end'), 1) as avg_end,
      percentile_cont(0.5) within group (order by secs) filter (where event = 'game_end')::int as median_secs
    from (
      select anon_id, event, props->>'game' as game,
        case when props->'win' = 'true'::jsonb then true when props->'win' = 'false'::jsonb then false end as win,
        case when coalesce(props->>'level', props->>'headland') ~ '^[0-9]{1,6}$'
             then coalesce(props->>'level', props->>'headland')::int end as lvl,
        case when props->>'secs' ~ '^[0-9]{1,7}$' then (props->>'secs')::int end as secs
      from ev where event in ('game_start','game_end')
    ) g
    group by game
  ),
  sections as (
    select rsec as section, count(distinct anon_id) as readers, count(distinct pv) filter (where event = 'page_view') as page_loads
    from ev where rsec in ('news','puzzles','games') group by rsec
  ),
  mixes as (
    select concat_ws(' + ', case when n then 'News' end, case when p then 'Puzzles' end, case when g then 'Games' end) as mix, count(*) as readers
    from (select anon_id, bool_or(rsec='news') n, bool_or(rsec='puzzles') p, bool_or(rsec='games') g
          from ev group by anon_id) r
    where n or p or g group by 1
  ),
  fronts as (
    select case when item_path = 'index.html' and day >= date '2026-11-22' and section = 'puzzles' then 'puzzles.html'
                when item_path = 'index.html' and day >= date '2026-11-22' and section = 'games' then 'games.html'
                else item_path end as page,
      count(distinct anon_id) as readers, count(distinct pv) as page_loads
    from ev where event = 'page_view' and item_path in ('index.html', 'puzzles.html', 'games.html') group by 1
  ),
  cards as (
    select section, props->>'to' as item_path, count(*) as taps, count(distinct anon_id) as readers,
      round(avg((props->>'pos')::numeric), 1) as avg_pos
    from ev where event = 'card_click' group by 1, 2
  ),
  positions as (
    select section, least((props->>'pos')::int, 11) as pos, count(*) as taps
    from ev where event = 'card_click' and props->>'pos' ~ '^\d+$' group by 1, 2
  ),
  refs as (
    select case when nullif(props->>'via', '') is not null then 'Shared link (' || (props->>'via') || ')'
                when nullif(props->>'app', '') is not null then 'In-app browser: ' || (props->>'app')
                when nullif(props->>'ref', '') is not null then props->>'ref'
                else 'Direct or internal' end as source,
      count(distinct anon_id) as readers, count(*) as page_loads
    from ev where event = 'page_view' group by 1
  ),
  devices as (
    select coalesce(props->>'screen', 'unknown') as screen, count(distinct anon_id) as readers
    from ev where event = 'page_view' group by 1
  ),
  cohorts as (
    select date_trunc('week', f.first_day)::date as week, count(*) as new_readers,
      count(*) filter (where r.days_all > 1) as came_back
    from firsts f
    join (select anon_id, count(distinct day) as days_all from insights.ev group by anon_id) r using (anon_id)
    where f.first_day between p_from and p_to
    group by 1 order by 1
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'generated_at', now(),
    'kpis', (select to_jsonb(kpi) from kpi),
    'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily), '[]'),
    'items', coalesce((select jsonb_agg(to_jsonb(items)) from items), '[]'),
    'puzzle_types', coalesce((select jsonb_agg(to_jsonb(ptypes)) from ptypes where type is not null), '[]'),
    'games', coalesce((select jsonb_agg(to_jsonb(games)) from games where game is not null), '[]'),
    'sections', coalesce((select jsonb_agg(to_jsonb(sections)) from sections), '[]'),
    'mix', coalesce((select jsonb_agg(to_jsonb(mixes)) from mixes), '[]'),
    'front_pages', coalesce((select jsonb_agg(to_jsonb(fronts)) from fronts), '[]'),
    'cards', coalesce((select jsonb_agg(to_jsonb(cards)) from cards), '[]'),
    'positions', coalesce((select jsonb_agg(to_jsonb(positions)) from positions), '[]'),
    'referrers', coalesce((select jsonb_agg(to_jsonb(refs)) from refs), '[]'),
    'devices', coalesce((select jsonb_agg(to_jsonb(devices)) from devices), '[]'),
    'cohorts', coalesce((select jsonb_agg(to_jsonb(cohorts)) from cohorts), '[]'),
    'excluded_readers', (select count(*) from insights.excluded_readers),
    'ghost_readers', (select count(distinct e.anon_id) from insights.ev e join gh using (anon_id) where e.day between p_from and p_to),
    'ghosts_shown', p_ghosts
  ) into out;
  return out;
end $function$
;

create or replace view insights.puzzle_types as  SELECT "substring"(item_path, '(crossword-mini|logic-doku|logic-path|logic-sweep|word-link|geo-borders|word-tangle|quiz-reckon|logic-tally|logic-tilt|word-redact|word-tumbler|word-cryptic)'::text) AS type,
    count(DISTINCT anon_id) AS players,
    count(*) AS page_loads,
    count(*) FILTER (WHERE started) AS starts,
    (round(((100.0 * (count(*) FILTER (WHERE started))::numeric) / (NULLIF(count(*), 0))::numeric)))::integer AS pct_started,
    (round(((100.0 * (count(*) FILTER (WHERE (outcome = 'solved'::text)))::numeric) / (NULLIF(count(*) FILTER (WHERE started), 0))::numeric)))::integer AS pct_solved,
    (round(((100.0 * (count(*) FILTER (WHERE (outcome = 'failed'::text)))::numeric) / (NULLIF(count(*) FILTER (WHERE started), 0))::numeric)))::integer AS pct_failed,
    (round(((100.0 * (count(*) FILTER (WHERE (outcome = 'revealed'::text)))::numeric) / (NULLIF(count(*) FILTER (WHERE started), 0))::numeric)))::integer AS pct_revealed,
    (round(((100.0 * (count(*) FILTER (WHERE (started AND (outcome IS NULL))))::numeric) / (NULLIF(count(*) FILTER (WHERE started), 0))::numeric)))::integer AS pct_abandoned,
    (percentile_cont((0.5)::double precision) WITHIN GROUP (ORDER BY ((solve_secs)::double precision)) FILTER (WHERE (outcome = 'solved'::text)))::integer AS median_solve_secs,
    (round(((100.0 * (count(*) FILTER (WHERE (help_used > 0)))::numeric) / (NULLIF(count(*) FILTER (WHERE (outcome IS NOT NULL)), 0))::numeric)))::integer AS pct_used_help
   FROM insights.page_loads
  WHERE (section = 'puzzles'::text)
  GROUP BY ("substring"(item_path, '(crossword-mini|logic-doku|logic-path|logic-sweep|word-link|geo-borders|word-tangle|quiz-reckon|logic-tally|logic-tilt|word-redact|word-tumbler|word-cryptic)'::text));

alter table sync.saves drop constraint sync_key_allowed;
alter table sync.saves add constraint sync_key_allowed CHECK (((key ~ '^digi-(mini|doku|sweep|path|link|tangle|borders|reckon|tally|tilt|redact|tumbler|cryptic)-(v1|streak)$'::text) OR (key = ANY (ARRAY['noodle-board-v1'::text, 'noodle-lab-votes-v1'::text]))));
