'use strict';
/* feed-today.json: the front pages' first screen (#150, 4 Dec 2026, Alec's go-ahead).

   feed.json lists every released puzzle (over a thousand cards, about 0.56 MB) and the Puzzles
   front page (puzzles.html, and index.html, its copy at the bare address) only shows the day's
   set and the "From the Lab" panel. This file is feed.json cut down to what those need, in
   feed.json's own shape and order:

     - `day`: the newest released day of the dailies (Lab trials don't count), up to `today`;
       the day's set front.js shows (card-renderer daySet picks the same day);
     - `from`: the day before `day`;
     - `items`: every feed.json item dated `from` or later, unchanged. That covers the day's
       set, the Lab panel (a trial shows while its newest puzzle is today's or yesterday's),
       and a phone whose London day is one ahead of the last build (before the nightly run).

   front.js reads this first and falls back to feed.json when the phone's London day is before
   `day` (a wrong clock, or a test's fake one) or the file can't be read. feed.json itself is
   unchanged: the Archive, stats, Leagues, admin, the build tools and the app read it.
   Written by tools/build-feed.js beside puzzles-today.json, and committed with it (tools/release.js). */
const {dayBefore}=require('../dn-core');
const inLab=it=>/^\s*in development\s*$/i.test(it.badge||'');
const isDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
function frontFeed(feed){
 const today=feed.today||'',all=Array.isArray(feed.items)?feed.items:[];
 let day='';
 for(const it of all)if(it.kind==='puzzle'&&!inLab(it)&&isDay(it.date)&&(!today||it.date<=today)&&it.date>day)day=it.date;
 const from=day?dayBefore(day):'';
 const items=day?all.filter(it=>isDay(it.date)&&it.date>=from):[];
 return {built:feed.built,today,timezone:feed.timezone,day,from,count:items.length,items};
}
module.exports={frontFeed};
