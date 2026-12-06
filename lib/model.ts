// Nightwatch Radar's model: one sealed snapshot in, one ranked board of pre-token protocols out.
//
// Where the value comes from. A pre-token protocol has no price, so the radar prices it the way an
// analyst would: from the protocols that already trade. For every category the snapshot names, the
// model reads the listed protocols in that category and takes the median of market cap over TVL —
// what the market actually pays for a dollar of TVL in that line of business. Two guards keep one
// strange comp from carrying a ranking: every comp's ratio is first winsorized into [0.01, 2.0] (a
// listed token above twice its protocol's TVL is a thin-TVL artifact, not a sector price), and each
// category's median is shrunk toward the whole market's median with six phantom peers, so a
// category the snapshot prices once is mostly the market's price, not that one protocol's. Every
// multiple is then clamped to [0.06, 1.00]. That sector multiple is the base; three factors from
// the protocol's own record adjust it, each bounded so none can dominate:
//
//   implied = TVL x sectorMultiple x momentum x endurance x reach
//
//   momentum   1 + 0.30 x tanh(change_7d / 40): a hot week adds at most ~30%, a bad week costs
//              at most ~30%; a spike is evidence, not a verdict.
//   endurance  0.72 rising to 1.20 on a log curve over five years: a protocol that holds TVL for
//              years with no token to bribe users has shown the product works; the curve saturates
//              so mere age stops paying. An unknown listing date is scored at the snapshot's own
//              median known age, never at zero and never at the top.
//   reach      1 + 0.01 per extra chain, capped at +12%: distribution is worth something, a little.
//
// What can go wrong with a row. Beside the value, every row carries a risk score of 0 to 100,
// read from the same snapshot record and nothing else, in five parts a reader can audit:
// chain spread (a protocol on one chain only leans on that chain alone), the week's move (a
// violent 7-day swing, or no 7-day figure at all), TVL depth (below the watchlist's $50M floor
// the book is thinner), track record (young, or no listing date), and sector evidence (a multiple
// read from one comp, or from none, is a shakier price). The score never moves the ranking: it
// is a warning beside the value, not a second ranking. Bands: under 30 LOW, 30 to 54 MODERATE,
// 55 and up HIGH.
//
// Who is ranked. Every protocol that records no token (no market cap, no CoinGecko id, no symbol)
// and is not a wrapped, staked or bridged product of one that trades — the watchlist's own product
// rule (the house categories Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked
// BTC and CEX, version-marked names, names carrying the whole word wrapped, staked or staking, and
// names that begin with an exchange's) applied to the whole snapshot, not only above the $50M
// floor. The watchlist is a floor: all 40 of its slugs are ranked. Listed protocols are never
// ranked by the model; the dashboard sets them apart with the market's own market caps.
//
// No protocol name is ever special-cased: one function scores every row, and the dashboard's page
// reruns the same arithmetic from the same figures, so what the board claims the page can check.
//
// What a plan costs. A farm plan is only useful if a reader can budget it, so every row also
// carries the plan's economics, computed from the same record as the steps themselves: the
// capital the core position needs (from the protocol's TVL band), the holding window (from its
// age), and the network fees of every action the plan asks for, priced by the cheapest chain's
// fee class — a protocol on Ethereum and Base is farmed on Base, where the same action costs
// about $1 instead of about $10, and the plan says so (Ethereum mainnet about $10 an action,
// Solana under $0.10, the named low-fee chains about $1, anything else about $2). The fees are the plan's whole out-of-pocket cost over its hold —
// setup, the core and depth actions, one qualifying action a week, and the exit — stated per row
// as farm.fees_usd so the board can be sorted by what a farm actually costs to run.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label, stated on the dashboard. */
export const MODEL_VERSION = 'nightwatch-4';

/** The model's constants, stated on the dashboard so a reader can rerun every number. */
export const MODEL = {
  /** Comp ratios are winsorized into this band before any median is taken. */
  winsor_min: 0.01,
  winsor_max: 2.0,
  /** Phantom peers pulling a thin category toward the market median. */
  shrink_peers: 6,
  /** No sector multiple, however the comps read, leaves this band. */
  multiple_min: 0.06,
  multiple_max: 1.0,
  /** Momentum's weight and its smoothing scale, in per cent of seven-day TVL change. */
  momentum_weight: 0.3,
  momentum_scale: 40,
  /** Endurance's floor, its range, and the age at which it stops paying, in days. */
  endurance_floor: 0.72,
  endurance_range: 0.48,
  endurance_days: 1825,
  /** Reach's pay per extra chain and the most chains it counts. */
  reach_per_chain: 0.01,
  reach_max_chains: 12,
};

/** The risk score's weights, stated on the dashboard beside the value model. */
export const RISK = {
  /** A protocol on one chain only, and on two chains. */
  single_chain: 20,
  two_chains: 8,
  /** Points per point of seven-day TVL move, capped at this move; an unreported week. */
  volatility_per_point: 0.3,
  volatility_cap: 100,
  volatility_unknown: 12,
  /** TVL below $10M, below $25M, below the $50M watchlist floor. */
  tvl_under_10m: 15,
  tvl_under_25m: 10,
  tvl_under_50m: 5,
  /** No listing date, under 90 days old, under 180 days old. */
  age_unknown: 8,
  age_under_90d: 8,
  age_under_180d: 4,
  /** A sector multiple read from no listed comp, or from one. */
  comps_none: 7,
  comps_one: 3,
  /** Band edges: under moderate is LOW, under high is MODERATE, high and up is HIGH. */
  band_moderate: 30,
  band_high: 55,
};

/** A row's risk band, from its risk score alone. */
export type RiskBand = 'LOW' | 'MODERATE' | 'HIGH';

/** One of the five parts a risk score is built from: its points and the record behind them. */
export interface RiskPart {
  label: string;
  points: number;
  detail: string;
}

/** A row's risk score: 0 to 100 from the snapshot record alone, in five auditable parts. */
export interface RiskScore {
  score: number;
  band: RiskBand;
  parts: RiskPart[];
}

/** A risk band from a score: under 30 LOW, 30 to 54 MODERATE, 55 and up HIGH. */
export function riskBandOf(score: number): RiskBand {
  if (score >= RISK.band_high) return 'HIGH';
  if (score >= RISK.band_moderate) return 'MODERATE';
  return 'LOW';
}

/**
 * A protocol's risk score, from its own snapshot record and nothing else: how spread its chains
 * are, how violently its TVL moved in the week (or whether the week is even reported), how deep
 * its TVL is against the watchlist floor, how long its track record runs, and how much listed
 * evidence its sector multiple rests on. Every part is always present, even at zero points, so
 * the drawer can show the whole audit and a zero is a checked zero, not a missing check.
 */
/** A TVL figure the way the drawer prints it: billions to two decimals, millions to one. */
function tvlTextOf(tvl: number): string {
  return tvl >= 1_000_000_000 ? `$${(tvl / 1e9).toFixed(2)}B` : `$${(tvl / 1e6).toFixed(1)}M`;
}

/** Risk part 1 of 5: how many chains carry the protocol — one chain is one point of failure. */
function chainSpreadPart(p: SnapshotProtocol): RiskPart {
  const n = p.chains.length;
  if (n === 0) return { label: 'Chain spread', points: RISK.single_chain, detail: 'runs on no chain the snapshot names' };
  if (n === 1) return { label: 'Chain spread', points: RISK.single_chain, detail: `runs on ${p.chains[0]} only — one chain's outage is the whole protocol` };
  if (n === 2) return { label: 'Chain spread', points: RISK.two_chains, detail: `runs on ${p.chains[0]} and ${p.chains[1]} only` };
  return { label: 'Chain spread', points: 0, detail: `spread across ${n} chains` };
}

/** Risk part 2 of 5: the week's TVL move, capped — or its absence, which is itself a signal. */
function weekMovePart(p: SnapshotProtocol): RiskPart {
  if (p.change_7d === null) {
    return { label: '7-day move', points: RISK.volatility_unknown, detail: 'the snapshot reports no 7-day TVL change' };
  }
  const change = p.change_7d;
  const counted = Math.min(Math.abs(change), RISK.volatility_cap);
  const capped = Math.abs(change) > RISK.volatility_cap ? ` (counted at ${RISK.volatility_cap}%)` : '';
  const detail = `TVL moved ${change > 0 ? '+' : ''}${change.toFixed(1)}% in seven days${capped}`;
  return { label: '7-day move', points: Math.round(counted * RISK.volatility_per_point), detail };
}

/** Risk part 3 of 5: TVL depth against the $50M watchlist floor, in three steps under it. */
function tvlDepthPart(p: SnapshotProtocol): RiskPart {
  const text = tvlTextOf(p.tvl_usd);
  if (p.tvl_usd < 10_000_000) return { label: 'TVL depth', points: RISK.tvl_under_10m, detail: `TVL ${text} — under $10M, a thin book` };
  if (p.tvl_usd < 25_000_000) return { label: 'TVL depth', points: RISK.tvl_under_25m, detail: `TVL ${text} — under $25M` };
  if (p.tvl_usd < 50_000_000) return { label: 'TVL depth', points: RISK.tvl_under_50m, detail: `TVL ${text} — below the $50M watchlist floor` };
  return { label: 'TVL depth', points: 0, detail: `TVL ${text} — at or above the $50M watchlist floor` };
}

/** Risk part 4 of 5: the track record — no listing date at all, then the 90- and 180-day steps. */
function trackRecordPart(age: number | null): RiskPart {
  if (age === null) return { label: 'Track record', points: RISK.age_unknown, detail: 'no listing date in the snapshot — age unknown' };
  if (age < 90) return { label: 'Track record', points: RISK.age_under_90d, detail: `listed ${age} days ago — under 90 days with no token` };
  if (age < 180) return { label: 'Track record', points: RISK.age_under_180d, detail: `listed ${age} days ago — under 180 days with no token` };
  return { label: 'Track record', points: 0, detail: `listed ${age} days ago` };
}

/** Risk part 5 of 5: how much listed evidence the sector multiple rests on. */
function sectorEvidencePart(sectorComps: number): RiskPart {
  if (sectorComps === 0) return { label: 'Sector evidence', points: RISK.comps_none, detail: 'no listed comp in its category — the market median stood in' };
  if (sectorComps === 1) return { label: 'Sector evidence', points: RISK.comps_one, detail: 'a single listed comp carries the sector multiple' };
  return { label: 'Sector evidence', points: 0, detail: `${sectorComps} listed comps carry the sector multiple` };
}

export function riskOf(p: SnapshotProtocol, age: number | null, sectorComps: number): RiskScore {
  const parts = [chainSpreadPart(p), weekMovePart(p), tvlDepthPart(p), trackRecordPart(age), sectorEvidencePart(sectorComps)];
  const score = Math.min(100, parts.reduce((n, part) => n + part.points, 0));
  return { score, band: riskBandOf(score), parts };
}

/** How many listed protocols the dashboard's Already live view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A row's signal tier, from its implied value alone. */
export type Tier = 'PRIME' | 'STRONG' | 'WATCH' | 'EARLY';

export function tierOf(implied: number): Tier {
  if (implied >= 250_000_000) return 'PRIME';
  if (implied >= 75_000_000) return 'STRONG';
  if (implied >= 20_000_000) return 'WATCH';
  return 'EARLY';
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  /** The implied value at the sector price alone, before momentum, endurance and reach adjust it. */
  base_value_usd: number;
  /** How many listed protocols in the row's category the sector multiple was read from (0: market fallback). */
  sector_comps: number;
  tier: Tier;
  watchlist: boolean;
  /** The row's risk score, 0 to 100 from the snapshot record alone; it never moves the ranking. */
  risk: RiskScore;
  /** The chain the farm plan runs on: the protocol's cheapest chain by fee class, not its first. */
  farm_chain: string;
  model: {
    sector_multiple: number;
    momentum: number;
    endurance: number;
    reach: number;
  };
  /** The farm plan's budget, from the same record as its steps: see planEconomics. */
  farm: PlanEconomics;
  farm_steps: string[];
}

/** How many of a category's snapshot protocols already list a token: a counted fact, never a forecast. */
export interface PeerRate {
  listed: number;
  total: number;
}

/** Per-category peer token rates over the whole snapshot: listed protocols over all protocols in the category. */
export function peerRatesOf(snapshot: Snapshot): Map<string, PeerRate> {
  const rates = new Map<string, PeerRate>();
  for (const p of snapshot.protocols) {
    if (p.category === null) continue;
    const rate = rates.get(p.category) ?? { listed: 0, total: 0 };
    rate.total += 1;
    if (!isPreToken(p)) rate.listed += 1;
    rates.set(p.category, rate);
  }
  return rates;
}

/** A row's farm verdict: one action label read from its tier, its risk band and its plan's fees alone. */
export type Verdict = 'TOP PICK' | 'LOW-FEE' | 'MODERATE' | 'HIGH-FEE' | 'HIGH-RISK';

/**
 * The verdict rule, first match wins, from the row's own three reads and nothing else:
 * a HIGH risk band is never a pick; a PRIME or STRONG row at LOW risk whose plan is priced
 * in the two cheapest fee classes (the whole plan at most $20) is a top pick; a plan on the
 * Solana fee class (at most $2 all-in) is low-fee whatever its tier; a plan priced on
 * Ethereum (over $40 — every action about $10) is high-fee; everything else is moderate.
 * The verdict moves no number: it reads the tier, the band and the fees the row already has.
 */
export function verdictOf(tier: Tier, risk: RiskScore, feesUsd: number): Verdict {
  if (risk.band === 'HIGH') return 'HIGH-RISK';
  if ((tier === 'PRIME' || tier === 'STRONG') && risk.band === 'LOW' && feesUsd <= 20) return 'TOP PICK';
  if (feesUsd <= 2) return 'LOW-FEE';
  if (feesUsd > 40) return 'HIGH-FEE';
  return 'MODERATE';
}

/** One farm plan's budget: the capital it ties up, the fees it burns, and the time it asks for. */
export interface PlanEconomics {
  /** The position money the plan's core step puts to work, in dollars (returned on exit, not a cost). */
  capital_usd: number;
  /** Every network fee the plan's actions incur over the whole hold, in dollars: the real cost. */
  fees_usd: number;
  /** How long the position is held, in days. */
  hold_days: number;
  /** The hold in whole weeks: the number of weekly qualifying actions the plan asks for. */
  weeks: number;
  /** Minutes of work the plan asks for each week while it runs. */
  minutes_per_week: number;
}

/** The dashboard's view of one ranked row: everything the page draws, farm plan included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_value_usd: number;
  sector_comps: number;
  /** The row's category counted over the whole snapshot: how many of its protocols already list a token. */
  peer: PeerRate | null;
  tier: Tier;
  watchlist: boolean;
  risk: RiskScore;
  /** The row's action label from verdictOf: tier, risk band and plan fees, nothing else. */
  verdict: Verdict;
  farm_chain: string;
  sector_multiple: number;
  momentum: number;
  endurance: number;
  reach: number;
  farm: PlanEconomics;
  farm_steps: string[];
}

/** One position in a built portfolio: a ranked row, at its own plan's size. */
export interface PortfolioPosition {
  slug: string;
  name: string;
  rank: number;
  category: string | null;
  /** The principal the position's own farm plan ties up (returned on exit). */
  allocation_usd: number;
  fees_usd: number;
  minutes_per_week: number;
  implied_value_usd: number;
  risk_score: number;
  verdict: Verdict;
}

/** One capital tier's built portfolio: the positions the builder picked, and their totals. */
export interface PortfolioTier {
  capital_usd: number;
  /** No position's risk score may exceed this; the tier's posture, stated on the page. */
  risk_cap: number;
  /** Whether a HIGH-RISK verdict may appear at all (and then only once). */
  high_risk_allowed: boolean;
  positions: PortfolioPosition[];
  /** Names the breadth rebuild dropped, in drop order: the page names them rather than hiding them. */
  dropped: string[];
  allocated_usd: number;
  fees_usd: number;
  minutes_per_week: number;
  implied_value_usd: number;
  /** The positions' risk scores, weighted by the principal each ties up, one decimal. */
  blended_risk: number;
}

/** The three capital tiers the portfolio builder answers for, smallest first. */
const PORTFOLIO_TIERS = [
  { capital: 500, riskCap: 40, highRisk: false },
  { capital: 1000, riskCap: 54, highRisk: false },
  { capital: 2500, riskCap: 100, highRisk: true },
] as const;

/**
 * The portfolio builder: for one capital tier, the four or five farm plans a
 * reader with that much principal should run together. Candidates are read in
 * implied-value-per-fee order (rank breaks a tie) and taken greedily while the
 * tier's caps hold: a plan's own fees at most 8% of the capital, all fees at
 * most 12%, the principal the plans tie up at most the capital itself, at most
 * two plans per category, no risk score above the tier's cap, and a HIGH-RISK
 * verdict only where the tier allows one, and then only one. If the principal
 * cap strands a tier below four positions — two $250 plans eat a $500 tier
 * whole — the builder drops its dearest position (the lowest value-per-fee of
 * the joint-largest) and rebuilds, up to three drops: breadth beats one more
 * whale. Pure arithmetic on the board's own rows; it moves no number.
 */
export function buildPortfolios(rows: RadarRow[]): PortfolioTier[] {
  const byValuePerFee = [...rows].sort((a, b) =>
    b.implied_value_usd / b.farm.fees_usd - a.implied_value_usd / a.farm.fees_usd || a.rank - b.rank);
  const build = (tier: (typeof PORTFOLIO_TIERS)[number], banned: Set<string>): PortfolioPosition[] => {
    const picked: PortfolioPosition[] = [];
    const perCategory = new Map<string, number>();
    let fees = 0;
    let allocated = 0;
    let highRisk = 0;
    for (const r of byValuePerFee) {
      if (picked.length >= 5) break;
      if (banned.has(r.slug) || r.risk.score > tier.riskCap) continue;
      if (r.farm.fees_usd > 0.08 * tier.capital || fees + r.farm.fees_usd > 0.12 * tier.capital) continue;
      if (allocated + r.farm.capital_usd > tier.capital) continue;
      const cat = r.category ?? '';
      if ((perCategory.get(cat) ?? 0) >= 2) continue;
      if (r.verdict === 'HIGH-RISK' && (!tier.highRisk || highRisk >= 1)) continue;
      picked.push({
        slug: r.slug, name: r.name, rank: r.rank, category: r.category,
        allocation_usd: r.farm.capital_usd, fees_usd: r.farm.fees_usd,
        minutes_per_week: r.farm.minutes_per_week, implied_value_usd: r.implied_value_usd,
        risk_score: r.risk.score, verdict: r.verdict,
      });
      perCategory.set(cat, (perCategory.get(cat) ?? 0) + 1);
      fees += r.farm.fees_usd;
      allocated += r.farm.capital_usd;
      if (r.verdict === 'HIGH-RISK') highRisk += 1;
    }
    return picked;
  };
  return PORTFOLIO_TIERS.map((tier) => {
    const banned = new Set<string>();
    const dropped: string[] = [];
    let positions = build(tier, banned);
    while (positions.length < 4 && dropped.length < 3 && positions.length > 0) {
      const dearest = [...positions].sort((a, b) =>
        b.allocation_usd - a.allocation_usd ||
        a.implied_value_usd / a.fees_usd - b.implied_value_usd / b.fees_usd)[0]!;
      banned.add(dearest.slug);
      dropped.push(dearest.name);
      positions = build(tier, banned);
    }
    const allocated = positions.reduce((n, p) => n + p.allocation_usd, 0);
    return {
      capital_usd: tier.capital,
      risk_cap: tier.riskCap,
      high_risk_allowed: tier.highRisk,
      positions,
      dropped,
      allocated_usd: allocated,
      fees_usd: Math.round(positions.reduce((n, p) => n + p.fees_usd, 0) * 100) / 100,
      minutes_per_week: positions.reduce((n, p) => n + p.minutes_per_week, 0),
      implied_value_usd: positions.reduce((n, p) => n + p.implied_value_usd, 0),
      blended_risk: allocated === 0 ? 0 : Math.round((positions.reduce((n, p) => n + p.risk_score * p.allocation_usd, 0) / allocated) * 10) / 10,
    };
  });
}

/** A listed protocol: it already trades, so the page shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's sector multiple and the listed peers it was read from. */
export interface SectorInfo {
  category: string;
  multiple: number;
  comps: number;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  global_multiple: number;
  median_age_days: number;
  counts: {
    protocols: number;
    ranked: number;
    watchlist: number;
    early: number;
    live: number;
    listed: number;
    set_aside: number;
  };
  sectors: SectorInfo[];
  rows: RadarRow[];
  live: LiveRow[];
  backtest: BacktestInfo;
  portfolios: PortfolioTier[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const bySlugAsc = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A whole day count from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whether a protocol records no token at all: no market cap, no CoinGecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product by construction, per the watchlist's rule. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names a product of an exchange begins with, per the watchlist's rule. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * Whether a protocol is a wrapped, staked or bridged product of one that already trades, by the
 * watchlist's own product rule: its category, a version-marked name, a name carrying the whole word
 * wrapped, staked or staking, or a name that begins with an exchange's.
 */
export function isProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSIONED.test(p.name)) return true;
  const words = p.name.toLowerCase().split(/[^a-z]+/);
  if (words.includes('wrapped') || words.includes('staked') || words.includes('staking')) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

/** Whether the board may rank a protocol: it records no token and is not a product of one that trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isProduct(p);
}

/** The sector multiples: one per category the snapshot names, plus the market-wide fallback. */
export interface SectorTable {
  global: number;
  byCategory: Map<string, SectorInfo>;
}

/** A listed protocol's market-cap-to-TVL ratio, winsorised to the model's band; null when it has none. */
function clampedRatio(p: SnapshotProtocol): number | null {
  if (isPreToken(p) || p.mcap_usd === null || p.tvl_usd <= 0) return null;
  const raw = p.mcap_usd / p.tvl_usd;
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.min(MODEL.winsor_max, Math.max(MODEL.winsor_min, raw));
}

/** A multiple held inside the model's floor and ceiling, at the dashboard's four-decimal rounding. */
function boundedMultiple(value: number): number {
  return round4(Math.min(MODEL.multiple_max, Math.max(MODEL.multiple_min, value)));
}

export function sectorMultiples(snapshot: Snapshot): SectorTable {
  const ratiosByCategory = new Map<string, number[]>();
  const everyRatio: number[] = [];
  for (const p of snapshot.protocols) {
    const ratio = clampedRatio(p);
    if (ratio === null) continue;
    everyRatio.push(ratio);
    if (p.category === null) continue;
    const list = ratiosByCategory.get(p.category) ?? [];
    list.push(ratio);
    ratiosByCategory.set(p.category, list);
  }
  const globalRaw = everyRatio.length > 0 ? median(everyRatio) : 0.2;
  const byCategory = new Map<string, SectorInfo>();
  for (const [category, ratios] of ratiosByCategory) {
    const shrunk = (ratios.length * median(ratios) + MODEL.shrink_peers * globalRaw) / (ratios.length + MODEL.shrink_peers);
    byCategory.set(category, { category, multiple: boundedMultiple(shrunk), comps: ratios.length });
  }
  return { global: boundedMultiple(globalRaw), byCategory };
}

/** One direction of the dual-split backtest, or both pooled: what the multiples were read from, what they were tested on, and how the tested prices behaved. */
export interface BacktestSplit {
  /** How many listed comps the multiples were read from. */
  train: number;
  /** How many held-out listed protocols were priced and checked. */
  tested: number;
  /** The median absolute pricing error on the held-out half, in percent of the real market cap. */
  median_error_pct: number;
  /** The share of held-out prices that landed within a factor of two of the real market cap, in percent. */
  within_2x_pct: number;
  /** The share of held-out comps whose own ratio sits at or below the multiple they were priced with, in percent — a median behaving like a median reads about 50. */
  below_pct: number;
  /** The rank correlation (Spearman) between the prices this direction gave and the market's own caps. */
  spearman: number;
}

/** The model's out-of-sample check on itself, run on the snapshot's listed protocols. */
export interface BacktestInfo {
  /** The listed protocols that carry a usable market-cap-to-TVL ratio — the whole evidence base. */
  comps: number;
  /** Every listed protocol in the snapshot, evidence or not. */
  listed: number;
  a_to_b: BacktestSplit;
  b_to_a: BacktestSplit;
  pooled: BacktestSplit;
  /** The same pricing test run in-sample — every comp priced by the full table it helped set — kept only as the scale the split is read against. */
  in_sample: { median_error_pct: number; within_2x_pct: number };
}

/** One priced protocol of a backtest direction: what the model said, what the market said, and the multiple it was priced with. */
interface PricedComp {
  predicted: number;
  actual: number;
  multiple: number;
  ownRatio: number;
}

/** Price one set of protocols from a multiple table read off another set: the backtest's one move. */
function priceComps(table: SectorTable, test: SnapshotProtocol[]): PricedComp[] {
  return test.map((p) => {
    const multiple = (p.category !== null ? table.byCategory.get(p.category)?.multiple : undefined) ?? table.global;
    return { predicted: p.tvl_usd * multiple, actual: p.mcap_usd!, multiple, ownRatio: clampedRatio(p)! };
  });
}

/** Spearman's rank correlation between two equal-length series, ties sharing their average rank. */
function spearman(xs: number[], ys: number[]): number {
  const ranks = (v: number[]): number[] => {
    const order = v.map((n, i) => ({ n, i })).sort((a, b) => a.n - b.n);
    const out = new Array<number>(v.length);
    for (let k = 0; k < order.length; k++) {
      let j = k;
      while (j + 1 < order.length && order[j + 1]!.n === order[k]!.n) j++;
      const avg = (k + j) / 2 + 1;
      for (let m = k; m <= j; m++) out[order[m]!.i] = avg;
      k = j;
    }
    return out;
  };
  const rx = ranks(xs);
  const ry = ranks(ys);
  const n = xs.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    cov += (rx[i]! - mx) * (ry[i]! - my);
    vx += (rx[i]! - mx) ** 2;
    vy += (ry[i]! - my) ** 2;
  }
  return Math.round((cov / Math.sqrt(vx * vy)) * 100) / 100;
}

/** A BacktestSplit out of the protocols one direction priced. */
function summariseSplit(train: number, priced: PricedComp[]): BacktestSplit {
  const apes = priced.map((c) => Math.abs(c.predicted - c.actual) / c.actual);
  const within2x = priced.filter((c) => c.predicted / c.actual >= 0.5 && c.predicted / c.actual <= 2).length;
  const below = priced.filter((c) => c.ownRatio <= c.multiple).length;
  return {
    train,
    tested: priced.length,
    median_error_pct: Math.round(median(apes) * 1000) / 10,
    within_2x_pct: Math.round((within2x / priced.length) * 100),
    below_pct: Math.round((below / priced.length) * 100),
    spearman: spearman(priced.map((c) => c.predicted), priced.map((c) => c.actual)),
  };
}

/**
 * The dual-split backtest: the listed comps are halved within each category (slugs alternate,
 * the starting half alternating by category so the halves come out even, so the split is fixed
 * by the snapshot alone), each half's sector multiples are read with the model's own pipeline,
 * and every protocol in the other half is priced from its TVL and checked against the market
 * cap the market actually gave it. No comp is ever priced by a multiple it helped set. What
 * the split can grade is the model's one priced step — the multiple as a category's centre:
 * whether that centre is calibrated (about half of each held-out half trades below it) and
 * whether it survives being read from half the evidence (its errors barely move against the
 * in-sample run, where every comp is priced by the table it helped set).
 */
export function backtestOf(snapshot: Snapshot): BacktestInfo {
  const comps = snapshot.protocols.filter((p) => p.category !== null && clampedRatio(p) !== null);
  const byCategory = new Map<string, SnapshotProtocol[]>();
  for (const p of comps) {
    const list = byCategory.get(p.category!) ?? [];
    list.push(p);
    byCategory.set(p.category!, list);
  }
  const halfA: SnapshotProtocol[] = [];
  const halfB: SnapshotProtocol[] = [];
  [...byCategory.keys()].sort(bySlugAsc).forEach((category, j) => {
    const list = [...byCategory.get(category)!].sort((a, b) => bySlugAsc(a.slug, b.slug));
    list.forEach((p, i) => ((i + j) % 2 === 0 ? halfA : halfB).push(p));
  });
  const ab = priceComps(sectorMultiples({ ...snapshot, protocols: halfA }), halfB);
  const ba = priceComps(sectorMultiples({ ...snapshot, protocols: halfB }), halfA);
  const inSample = summariseSplit(comps.length, priceComps(sectorMultiples(snapshot), comps));
  return {
    comps: comps.length,
    listed: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    a_to_b: summariseSplit(halfA.length, ab),
    b_to_a: summariseSplit(halfB.length, ba),
    pooled: summariseSplit(comps.length, [...ab, ...ba]),
    in_sample: { median_error_pct: inSample.median_error_pct, within_2x_pct: inSample.within_2x_pct },
  };
}

/** The four factors one protocol is scored by, each rounded the way the dashboard states them. */
export interface Factors {
  sectorMultiple: number;
  momentum: number;
  endurance: number;
  reach: number;
  age: number | null;
}

export function factorsOf(p: SnapshotProtocol, asOf: string, sectors: SectorTable, medianAge: number): Factors {
  const age = ageDays(asOf, p.listed_at);
  const ownMultiple = p.category !== null ? sectors.byCategory.get(p.category)?.multiple : undefined;
  const sectorMultiple = ownMultiple ?? sectors.global;
  const weeklyChange = p.change_7d ?? 0;
  const momentum = round4(1 + MODEL.momentum_weight * Math.tanh(weeklyChange / MODEL.momentum_scale));
  const cappedAge = Math.min(age ?? medianAge, MODEL.endurance_days);
  const enduranceShare = Math.log1p(cappedAge) / Math.log1p(MODEL.endurance_days);
  const endurance = round4(MODEL.endurance_floor + MODEL.endurance_range * enduranceShare);
  const extraChains = Math.min(Math.max(p.chains.length - 1, 0), MODEL.reach_max_chains);
  const reach = round4(1 + MODEL.reach_per_chain * extraChains);
  return { sectorMultiple, momentum, endurance, reach, age };
}

/** A protocol's implied value and its factors: TVL times the four factors, a whole dollar at least 1. */
export function impliedValue(p: SnapshotProtocol, asOf: string, sectors: SectorTable, medianAge: number): { implied: number; factors: Factors } {
  const factors = factorsOf(p, asOf, sectors, medianAge);
  const implied = Math.max(1, Math.round(p.tvl_usd * factors.sectorMultiple * factors.momentum * factors.endurance * factors.reach));
  return { implied, factors };
}

/** The snapshot's median known age in days: the neutral score for a protocol with no listing date. */
export function medianKnownAge(snapshot: Snapshot): number {
  const ages = snapshot.protocols.map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((a): a is number => a !== null);
  return ages.length > 0 ? Math.round(median(ages)) : 365;
}

// ---------------------------------------------------------------- the farm plan

/** A chain's fee class: the one fact gasFor, gasUsdFor and weeklyGasFor all read from. */
type FeeClass = 'ethereum' | 'solana' | 'cheap' | 'standard';

function feeClassOf(chain: string): FeeClass {
  if (chain === 'Ethereum') return 'ethereum';
  if (chain === 'Solana') return 'solana';
  return CHEAP_CHAINS.includes(chain) ? 'cheap' : 'standard';
}

/** What a qualifying action costs in gas on a chain, by the chain's fee class. */
function gasFor(chain: string): string {
  const words: Record<FeeClass, string> = {
    ethereum: 'about $10 of ETH in gas',
    solana: 'under $0.10 of SOL in fees',
    cheap: 'about $1 of gas',
    standard: 'about $2 of gas',
  };
  return words[feeClassOf(chain)];
}

/** Capital bands by TVL, richest first: the first band a protocol's TVL reaches sets its position size. */
const CAPITAL_BANDS: ReadonlyArray<readonly [number, number]> = [
  [1_000_000_000, 250],
  [100_000_000, 150],
  [25_000_000, 100],
];

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  for (const [floor, capital] of CAPITAL_BANDS) if (p.tvl_usd >= floor) return capital;
  return 50;
}

/** Hold windows by age in days, youngest first: younger protocols get the longer qualifying window. */
const HOLD_BANDS: ReadonlyArray<readonly [number, number]> = [
  [180, 90],
  [365, 60],
  [730, 45],
];

/** How long to hold, from the protocol's age: younger protocols get the longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  for (const [under, days] of HOLD_BANDS) if (age < under) return days;
  return 30;
}

/** The low-fee chains, priced at about a dollar an action: the same list gasFor names in words. */
const CHEAP_CHAINS = ['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BNB Chain', 'Avalanche', 'Gnosis', 'Linea', 'Scroll', 'zkSync Era', 'Mantle', 'Blast', 'Mode', 'Taiko', 'Fantom', 'Celo', 'Sonic', 'Berachain', 'Unichain', 'Ink', 'Soneium', 'World Chain', 'Zora', 'Abstract', 'Monad'];

/** What one on-chain action costs in network fees on a chain, in dollars: gasFor as a number. */
function gasUsdFor(chain: string): number {
  const dollars: Record<FeeClass, number> = { ethereum: 10, solana: 0.1, cheap: 1, standard: 2 };
  return dollars[feeClassOf(chain)];
}

/** What the plan's weekly qualifying action costs on a chain, in words, from the chain's fee class. */
function weeklyGasFor(chain: string): string {
  const words: Record<FeeClass, string> = {
    ethereum: 'about $10 of ETH in gas a week',
    solana: 'under $0.10 of SOL in fees a week',
    cheap: 'about $1 of gas a week',
    standard: 'about $2 of gas a week',
  };
  return words[feeClassOf(chain)];
}

/**
 * The chain a farm plan runs on, and its alternate: the protocol's chains ordered by fee class,
 * cheapest first (stable, so equal-fee chains keep the snapshot's order). A protocol that lives
 * on Ethereum and on a low-fee chain is farmed where the same action costs about $1, not $10.
 */
/** The protocol's chains ordered by fee class, cheapest first — a plan runs on the head of this list. */
function chainsByFee(p: SnapshotProtocol): string[] {
  return [...p.chains].sort((a, b) => gasUsdFor(a) - gasUsdFor(b));
}

export function farmChainOf(p: SnapshotProtocol): { chain: string; alt: string | null } {
  const ordered = chainsByFee(p);
  return { chain: ordered[0] ?? 'its main chain', alt: ordered[1] ?? null };
}

/**
 * A plan's budget, from the protocol's own record: the capital of its TVL band, the hold of its
 * age band, and the fees of the seven fixed actions plus one weekly action across the hold, all
 * priced on the protocol's cheapest chain's fee class. Deterministic in the record alone, like the steps.
 */
export function planEconomics(p: SnapshotProtocol, age: number | null): PlanEconomics {
  const holdDays = holdDaysFor(age);
  const weekCount = Math.max(1, Math.ceil(holdDays / 7));
  const perAction = gasUsdFor(farmChainOf(p).chain);
  const feeTotal = Math.round((7 + weekCount) * perAction * 100) / 100;
  return { capital_usd: capitalFor(p), fees_usd: feeTotal, hold_days: holdDays, weeks: weekCount, minutes_per_week: 10 };
}

/**
 * A fee figure printed one way on every surface that shows it — the plan's step text, the
 * drawer's budget total, the board's fee column: whole dollars plain, a fractional fee exact
 * to the cent, never rounded up or down. A $1.40 plan reads $1.40 everywhere, not $1 in the
 * header and $1.4 in its own first step.
 */
export function feeText(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

/** A small deterministic pick between two phrasings, from the slug, so plans do not read as one stamp. */
function variant(slug: string, salt: number): number {
  let h = salt;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) % 997;
  return h % 2;
}

interface CategoryPlay {
  core: (name: string, chain: string, capital: number) => string;
  depth: (name: string, chain: string, capital: number) => string;
  risk: string;
}

const PLAYS: Record<string, CategoryPlay> = {
  Lending: {
    core: (n, c, k) => `Supply $${k} of USDC to ${n} on ${c} and leave the deposit untouched so the supply balance starts counting.`,
    depth: (n, c, k) => `Borrow no more than 35% against the supply, park the borrowed USDC back into ${n} once, and keep the health factor above 1.8 at all times.`,
    risk: `Watch the health factor weekly: if it drifts toward 1.5, repay part of the borrow before anything else.`,
  },
  CDP: {
    core: (n, c, k) => `Open a vault in ${n} on ${c}, lock $${k} of collateral at no more than half the maximum loan, and mint the stablecoin it issues.`,
    depth: (n, c, k) => `Park the minted stablecoin in ${n}'s own stability pool or a paired vault so both sides of the position stay inside the protocol.`,
    risk: `Keep the collateral ratio at twice the liquidation line; a 30% drop in the collateral must not be able to liquidate you.`,
  },
  Dexs: {
    core: (n, c, k) => `Provide $${k} of liquidity to ${n}'s busiest stable or majors pool on ${c}, split evenly on both sides of the pair.`,
    depth: (n, c, k) => `Route ten ordinary swaps through ${n} across the first week, in normal sizes, so the wallet shows real use and not one touch.`,
    risk: `Check the position's range and impermanent loss every week; a pool that has drifted far from your entry price is a position to rebalance, not to forget.`,
  },
  'Risk Curators': {
    core: (n, c, k) => `Deposit $${k - Math.round(k * 0.4)} of USDC into a ${n} vault on ${c} — the main share of the plan's $${k} — and hold the vault shares in the same wallet.`,
    depth: (n, c, k) => `Put the remaining $${Math.round(k * 0.4)} into a different ${n} vault with a different strategy, so the plan's $${k} sits split across two vaults and the wallet is active in more than one market the curator runs.`,
    risk: `Read the vault's market list before depositing: a curator vault is only as safe as the riskiest market it lends into.`,
  },
  'Onchain Capital Allocator': {
    core: (n, c, k) => `Deposit $${k - Math.round(k * 0.4)} of USDC into a ${n} vault on ${c} — the main share of the plan's $${k} — and keep the shares; do not round-trip the deposit.`,
    depth: (n, c, k) => `Add the remaining $${Math.round(k * 0.4)} in another ${n} vault on ${c} once the first share has sat for a full week, completing the plan's $${k} across two vaults.`,
    risk: `Check which lending markets the allocator can move into, and set a calendar note to re-check after any strategy change it announces.`,
  },
  Yield: {
    core: (n, c, k) => `Deposit $${k} into ${n}'s main yield position on ${c} and hold the receipt token it returns.`,
    depth: (n, c, k) => `Stake the receipt token in ${n}'s own staking or gauge contract, if it offers one, so the position earns and registers at the same time.`,
    risk: `Trace where the yield comes from before adding more: if the page cannot say, treat the position as speculative and keep it small.`,
  },
  'Yield Aggregator': {
    core: (n, c, k) => `Deposit $${k - Math.round(k * 0.4)} of USDC into a ${n} vault on ${c} — the main share of the plan's $${k}; the vault's auto-compounding starts the activity record.`,
    depth: (n, c, k) => `Open the second vault position with the remaining $${Math.round(k * 0.4)} in a different asset on ${n}, so the plan's $${k} is split across two vaults and the wallet is not a one-vault visitor.`,
    risk: `Confirm the vault's underlying strategy and its withdrawal terms; some aggregator vaults lock or queue exits.`,
  },
  RWA: {
    core: (n, c, k) => `Complete ${n}'s onboarding on ${c} and mint $${k} of its yield-bearing asset; hold the asset in the minting wallet.`,
    depth: (n, c, k) => `Use the minted asset in one of ${n}'s listed integrations — a lending market or vault that accepts it — rather than letting it sit idle.`,
    risk: `Read the redemption terms first: real-world-asset tokens can redeem on a schedule, not on demand, and some are permissioned to hold.`,
  },
  Derivatives: {
    core: (n, c, k) => `Deposit $${k} of USDC as margin on ${n} and open one small hedged position: long the spot asset, short the same size on the perp.`,
    depth: (n, c, k) => `Keep the hedge on through two funding cycles and rebalance once, so the wallet shows a trader's pattern and not a single deposit.`,
    risk: `A hedge is only a hedge while both legs are open; if one leg is liquidated or closed, close the other the same day.`,
  },
  Synthetics: {
    core: (n, c, k) => `Deposit $${k} of collateral into ${n} on ${c} and mint a small position of its synthetic asset against it.`,
    depth: (n, c, k) => `Hold the synthetic through a full week and make one adjustment trade inside ${n} so the account shows ongoing use.`,
    risk: `Synthetic positions carry a debt pool share: check the global debt figure, not only your own collateral ratio.`,
  },
  'Basis Trading': {
    core: (n, c, k) => `Open the basis position through ${n}: $${k} long the spot asset with an equal short on its perpetual, both legs the same size.`,
    depth: (n, c, k) => `Rebalance the two legs once after the first week so the position stays delta-neutral as prices move.`,
    risk: `The trade earns funding and loses on slippage and liquidations; keep margin headroom of at least twice the expected weekly move.`,
  },
  Indexes: {
    core: (n, c, k) => `Mint $${k} of ${n}'s index token on ${c} and hold it; minting, not buying on a secondary market, is the action the protocol records.`,
    depth: (n, c, k) => `Provide a small amount of liquidity for the index token where ${n} lists a pool, so the wallet both mints and supports the market.`,
    risk: `An index token is the basket's risk, not one asset's: read the current composition before minting more.`,
  },
  Launchpad: {
    core: (n, c, k) => `Register the wallet with ${n} on ${c}, complete any allowlist or staking step it asks for, and keep $${k} ready for the next sale.`,
    depth: (n, c, k) => `Take part in one live sale on ${n} at a size you can hold to unlock, and keep the allocation in the same wallet.`,
    risk: `Launchpad allocations can lock or vest; read the unlock schedule before committing, and never borrow to fill an allocation.`,
  },
  'Staking Pool': {
    core: (n, c, k) => `Stake $${k} of the chain's staking asset through ${n} on ${c} and keep the staking receipt in the wallet.`,
    depth: (n, c, k) => `Delegate or restake the receipt once through ${n}'s own second product, if it offers one, so the stake is visibly active.`,
    risk: `Staking has an unbonding period: know how many days an exit takes before you need the funds back.`,
  },
  Restaking: {
    core: (n, c, k) => `Restake $${k} of a liquid staking token through ${n} on ${c} and keep the restaked position open.`,
    depth: (n, c, k) => `Pick one actively validated service inside ${n} and direct the restake to it, rather than leaving the default setting untouched.`,
    risk: `Restaking stacks slashing risk on staking risk; keep the position to money that can sit through an unbonding queue.`,
  },
  'Liquidity Manager': {
    core: (n, c, k) => `Deposit $${k - Math.round(k / 4)} into a ${n} managed position on ${c} and let the manager open the range it runs.`,
    depth: (n, c, k) => `After the first rebalance the manager performs, add the remaining $${Math.round(k / 4)} as a top-up, completing the plan's $${k}, so the wallet shows a second, separate action.`,
    risk: `Managed liquidity still earns impermanent loss; check the position's range and fees earned every week.`,
  },
  'Leveraged Farming': {
    core: (n, c, k) => `Open a conservative leveraged farm in ${n} on ${c} with $${k} of equity at no more than 2x, in a stable or majors pair.`,
    depth: (n, c, k) => `Set the position's alerts and make one manual adjustment in the first week, so the account is managed and not abandoned.`,
    risk: `Leverage liquidates: at 2x a fast 40% move against the pair can close you out, so size it as the riskiest position in the plan.`,
  },
  Chain: {
    core: (n, c, k) => `Bridge $${k} to the ${n} network and make the wallet a real user of the chain: hold the gas token, not only a stablecoin.`,
    depth: (n, c, k) => `Use two native applications on the ${n} network in the first week — a swap and a lending deposit — in ordinary sizes.`,
    risk: `A young chain's bridges and explorers are its weak points; move a test amount first and keep the bulk back until the route has worked once.`,
  },
  Privacy: {
    core: (n, c, k) => `Deposit $${k} into ${n}'s shielded pool on ${c} from the farm wallet and keep the note the protocol issues.`,
    depth: (n, c, k) => `Make one shielded transfer inside ${n} to a second wallet you control, following the protocol's own guide exactly.`,
    risk: `Privacy tools draw compliance attention at exchanges: keep records of where the funds came from, and never mix the farm wallet with other people's money.`,
  },
  'Token Locker': {
    core: (n, c, k) => `Use ${n} on ${c} for its core job: lock a small token position of about $${Math.round(k / 2)} for a fixed term you choose.`,
    depth: (n, c, k) => `Create a second, shorter lock with a different token so the wallet shows repeat use of the locker, not a single test.`,
    risk: `A lock is one-way until it expires: never lock funds you may need, and double-check the unlock date before signing.`,
  },
  Farm: {
    core: (n, c, k) => `Deposit $${k} into ${n}'s headline farm on ${c} and stake the receipt in its rewards contract.`,
    depth: (n, c, k) => `Claim and restake the first week's rewards once, so the wallet completes the full farm cycle at least once.`,
    risk: `Farm rewards are usually paid in an illiquid or unlaunched token: value the position at its deposit, never at the quoted reward rate.`,
  },
};

const DEFAULT_PLAY: CategoryPlay = {
  core: (n, c, k) => `Deposit $${k} of USDC into ${n}'s main product on ${c} and keep the position open in the farm wallet.`,
  depth: (n, c, k) => `Make one second, different action inside ${n} — a vote, a claim, or moving part of the position to a second market it runs — so the wallet is a user, not a passer-by.`,
  risk: `Before adding anything, read how a position here is exited and how long an exit takes; a position you cannot leave is a cost, not a farm.`,
};

function playFor(p: SnapshotProtocol): CategoryPlay {
  return (p.category !== null ? PLAYS[p.category] : undefined) ?? DEFAULT_PLAY;
}

/** A step as one string: the action, then its cost and its time, inside the gate's 20..600 characters. */
function step(text: string, cost: string, time: string): string {
  let s = `${text} Cost: ${cost}. Time: ${time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, generated from the
 * protocol's own record — its category's play, its cheapest two chains, a capital size from its TVL,
 * a holding window from its age. The first step states the plan's whole fee budget up front (the
 * same figure the row's farm.fees_usd carries), and the weekly step is priced on the row's
 * cheapest chain, so a plan on Ethereum-and-Base never quotes a ten-dollar week. Nothing in a plan names a protocol
 * the generator was not given.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const { chain: home, alt: away } = farmChainOf(p);
  const econ = planEconomics(p, age);
  const play = playFor(p);
  const gas = gasFor(home);
  const capital = econ.capital_usd;
  const hold = econ.hold_days;

  const budgetNote = `Budget the whole plan before starting: about ${feeText(econ.fees_usd)} of network fees across the ${hold} days, on top of the $${capital} position, which comes back when you exit.`;
  const setupText =
    variant(p.slug, 7) === 0
      ? `Open a fresh wallet for ${p.name} alone, fund it on ${home} with ${gas}, and keep its seed phrase offline; never farm from a wallet that holds savings. ${budgetNote}`
      : `Create a dedicated wallet for this farm, move ${gas} worth of fees plus the position money to it on ${home}, and write the seed phrase down offline. ${budgetNote}`;

  const rotatesChains = away !== undefined && variant(p.slug, 13) === 0;
  const cadenceText = rotatesChains
    ? `Repeat one qualifying action every week — a top-up, a swap or a vote — alternating between ${home} and ${away}, so the activity reads as a pattern across chains.`
    : `Repeat one qualifying action every week — a small top-up, a swap or a vote inside ${p.name} — so the wallet shows a pattern over time, not a single touch.`;

  const holdText = `Hold the position for at least ${hold} days so it spans several weekly snapshots, and check ${p.name}'s points or rewards page once a month; claim only through a link the protocol itself publishes, and never pay anyone to claim for you.`;
  const exitText = `${play.risk} Keep a log of the wallet, the dates and every transaction, and unwind within a week if a token or points program is announced or the position stops being counted.`;

  return [
    step(setupText, gas, '10 minutes'),
    step(play.core(p.name, home, capital), `$${capital} of capital across the plan plus ${gas}`, '15 minutes to set up'),
    step(play.depth(p.name, home, capital), 'the gas of two transactions, ' + gas, '20 minutes'),
    step(cadenceText, weeklyGasFor(home), '10 minutes a week'),
    step(holdText, `the $${capital} stays in the position`, `${hold} days`),
    step(exitText, gas + ' to exit', '20 minutes'),
  ];
}

// ---------------------------------------------------------------- the board

/** One listed protocol as the dashboard's live row: the market's own values, nothing computed. */
function toLiveRow(p: SnapshotProtocol): LiveRow {
  return {
    slug: p.slug,
    name: p.name,
    symbol: p.symbol,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
  };
}

/** The listed protocols the dashboard sets apart, by market cap, with the market's own values. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const listed = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX');
  listed.sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || bySlugAsc(a.slug, b.slug));
  return listed.slice(0, LIVE_ROWS).map(toLiveRow);
}

/** How many listed comparables a protocol's category has, or 0 when it has no category. */
function compsOf(sectors: SectorTable, category: string | null): number {
  return category !== null ? (sectors.byCategory.get(category)?.comps ?? 0) : 0;
}

/** One scored protocol as its board row at the given rank: record fields, the model's read, its farm plan. */
function toBoardRow(s: Scored, rank: number, sectors: SectorTable, watchlist: Set<string>): BoardRow {
  const p = s.p;
  const comps = compsOf(sectors, p.category);
  return {
    rank,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.factors.age,
    implied_value_usd: s.implied,
    base_value_usd: Math.max(1, Math.round(p.tvl_usd * s.factors.sectorMultiple)),
    sector_comps: comps,
    tier: tierOf(s.implied),
    watchlist: watchlist.has(p.slug),
    risk: riskOf(p, s.factors.age, comps),
    farm_chain: farmChainOf(p).chain,
    model: {
      sector_multiple: s.factors.sectorMultiple,
      momentum: s.factors.momentum,
      endurance: s.factors.endurance,
      reach: s.factors.reach,
    },
    farm: planEconomics(p, s.factors.age),
    farm_steps: farmSteps(p, s.factors.age),
  };
}

interface Scored {
  p: SnapshotProtocol;
  implied: number;
  factors: Factors;
}

/** The ranked board: every rankable pre-token protocol, strongest implied value first, ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const sectors = sectorMultiples(snapshot);
  const medianAge = medianKnownAge(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const scored: Scored[] = [];
  for (const p of snapshot.protocols) {
    if (!isRankable(p)) continue;
    const { implied, factors } = impliedValue(p, snapshot.as_of, sectors, medianAge);
    scored.push({ p, implied, factors });
  }
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || bySlugAsc(a.p.slug, b.p.slug));
  return scored.map((s, i) => toBoardRow(s, i + 1, sectors, watchlist));
}

/** One board row flattened for the dashboard: the model's four factors ride at the top level. */
function toRadarRow(r: BoardRow, peers: Map<string, PeerRate>): RadarData['rows'][number] {
  return {
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    listed_at: r.listed_at,
    age_days: r.age_days,
    implied_value_usd: r.implied_value_usd,
    base_value_usd: r.base_value_usd,
    sector_comps: r.sector_comps,
    peer: r.category !== null ? (peers.get(r.category) ?? null) : null,
    tier: r.tier,
    watchlist: r.watchlist,
    risk: r.risk,
    verdict: verdictOf(r.tier, r.risk, r.farm.fees_usd),
    farm_chain: r.farm_chain,
    sector_multiple: r.model.sector_multiple,
    momentum: r.model.momentum,
    endurance: r.model.endurance,
    reach: r.model.reach,
    farm: r.farm,
    farm_steps: r.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const sectors = sectorMultiples(snapshot);
  const peers = peerRatesOf(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const tallies = {
    early: board.filter((r) => !watchlist.has(r.slug)).length,
    listed: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    setAside: snapshot.protocols.filter((p) => isPreToken(p) && isProduct(p)).length,
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    global_multiple: sectors.global,
    median_age_days: medianKnownAge(snapshot),
    counts: {
      protocols: snapshot.protocols.length,
      ranked: board.length,
      watchlist: snapshot.watchlist.length,
      early: tallies.early,
      live: live.length,
      listed: tallies.listed,
      set_aside: tallies.setAside,
    },
    sectors: [...sectors.byCategory.values()].sort((a, b) => b.multiple - a.multiple || bySlugAsc(a.category, b.category)),
    rows: board.map((r) => toRadarRow(r, peers)),
    live,
    backtest: backtestOf(snapshot),
  };
  radar.portfolios = buildPortfolios(radar.rows);
  return { board, radar };
}

/** A finite number field, or null when the record carries anything else. */
function numberOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** A string field, or null when the record carries anything else. */
function stringOrNull(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

/** One protocol record out of the snapshot, with every optional field normalised to null. */
function toProtocol(v: unknown, i: number): SnapshotProtocol {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
  const p = v as Record<string, unknown>;
  if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
    throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
  }
  return {
    slug: p.slug,
    name: p.name,
    category: stringOrNull(p.category),
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: p.tvl_usd,
    change_7d: numberOrNull(p.change_7d),
    mcap_usd: numberOrNull(p.mcap_usd),
    listed_at: stringOrNull(p.listed_at),
    gecko_id: stringOrNull(p.gecko_id),
    symbol: stringOrNull(p.symbol),
  };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => toProtocol(v, i));
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100 to 4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.farm.capital_usd > 0) || !(r.farm.fees_usd > 0) || !(r.farm.hold_days > 0) || r.farm.weeks < 1) return `${r.slug} has a farm budget that does not add up`;
    if (r.base_value_usd <= 0 || r.sector_comps < 0) return `${r.slug} has a base value or comp count that does not add up`;
    if (!Number.isInteger(r.risk.score) || r.risk.score < 0 || r.risk.score > 100) return `${r.slug} has a risk score of ${r.risk.score}`;
    if (r.risk.band !== riskBandOf(r.risk.score)) return `${r.slug} has a risk band that does not match its score`;
    if (r.risk.parts.length !== 5 || r.risk.parts.reduce((n, part) => n + part.points, 0) !== r.risk.score) {
      return `${r.slug} has risk parts that do not add up to its score`;
    }
    if (r.chains.length > 0 && !r.chains.includes(r.farm_chain)) return `${r.slug} farms on ${r.farm_chain}, a chain it does not run on`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
