# Nightwatch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/feifei123111/token-radar-20261205-v4/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/feifei123111/token-radar-20261205-v4/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's `token-radar-01` bounty. The program reads the sealed
DefiLlama snapshot at `/input/snapshot.json`, ranks every pre-token protocol that is not a
wrapped, staked or bridged product by an implied value, and writes a dashboard that shows the
board, a detail view per protocol, and a farm plan for each row.

The model prices a token that does not exist yet from the ones that do: each category's sector
multiple is the median market cap ÷ TVL of its listed protocols, winsorized and shrunk toward
the market median, adjusted by momentum (7-day TVL change), endurance (time run with no token)
and reach (chain count). See `lib/model.ts` for the full statement — the dashboard restates the
same arithmetic and recomputes every row from the snapshot figures. Each row also states how
many listed comps its multiple rests on, and its value at the sector price alone, before the
three adjustments. Beside each value sits a risk score, 0 to 100, read from the same snapshot
record alone — chain spread, the week's move, TVL depth, track record and sector evidence — in
five parts the detail view shows, so a score can be checked, not just believed. The score never
moves the ranking.

Every farm plan carries its budget: the capital it ties up (returned on exit), the network fees
of every action it asks for over the whole hold — priced by the plan's cheapest chain, so an
Ethereum plan never quotes a two-dollar week — and the weekly time it asks. The board can be
sorted by those fees and filtered by tier, category, chain and risk.

Run it the way the grader does:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

It writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and, last, `dossier.json` to the
output directory. Node 22, standard library only, no network, deterministic: two runs write the
same bytes. Model version nightwatch-4.
