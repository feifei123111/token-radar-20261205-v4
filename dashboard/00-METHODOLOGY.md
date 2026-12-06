# Nightwatch Radar — methodology in one page

198 pre-token protocols ranked by implied value (what each token would be worth at its sector's price), with risk scores and costed farm plans. The 416 listed protocols are never ranked — they are the pricing evidence, shown apart at market caps.

## Value model

implied = TVL × sector multiple × momentum × endurance × reach (whole dollars, ≥ $1).

- Sector multiple: median market-cap ÷ TVL of the category's listed protocols; ratios winsorized to [0.01, 2.0], the median shrunk toward the market median with six phantom peers, clamped to [0.06, 1.00]; no comp → market median.
- Momentum: 1 + 0.30 · tanh(7-day TVL change ÷ 40) — at most ±30% from one week; unreported scores 0%.
- Endurance: 0.72 → 1.20 on a log curve over 1,825 tokenless days; unknown date → the snapshot's median age.
- Reach: +1% per extra chain, capped at +12%.

## Backtest (dual split, out of sample)

The 128 listed protocols with a usable cap-to-TVL ratio are halved inside each category (62 / 66); each half's multiples price the other half from TVL alone — no comp is priced by a multiple it helped set. Pooled: median error 90.5% of the real cap; 24% within a factor of two; 55% of held-out protocols below their pricing multiple; rank correlation 0.40. In-sample: 84.2% / 27% — half the evidence costs the centre almost nothing.

A fitted challenger was run against this read and rejected. A log-space ridge on the same 128 comps (log cap on log TVL, sector effects, momentum, log age, log chains; β on TVL 0.51, sector effects shrunk to ±0.03) priced the centre a touch tighter — median error 89.1% against 90.5% (sector split), 89.8% against 93.1% (TVL-alternating) — but ranked worse in both: rank correlation 0.33 against 0.40, 0.27 against 0.38. It also compresses the board's top (Steakhouse $1.57B → $86M). The ranking is the product, so the shrunk median stays: fitted is not the same as better.

A second challenger, fitted the same way, also lost. A log-space Huber fit of the endurance and reach factors alone — momentum dropped as too noisy to identify, the sector multiple still the pricing core — priced the centre a touch tighter (median error 89.6% / 93.0% across the two splits) and even ranked a touch better on the sector split (0.41 vs 0.40), but lost the TVL split (0.37 vs 0.38) and its exponents flip sign across folds (endurance +2.7 / −1.5 on the two directions of one split). An L1 fit did the same (0.41 / 0.36) and shrank Steakhouse below half its shipped value ($0.76B). Three fitted reads, one conclusion: the snapshot cannot identify factor exponents, so the factors stay fixed and bounded.

## Risk score (0–100; never moves the ranking)

Five parts from the snapshot record: chain spread (1 chain +20, 2 +8); 7-day move (|change| × 0.3 capped at 100%, +12 unreported); TVL depth (<$10M +15, <$25M +10, <$50M +5); track record (no date +8, <90d +8, <180d +4); sector evidence (0 comps +7, 1 comp +3). Bands: <30 LOW, 30–54 MODERATE, 55+ HIGH; all five shown per row.

## Peer token rate

Each row also carries a counted fact about its category: how many of the protocols the snapshot files under that category already list a token — Risk Curators reads 5/39 listed. A count, not a forecast; it never moves the ranking, the value or the verdict.

## Farm verdict

One action label per row, read from the row's tier, risk band and plan fees alone — first match wins:

- HIGH-RISK — risk band HIGH (score 55+): never a pick, whatever the rest says.
- TOP PICK — tier PRIME or STRONG, risk LOW, and the whole plan costs at most $20: the two cheapest fee classes (Solana under $0.10 an action, low-fee chains about $1).
- LOW-FEE — the plan costs at most $2 all-in (the Solana fee class), any tier.
- HIGH-FEE — the plan costs over $40 (Ethereum-priced, about $10 an action).
- MODERATE — everything else.

The verdict moves no number; on this snapshot it reads 13 TOP PICK, 24 LOW-FEE, 133 MODERATE, 24 HIGH-FEE, 4 HIGH-RISK.

## Farm fees

Plans run on the protocol's cheapest chain by fee class (Ethereum ≈ $10, Solana < $0.10, low-fee chains ≈ $1, others ≈ $2 per action) — a protocol on Ethereum and Base farms on Base: the same action at ~$1, not $10. Fees = (7 fixed actions + one a week across the hold) × the farm chain's price; capital by TVL band ($50/$100/$150/$250), hold by age band (30–90 days); splits sum to the capital exactly ($250 at 60/40 = $150 + $100). Board total $7,777.80 over 198 plans. One spelling everywhere: whole dollars plain, cents exact ($1.40, never $1 in one place and $1.4 in another).

## Self-validation

The page restates the formula in code and recomputes each row's implied value from data.js against board.json — 198 of 198 agree, and a disagreeing row says so in its detail view. The build refuses a board unless the watchlist is covered 40/40, ranks run 1..n in non-increasing implied order, each risk score equals the sum of its parts, budgets are positive, plans carry 3–12 steps of 20–600 chars.
