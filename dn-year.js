/* Your year in Noodle, as a story (13 Dec 2026, Alec's call): a banner on Leagues (board.html) and a row
   on Account (account.html) open a run of full-screen cards, 1 Dec to 31 Jan, for players with 10 or more
   results in the year. Everything comes from this device's saves through dn-stats.js's yearCard; nothing
   is stored or sent except the anonymous year_open and share_click events. The banner can be dismissed
   (localStorage "dn-year-banner" = the year); the Account row stays for the whole window.
   SITE.md › Archive and personal stats › Your year in Noodle. */
(function () {
  'use strict';
  var S = window.dnStats; if (!S) return;
  var KEY = 'dn-year-banner';
  function $(id) { return document.getElementById(id); }
  function londonDay() {
    try {
      var p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function track(ev, props) { try { if (window.digi && window.digi.track) window.digi.track(ev, props || {}); } catch (e) {} }
  function fmt(n) { return Number(n).toLocaleString('en-GB'); }
  function s(n) { return n === 1 ? '' : 's'; }
  function tile(type, cls) { return '<span class="' + cls + '"><img src="assets/' + type + '-thumb.svg" alt="" width="64" height="64"></span>'; }
  var NOODLE = '<svg class="yr-noodle" viewBox="0 0 300 120" aria-hidden="true" focusable="false"><path d="M6 96C40 96 40 20 78 20S112 96 150 96S186 20 222 20S258 96 294 70" fill="none" stroke="#FFD54A" stroke-width="12" stroke-linecap="round"/><circle cx="288" cy="70" r="10" fill="#fff"/></svg>';
  var MARK = '<svg viewBox="292 220 462 600" width="20" height="26" aria-hidden="true" focusable="false"><path d="M352 760V360a80 80 0 0 1 160 0v320a80 80 0 0 0 160 0V298" fill="none" stroke="#fff" stroke-width="96" stroke-linecap="round"/><circle cx="672" cy="298" r="56" fill="#FFD54A"/></svg>';

  /* The puzzle's name as players know it: "Tally 31" (Sweep's id ends in its date, so it stays "Sweep"). */
  function puzzleName(n) {
    var last = String(n.id).split('·').pop(), num = /^\d{1,5}$/.test(last) ? parseInt(last, 10) : null;
    return n.label + (n.type !== 'sweep' && num ? ' ' + num : '');
  }
  function longDay(d) { return +d.slice(8, 10) + ' ' + S.monthName(d); }

  /* The cards for a year card, in order; a card with nothing to say is left out. */
  function slides(y) {
    var out = [], max, bars;
    out.push({ k: 'intro', c: 'green', h: '<p class="yr-lead">Your year in Noodle</p><p class="yr-serif yr-huge">' + y.year + '</p>' + NOODLE +
      '<p class="yr-body">Nine puzzles a day, one noodle-shaped year. Here’s how yours went.</p>' });
    out.push({ k: 'finished', c: 'gold', h: '<p class="yr-lead">You finished</p><p class="yr-num">' + fmt(y.finished) + '</p><p class="yr-serif yr-it yr-word">puzzle' + s(y.finished) + '</p>' +
      '<p class="yr-rule"><b>' + fmt(y.days) + '</b> day' + s(y.days) + ' with at least one</p>' });
    if (y.longest >= 2) {
      var dots = ''; for (var i = 0; i < Math.min(y.longest, 84); i++) dots += '<i></i>';
      out.push({ k: 'run', c: 'ink', h: '<p class="yr-lead">Your longest run</p><p class="yr-num">' + fmt(y.longest) + ' <span class="yr-serif yr-it">days</span></p>' +
        '<div class="yr-dots" aria-hidden="true">' + dots + '</div><p class="yr-body">At least one puzzle, every day, ' + fmt(y.longest) + ' days running.</p>' });
    }
    if (y.favourite) out.push({ k: 'favourite', c: 'blue', h: '<p class="yr-lead">Your favourite</p>' + tile(y.favourite.type, 'yr-bigtile') +
      '<p class="yr-name">' + esc(y.favourite.label) + '</p><p class="yr-body"><span class="yr-serif yr-it yr-inl">' + fmt(y.favourite.n) + '</span> finished, more than any other puzzle.</p>' });
    if (y.weekday && y.weekday.n) {
      max = Math.max.apply(null, y.weekday.counts); bars = '';
      y.weekday.counts.forEach(function (n, i) { bars += '<div class="' + (i === y.weekday.day ? 'on' : '') + '"><b style="height:' + Math.max(2, Math.round(n / max * 100)) + '%"></b><span>' + S.WEEKDAYS[i].charAt(0) + '</span></div>'; });
      out.push({ k: 'weekday', c: 'gold', h: '<p class="yr-lead">You’re a</p><p class="yr-serif yr-day">' + S.WEEKDAYS[y.weekday.day] + '</p><p class="yr-person">person</p>' +
        '<p class="yr-body"><b>' + fmt(y.weekday.n) + ' puzzle' + s(y.weekday.n) + '</b> on ' + S.WEEKDAYS[y.weekday.day] + 's, more than any other day.</p>' +
        '<div class="yr-bars" role="img" aria-label="Puzzles by weekday, Monday to Sunday: ' + y.weekday.counts.join(', ') + '">' + bars + '</div>' });
    }
    if (y.busiest) {
      var bi = +y.busiest.slice(5, 7) - 1; max = Math.max.apply(null, y.months); bars = '';
      y.months.forEach(function (n, i) { bars += '<div class="' + (i === bi ? 'on' : n ? '' : 'nil') + '"><b style="height:' + Math.max(2, Math.round(n / max * 100)) + '%"></b><span>' + 'JFMAMJJASOND'.charAt(i) + '</span></div>'; });
      out.push({ k: 'month', c: 'paper', h: '<p class="yr-lead">Your busiest month</p><p class="yr-serif yr-month">' + S.monthName(y.busiest) + '</p>' +
        '<p class="yr-body"><b>' + fmt(y.months[bi]) + ' puzzle' + s(y.months[bi]) + '</b>, your most in any month.</p>' +
        '<div class="yr-bars yr-m" role="img" aria-label="Puzzles by month, January to December: ' + y.months.join(', ') + '">' + bars + '</div>' });
    }
    if (y.bests.length) out.push({ k: 'bests', c: 'ink', h: '<p class="yr-lead">Your bests of the year</p><p class="yr-serif yr-it yr-sub">Fastest times, top scores</p><ul class="yr-bests">' +
      y.bests.map(function (b) { return '<li>' + tile(b.type, 'yr-tile') + '<span>' + esc(b.label) + '</span><b>' + (b.secs != null ? S.clock(b.secs) : fmt(b.score) + ' pts') + '</b></li>'; }).join('') + '</ul>' });
    if (y.nemesis || y.booms || y.slips) {
      var n = y.nemesis, bumps = (y.booms ? '<p><b>' + fmt(y.booms) + '</b><span>time' + s(y.booms) + ' blown up in Sweep. You came back every time.</span></p>' : '') +
        (y.slips ? '<p><b>' + fmt(y.slips) + '</b><span>wrong guess' + (y.slips === 1 ? '' : 'es') + ' in Link. All forgiven.</span></p>' : '');
      out.push({ k: 'nemesis', c: 'red', h: (n ? '<p class="yr-lead">Your nemesis</p><div class="yr-nem">' + tile(n.type, 'yr-midtile') + '<div><p class="yr-nname">' + esc(puzzleName(n)) + '</p><p class="yr-ndate">' + longDay(n.day) + '</p></div></div>' +
        '<p class="yr-num yr-clock">' + S.clock(n.secs) + '</p><p class="yr-serif yr-it yr-quip">Your longest solve of the year. You finished it anyway.</p>' : '') +
        (bumps ? '<div class="yr-bumps' + (n ? '' : ' solo') + '"><p class="yr-cap">Bumps along the way</p>' + bumps + '</div>' : '') });
    }
    out.push({ k: 'share', c: 'green', h: '<div class="yr-card"><div class="yr-cardtop"><p class="yr-serif">My ' + y.year + '<br>in Noodle</p><span class="yr-mark">' + MARK + '</span></div><dl>' +
      '<div><dt>' + fmt(y.finished) + '</dt><dd>puzzle' + s(y.finished) + '</dd></div><div><dt>' + fmt(y.days) + '</dt><dd>day' + s(y.days) + '</dd></div>' +
      (y.longest >= 2 ? '<div><dt>' + fmt(y.longest) + '</dt><dd>day best run</dd></div>' : '') + (y.favourite ? '<div><dt>' + esc(y.favourite.label) + '</dt><dd>played most</dd></div>' : '') + '</dl></div>' +
      '<button type="button" class="yr-share" id="yr-share">Share my year</button><p class="yr-shared" id="yr-shared" role="status"></p><button type="button" class="yr-done" data-yr="close">Done</button>' });
    return out;
  }

  var open = null;
  function show(y, from) {
    if (open) return;
    var list = slides(y), at = 0, last = document.activeElement;
    var box = document.createElement('div');
    box.className = 'yr'; box.id = 'yr'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Your ' + y.year + ' in Noodle');
    box.innerHTML = '<div class="yr-in"><div class="yr-prog" aria-hidden="true">' + list.map(function () { return '<i></i>'; }).join('') + '</div>' +
      '<div class="yr-top"><span class="yr-kick"><span class="yr-logo">' + MARK + '</span>Your ' + y.year + ' in Noodle</span><button type="button" class="yr-x" data-yr="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="yr-stage" id="yr-stage" aria-live="polite"></div>' +
      '<div class="yr-nav"><button type="button" data-yr="prev" aria-label="Previous"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span class="yr-count" id="yr-count"></span>' +
      '<button type="button" data-yr="next" aria-label="Next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div></div>';
    function draw() {
      var sl = list[at];
      box.setAttribute('data-c', sl.c); box.setAttribute('data-k', sl.k);
      $('yr-stage').innerHTML = '<section class="yr-slide yr-s-' + sl.k + '">' + sl.h + '</section>';
      [].forEach.call(box.querySelectorAll('.yr-prog i'), function (el, i) { el.className = i <= at ? 'on' : ''; });
      $('yr-count').textContent = (at + 1) + ' of ' + list.length;
      box.querySelector('[data-yr="prev"]').disabled = at === 0;
      box.querySelector('[data-yr="next"]').hidden = at === list.length - 1;
    }
    function close() {
      document.removeEventListener('keydown', key); box.remove(); document.documentElement.classList.remove('yr-open'); open = null;
      try { if (last && last.focus) last.focus(); } catch (e) {}
    }
    function go(d) { var n = at + d; if (n < 0 || n >= list.length) return; at = n; draw(); }
    function key(e) {
      if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Tab') {   // keep the focus inside the dialog
        var f = [].filter.call(box.querySelectorAll('button'), function (b) { return !b.disabled && !b.hidden; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b && b.id === 'yr-share') {
        var text = S.yearShare(y), done = function (m) { $('yr-shared').textContent = m; };
        if (navigator.share && matchMedia('(pointer: coarse)').matches) navigator.share({ text: text }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { done('Copied'); }, function () { done(text); });
        else done(text);
        track('share_click', { type: 'year' });
        return;
      }
      if (b) { var a = b.getAttribute('data-yr'); if (a === 'close') close(); else if (a === 'next') go(1); else if (a === 'prev') go(-1); return; }
      // a tap on the card itself: the right two thirds go on, the left third goes back
      if (e.target.closest('.yr-stage')) { var r = box.getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? -1 : 1); }
    });
    document.body.appendChild(box); document.documentElement.classList.add('yr-open'); open = box;
    document.addEventListener('keydown', key);
    draw(); box.querySelector('.yr-x').focus();
    track('year_open', { from: from });
  }

  function start() {
    var y;
    try { y = S.yearCard(S.read(localStorage), { today: londonDay() }); } catch (e) { y = null; }
    if (!y) return;
    var title = 'Your ' + y.year + ' in Noodle';
    var ban = $('dn-year-banner');
    var gone = null; try { gone = localStorage.getItem(KEY); } catch (e) {}
    if (ban && gone !== String(y.year)) {
      ban.innerHTML = '<button type="button" class="yb-go" id="yb-go"><span class="yb-mark">' + MARK + '</span><span class="yb-text"><b>' + title + '</b><span>Tap to see your year</span></span></button>' +
        '<button type="button" class="yb-x" id="yb-x" aria-label="Hide ' + title + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
      ban.hidden = false;
      $('yb-go').addEventListener('click', function () { show(y, 'leagues'); });
      $('yb-x').addEventListener('click', function () { try { localStorage.setItem(KEY, String(y.year)); } catch (e) {} ban.hidden = true; ban.innerHTML = ''; });
    }
    var row = $('ac-year');
    if (row) { row.querySelector('span').textContent = title; row.hidden = false; row.addEventListener('click', function () { show(y, 'account'); }); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.dnYear = { slides: slides, show: show };
})();
