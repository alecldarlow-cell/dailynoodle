-- Prism, Queue and Rule join the Lab (20 Dec 2026, Alec: "Okay to update data base as long as careful").
-- Same shape as 2026-11-20-lab-cryptic.sql. Additive and idempotent: each object is rewritten only if it doesn't
-- already know Prism, and every replacement is counted first, so a function that has drifted from what this
-- expects stops the migration with nothing changed.
--   * lab_vote accepts types 'prism', 'queue', 'rule' (refused before: a vote stayed on the device).
--   * admin_lab reports logic-prism/queue/rule plays and votes beside the other trials.
--   * admin_dashboard and insights.puzzle_types know the three slugs (no blank type).
--   * sync.saves accepts digi-prism|queue|rule-v1 and -streak for signed-in players (dn-sync.js and the app follow).
-- Checked first on live (20 Dec 2026): exactly these five objects name Cryptic, in the text the Cryptic migration left.
-- Rollback: delete from sync.saves where key ~ '^digi-(prism|queue|rule)-';
--           delete from insights.lab_votes where type in ('prism', 'queue', 'rule');
--           then 2026-12-20-lab-prism-queue-rule-rollback.sql (the five objects as they were on live).

do $$
declare d text; c int;
  rx_old text := 'word-cryptic)';
  rx_new text := 'word-cryptic|logic-prism|logic-queue|logic-rule)';
  case_old text := 'when ''word-tumbler'' then ''tumbler'' else ''cryptic'' end';
  case_new text := 'when ''word-tumbler'' then ''tumbler'' when ''word-cryptic'' then ''cryptic'' when ''logic-prism'' then ''prism'' when ''logic-queue'' then ''queue'' else ''rule'' end';
  arr_old text := 'array[''tilt'', ''redact'', ''tumbler'', ''cryptic'']';
  arr_new text := 'array[''tilt'', ''redact'', ''tumbler'', ''cryptic'', ''prism'', ''queue'', ''rule'']';
  list_old text := '(''tilt'', ''redact'', ''tumbler'', ''cryptic'')';
  list_new text := '(''tilt'', ''redact'', ''tumbler'', ''cryptic'', ''prism'', ''queue'', ''rule'')';
begin
  -- lab_vote
  d := pg_get_functiondef('public.lab_vote(uuid,text,boolean,text)'::regprocedure);
  if position(list_new in d) = 0 then
    c := (length(d) - length(replace(d, list_old, ''))) / length(list_old);
    if c <> 1 then raise exception 'lab_vote: expected 1 type list, found %', c; end if;
    execute replace(d, list_old, list_new);
  end if;

  -- admin_lab
  d := pg_get_functiondef('public.admin_lab(date,date)'::regprocedure);
  if position(rx_new in d) = 0 then
    c := (length(d) - length(replace(d, rx_old, ''))) / length(rx_old);
    if c <> 2 then raise exception 'admin_lab: expected 2 slug regexes, found %', c; end if;
    c := (length(d) - length(replace(d, case_old, ''))) / length(case_old);
    if c <> 3 then raise exception 'admin_lab: expected 3 slug cases, found %', c; end if;
    c := (length(d) - length(replace(d, arr_old, ''))) / length(arr_old);
    if c <> 1 then raise exception 'admin_lab: expected 1 type array, found %', c; end if;
    execute replace(replace(replace(d, rx_old, rx_new), case_old, case_new), arr_old, arr_new);
  end if;

  -- admin_dashboard (skipped where it doesn't exist: the PGlite test database)
  if to_regprocedure('public.admin_dashboard(date,date,boolean)') is not null then
    d := pg_get_functiondef('public.admin_dashboard(date,date,boolean)'::regprocedure);
    if position(rx_new in d) = 0 then
      c := (length(d) - length(replace(d, rx_old, ''))) / length(rx_old);
      if c <> 1 then raise exception 'admin_dashboard: expected 1 type regex, found %', c; end if;
      execute replace(d, rx_old, rx_new);
    end if;
  end if;

  -- insights.puzzle_types
  if to_regclass('insights.puzzle_types') is not null then
    d := pg_get_viewdef('insights.puzzle_types'::regclass);
    if position(rx_new in d) = 0 then
      c := (length(d) - length(replace(d, rx_old, ''))) / length(rx_old);
      if c <> 2 then raise exception 'insights.puzzle_types: expected 2 type regexes, found %', c; end if;
      execute 'create or replace view insights.puzzle_types as ' || replace(d, rx_old, rx_new);
    end if;
  end if;
end $$;

-- Sign-in sync: the three new saves and streaks.
alter table sync.saves drop constraint sync_key_allowed;
alter table sync.saves add constraint sync_key_allowed check (
  key ~ '^digi-(mini|doku|sweep|path|link|tangle|borders|reckon|tally|tilt|redact|tumbler|cryptic|prism|queue|rule)-(v1|streak)$'
  or key in ('noodle-board-v1', 'noodle-lab-votes-v1'));
