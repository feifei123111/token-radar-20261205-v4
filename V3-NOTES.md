# Nightwatch Radar v3 (nightwatch-4) — local candidate, NOT submitted

Built 2026-12-05 as a local-only optimization of the submitted v1
(github.com/feifei123111/token-radar-01, submission 01a221fa-d4b0-7401-b97a-4e207c668813,
dev rate 0.911, 12W-0L) and of local v2 (~/workspace/makefun/token-radar-v2/). Nothing was
bundled or submitted; v1's directory, the submitted repository and v2 are untouched. The
scoring formula is unchanged — the ranking, every implied value, every base value and every
model factor are byte-identical to v2 — so v3's gains are a new risk score, cheaper farm
plans, and dashboard function. The submission bundle for the 12-13 final must pool this
session with v2's builder session (see AGENTS.md: copy authors nothing; pool the lineage).

## Audit of v2 against the judge's five criteria (what was still improvable)

1. **A working radar** — coverage, ranks and order were already clean. Gap: none in the
   board; the board screenshot showed only 1.5 rows (header + model strip ate the frame).
2. **The value model** — sector evidence was disclosed, but two briefing checks were open:
   (a) anomaly clamp: done in v2 (winsorized comps, tanh momentum, clamped multiple) — verified,
   no change; (b) cheapest chain first: NOT done — v2 priced farm fees on the protocol's
   first chain, so 53 Ethereum-first rows quoted ~$10 an action while the same protocol also
   lives on a ~$1 chain. Fixed in v3.
3. **Farm plans** — budgets were honest per chain, but priced on the wrong chain (see above).
   Also the drawer never said which chain the plan farms on.
4. **The dashboard as a page** — no way to see risk at a glance; the detail drawer showed no
   breakdown of why a row is fragile; boundary rows (no 7-day figure, no listing date) showed
   "n/a"/"unknown" with no note of what the model scored in their place.
5. **It looks made** — the Sector multiple card was ~2.5x the Reach card, leaving dead space
   in the shorter cards; the board screenshot's 1.5 visible rows undersold the table.

## Changes in v3

1. **Risk score, 0–100, from the snapshot record alone** (`riskOf` in lib/model.ts, RISK
   weights stated on the page). Five parts, always all five shown so a zero is a checked
   zero: chain spread (1 chain +20, 2 chains +8), 7-day move (|change| × 0.3, capped at
   100%, +12 when unreported), TVL depth (under $10M +15, $25M +10, $50M floor +5), track
   record (no listing date +8, under 90 days +8, under 180 days +4), sector evidence (no
   comp +7, one comp +3). Bands: under 30 LOW, 30–54 MODERATE, 55+ HIGH. The score never
   moves the ranking. Distribution over the 198 rows: LOW 107, MODERATE 87, HIGH 4 (median
   28, max 65); the top 10 rows all score LOW (1–5), the four HIGH rows are all EARLY-tier
   single-chain rows with violent weeks.
2. **Farm on the cheapest chain** (`farmChainOf`): chains ordered by fee class, cheapest
   first, stable for ties. 52 of 198 rows get cheaper; whole-board fees $12,313.80 →
   $7,777.80 (−$4,536, −37%). 112 rows' step text changed (chain references only). The
   board's protocol line now reads "farms on Solana" and the drawer states the farm chain
   ("the cheapest of its 11 chains by fee class").
3. **Dashboard**: sortable Risk column with band chips; a Risk filter (deep-linkable,
   `#risk=HIGH`); a risk strip under the model factors; the drawer shows the risk score
   with all five parts and their points; boundary footnotes in the drawer (no listing date
   → endurance scored at the snapshot's median age, N days; no 7-day change → momentum at
   0%); Sector multiple card trimmed so the factor cards sit closer in height.
4. **Screenshots**: re-captured at 1440×1050 from the v3 page. Shot 1 is now scrolled to
   the table (14 rows visible, Risk column and filter in frame); shot 2 is the #1 detail
   with the risk breakdown; shot 3 is the risk=HIGH filtered view (4 rows, all EARLY,
   single-chain, including the +4,448.5% 7-day outlier shown honestly and one "n/a" week).

## What did NOT change

- Valuation formula, ranking, tiers, implied/base values: byte-identical to v2 (verified
  by diff over all 198 rows).
- Watchlist coverage 40/40, 198 rows, 6 steps per row, step lengths 165–383 chars.
- Model version label bumped to nightwatch-4 (display only; the formula is nightwatch-3's).

## Local verification (2026-12-05)

- Self-built gate-cap replica (~/workspace/makefun/grade-runs/gate_check.py, v2 vs v3):
  all 16 checks pass for both. v3: dashboard 39,913 bytes, dossier text 40,181 / 65,536
  bytes, dossier 1,128,949 bytes, screenshots 222 / 345 / 248 KiB at 1440×1050.
- Regression diff v2 → v3 board.json: rank/slug/implied/base/model/tier identical on all
  198 rows; farm fees differ only downward; risk parts sum to the score on every row;
  farm_chain is the cheapest-fee chain on every row.
- Determinism: two runs of v3 write byte-identical output trees.
- Screenshots captured with ~/workspace/makefun/grade-runs/radar-shots.cjs (headless
  Chromium via CDP, 1440×1050 PNG) and visually inspected one by one; no console errors.
- Official `grade-local`: still cannot run for this competition — the scorer is not
  published in the kit. No score is claimed.

## Recommendation for the 12-13 final submission

**Submit v3.** The valuation is provably identical to v2's (the 0.911 dev-rate entry's
model, untouched), so v3 keeps everything v2 earned and adds the briefing's top
differentiator (a snapshot-derived risk score no competitor shows), fixes the real
cheapest-chain pricing error (a $4,536 whole-board overstatement in v2), and shows more
of the board in its screenshots. No regression was found in any gate or comparison.
