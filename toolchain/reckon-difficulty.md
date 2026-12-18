# Reckon difficulty and scoring (3 Nov 2026)

Why: 88 rounds over Reckon's first 15 days had a median of 375, and only 15% reached 500. A typical guess was about 1.8× out. Alec wants a mean of about 600 so an ordinary round feels good.

**Rules 2 (`r:2` on a page, from `RULES2_FROM` in `tools/build-reckon-batch.js`).** Zones 20% / 60% / 2.2× / 3×, points 100 / 80 / 60 / 40, and 20 for a miss. The 3× edge is unchanged; the miss zone stays uncoloured but pays 20. The table lives in `RULES` in `engines/reckon.js` and is chosen by the page, so a released day is always scored as it was played. Days without `r` keep rules 1, Ballpark's own. Ballpark itself is unchanged. A page never changes rules once released.

**Daily mix.** At least 4 of the 10 facts come from `tools/reckon-easy.json` (a pack short of other facts can make it 5); the opener is one of them. On rules 2 pages easy facts carry `t:1`. Answers sit 0.21–1.79 decades up the scale, so the wider zones stay on it.

**The easy list.** Played facts averaging 50+ points on rules 1, and unplayed ones rated to score 60+. A blind rating of the 150 played questions spotted easy ones but couldn't separate medium from hard (real averages 51, 34, 29), so there is no hard tier. On 75 held-out questions, facts rated 60+ averaged 43 points against 31. Refresh the list from `public.events` zones as facts get played.

**Extra facts.** `tools/reckon-extra-facts.json`: 65 Reckon-only easy facts, ids `<pack>:r<n>`, because Ballpark's packs stay at 100. Append only.

**Exclusions.** 39 facts left out on 3 Nov for being nearly always more than 3× out, plus body:78 from that day's fact check. They stay in Ballpark.

**Estimate.** Mean about 600, about 1 round in 6 under 500, on the guesses of 3 signed-in players scaled to all rounds. Never moving the slider averages 480 across rules 2 days. Review live scores after two weeks; change the mix first, scoring last.

**More facts (17 Dec 2026, Alec).** 193 added to `tools/reckon-extra-facts.json` (136 easy, 57 not), so regular players see repeats later: the median gap between showings went from about 105 to 137 days for easy facts and 131 to 141 for the rest. A second round the same day added 122 (36 easy, 86 not), taking the median to about 148 and 153 days. A third round, also that day, added 105 (32 easy, 73 not; no football or cricket, Alec), taking it to about 158 and 167 days. A fourth round added 124 (37 easy, 87 not), taking it to about 167 and 180 days. A fifth round added 97 (31 easy, 66 not), mostly in the thinnest packs, taking it to about 175 and 190 days; no repeats before 10 March 2027. A sixth round on 18 Dec added 73 (29 easy, 44 not), mostly on landmarks, UK coins and notes, the body and weather records, taking it to about 183 and 197 days; no repeats before 11 March 2027, and 70 repeats in April 2027 instead of 107. Reckon asks 70 facts a week, so about 70 sourced new ones a week, spread evenly over the twelve packs, would stop repeats altogether (Alec wants repeats minimised without losing quality). An entry with `"hard": true` is not on the easy list. Each entry names its source, and the ledger gives its basis (calculated, reference data, search or definition). Test RECKON-LEDGER-01 fails if a forthcoming day asks a fact that is not in the ledger.
