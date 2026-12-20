-- Tumbler's gold star in the admin scorecard (20 Dec 2026, Alec: Tumbler goes daily from 21 Dec). insights.scorecard_window
-- written out in full from its live definition (pg_get_functiondef, 20 Dec 2026) with one line added: word-tumbler earns
-- gold when solved in 20 s or less, as dn-core.js GOLD (about one finish in ten: p10 19 s over 222 finishes).
-- Grants are kept by CREATE OR REPLACE. Rollback: rerun the function without the word-tumbler line.

CREATE OR REPLACE FUNCTION insights.scorecard_window(p_from date, p_to date, p_bands jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with
  pl as (
    select anon_id, item_path, day,
      substring(item_path, '^reports/\d{4}-\d{2}-\d{2}-([a-z]+-[a-z]+)') as slug,
      substring(item_path, '^reports/(\d{4}-\d{2}-\d{2})')::date as pdate,
      outcome, solve_secs, help_used, score, got, of_n, words, mistakes
    from insights.page_loads_mat
    where section = 'puzzles' and started and day between p_from and p_to and item_path ~ '^reports/\d{4}-\d{2}-\d{2}-'),
  pp as (
    select slug, anon_id, item_path, min(pdate) as pdate,
      coalesce(bool_or(outcome = 'solved'), false) as solved,
      coalesce(bool_or(outcome = 'failed'), false) as failed,
      coalesce(bool_or(outcome = 'scored'), false) as scored,
      min(solve_secs) filter (where outcome = 'solved') as secs,
      max(score) filter (where outcome = 'scored') as score,
      max(got) filter (where outcome = 'scored') as got,
      max(of_n) as of_n,
      max(words) filter (where outcome = 'scored') as words,
      min(mistakes) filter (where outcome in ('solved', 'failed')) as mistakes,
      coalesce(bool_or(coalesce(help_used, 0) > 0), false) as helped
    from pl where slug is not null group by 1, 2, 3),
  g as (
    select pp.*, (solved or scored) as finished,
      case slug
        when 'crossword-mini' then solved and secs <= 40 and not helped
        when 'logic-doku'     then solved and secs <= 30
        when 'logic-sweep'    then solved and secs <= 30
        when 'logic-path'     then solved and secs <= 20
        when 'logic-tally'    then solved and secs <= 60
        when 'word-tumbler'   then solved and secs <= 20
        when 'word-link'      then solved and mistakes = 0 and secs <= 60
        when 'word-tangle'    then score >= 40
        when 'geo-borders'    then got = 10
        when 'quiz-reckon'    then score >= 750
      end as gold
    from pp),
  allp as (select count(distinct anon_id) as n from pl),
  days as (select slug, anon_id, count(distinct day) as d from pl where slug is not null group by 1, 2),
  t as (
    select slug,
      count(distinct anon_id) as players, count(*) as attempts,
      count(*) filter (where finished) as finishes,
      round(100.0 * count(*) filter (where finished) / count(*))::int as pct_finished,
      round(100.0 * count(*) filter (where failed and not solved) / count(*))::int as pct_failed,
      round(100.0 * count(*) filter (where not finished and not failed) / count(*))::int as pct_unfinished,
      case when count(*) filter (where solved or failed) > 0
        then round(100.0 * count(*) filter (where solved) / count(*) filter (where solved or failed))::int end as pct_won,
      percentile_disc(0.5) within group (order by secs) as med_secs,
      percentile_disc(0.75) within group (order by secs) as p75_secs,
      percentile_disc(0.9) within group (order by secs) as p90_secs,
      percentile_disc(0.5) within group (order by score) as med_score,
      round(avg(score))::int as mean_score,
      percentile_disc(0.5) within group (order by got) as med_got,
      max(of_n) as of_n,
      percentile_disc(0.5) within group (order by words) as med_words,
      round(avg(mistakes)::numeric, 2) as avg_mistakes,
      round(100.0 * count(*) filter (where helped) / count(*))::int as pct_help,
      count(*) filter (where gold) as gold,
      case when count(*) filter (where finished) > 0
        then round(100.0 * count(*) filter (where gold) / count(*) filter (where finished), 1) end as pct_gold
    from g group by slug),
  r as (select slug, round(100.0 * count(*) filter (where d >= 2) / count(*))::int as pct_returning from days group by slug),
  pz as (
    select slug, item_path as path, min(pdate) as date, count(*) as players,
      round(100.0 * count(*) filter (where finished) / count(*))::int as pct_finished,
      case when count(*) filter (where solved or failed) > 0
        then round(100.0 * count(*) filter (where solved) / count(*) filter (where solved or failed))::int end as pct_won,
      percentile_disc(0.5) within group (order by secs) as med_secs,
      percentile_disc(0.5) within group (order by score) as med_score
    from g where pdate between p_from and p_to group by 1, 2 having count(*) >= 5),
  bands as (
    select g.slug, b.value as band, count(*) as attempts,
      round(100.0 * count(*) filter (where finished) / count(*))::int as pct_finished,
      percentile_disc(0.5) within group (order by secs) as med_secs,
      percentile_disc(0.75) within group (order by secs) as p75_secs,
      percentile_disc(0.9) within group (order by secs) as p90_secs
    from g join jsonb_each_text(coalesce(p_bands, '{}'::jsonb)) b on b.key = g.item_path
    group by 1, 2)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'players', (select n from allp),
    'types', (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object(
        'pct_returning', r.pct_returning,
        'pct_of_players', case when (select n from allp) > 0 then round(100.0 * t.players / (select n from allp))::int end)
      order by t.slug), '[]'::jsonb) from t left join r using (slug)),
    'puzzles', (select coalesce(jsonb_agg(to_jsonb(pz) order by pz.date, pz.slug), '[]'::jsonb) from pz),
    'bands', (select coalesce(jsonb_agg(to_jsonb(bands) order by bands.slug, bands.band), '[]'::jsonb) from bands));
$function$;
