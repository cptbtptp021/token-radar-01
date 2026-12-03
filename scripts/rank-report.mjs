// Baseline-vs-calibrated ranking report. The shipped formula stays in BASELINE_MODEL; the calibrated
// view uses the median market-cap-to-TVL ratio from listed comparable protocols in the sealed snapshot.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_MODEL,
  buildBoard,
  isExcludedDerivative,
  isPreToken,
  impliedValue,
} from '../lib/model.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const snapshotPath = process.argv[2] ?? path.join(repoRoot, 'input', 'snapshot.json');
const outDir = path.join(repoRoot, 'reports');
fs.mkdirSync(outDir, { recursive: true });

const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));

const comparable = snapshot.protocols.filter(
  (p) => !isPreToken(p) && p.category !== 'CEX' && p.tvl_usd > 0 && p.mcap_usd > 0,
);
const ratios = comparable.map((p) => p.mcap_usd / p.tvl_usd).sort((a, b) => a - b);
const medianRatio = ratios[Math.floor(ratios.length / 2)] ?? 0;

const baselineBoard = buildBoard(snapshot, BASELINE_MODEL);
const baselineRank = new Map(baselineBoard.map((row, index) => [row.slug, index + 1]));

const calibrated = baselineBoard
  .map((row) => {
    const proxy = Math.max(1, Math.round(row.tvl_usd * medianRatio));
    return { ...row, calibrated_proxy_usd: proxy };
  })
  .sort((a, b) => b.calibrated_proxy_usd - a.calibrated_proxy_usd || (a.slug < b.slug ? -1 : 1));
const calibratedRank = new Map(calibrated.map((row, index) => [row.slug, index + 1]));

const moved = baselineBoard.map((row) => {
  const before = baselineRank.get(row.slug);
  const after = calibratedRank.get(row.slug);
  const delta = before - after;
  const { growthMult, maturityMult, age } = impliedValue(row, snapshot.as_of, BASELINE_MODEL);
  const reason =
    delta > 0
      ? 'The TVL/mcap market proxy ranks this row higher; the baseline formula’s growth and age adjustments had lowered its score.'
      : delta < 0
        ? 'The baseline growth/age multipliers rank this row higher; the TVL-only market proxy ranks it lower.'
        : 'Rank is unchanged under the baseline formula and the TVL/mcap proxy.';
  return {
    slug: row.slug,
    name: row.name,
    category: row.category,
    baseline_rank: before,
    calibrated_rank: after,
    rank_delta: delta,
    baseline_implied_usd: row.implied_value_usd,
    calibrated_proxy_usd: calibrated.find((x) => x.slug === row.slug).calibrated_proxy_usd,
    tvl_usd: row.tvl_usd,
    age_days: age,
    growth_multiplier: Math.round(growthMult * 1e4) / 1e4,
    maturity_multiplier: Math.round(maturityMult * 1e4) / 1e4,
    reason,
  };
});

const movers = moved
  .filter((row) => row.rank_delta !== 0)
  .sort((a, b) => Math.abs(b.rank_delta) - Math.abs(a.rank_delta));
const unchanged = moved.length - movers.length;

const excluded = snapshot.protocols.filter((p) => isPreToken(p) && isExcludedDerivative(p));

const topFive = baselineBoard.slice(0, 5).map((row) => ({
  rank: row.rank,
  entry: row.farm_audit.entry,
  chains: row.farm_audit.chains,
  capital_usd: row.farm_audit.capital_usd,
  hold_days: row.farm_audit.hold_days,
  fees: row.farm_audit.fees,
  exit_condition: row.farm_audit.exit_condition,
  reward_eligibility: row.farm_audit.reward_eligibility,
  eligibility_note: row.farm_audit.eligibility_note,
}));

const report = {
  snapshot_as_of: snapshot.as_of,
  comparables: comparable.length,
  median_mcap_per_tvl: medianRatio,
  baseline_model: BASELINE_MODEL,
  board_size: baselineBoard.length,
  unchanged_ranks: unchanged,
  moved_count: movers.length,
  movers: movers.slice(0, 25),
  excluded_derivatives: {
    count: excluded.length,
    slugs: excluded.map((p) => p.slug),
  },
  top_farm_audits: topFive,
};

fs.writeFileSync(path.join(outDir, 'rank-report.json'), JSON.stringify(report, null, 2) + '\n');

const md = [];
md.push('# Token radar ranking and farm-plan report');
md.push('');
md.push(`- Snapshot as of: ${snapshot.as_of}`);
md.push(`- Listed comparable protocols used for calibration: ${comparable.length}`);
md.push(`- Median market cap / TVL ratio: ${medianRatio.toFixed(4)}`);
md.push(`- Board size: ${baselineBoard.length}; unchanged ranks: ${unchanged}; moved ranks: ${movers.length}`);
md.push('');
md.push('## Rank changes (baseline formula vs TVL/mcap market proxy)');
md.push('');
if (movers.length === 0) {
  md.push('No row changed rank between the two views.');
} else {
  md.push('| Slug | Name | Category | Baseline | Calibrated | Delta | TVL | Reason |');
  md.push('| --- | --- | --- | ---: | ---: | ---: | ---: | --- |');
  for (const row of movers) {
    md.push(
      `| ${row.slug} | ${row.name} | ${row.category ?? 'Other'} | ${row.baseline_rank} | ${row.calibrated_rank} | ${row.rank_delta} | $${row.tvl_usd.toLocaleString()} | ${row.reason} |`,
    );
  }
}
md.push('');
md.push('## Excluded wrapped / staking derivatives');
md.push('');
md.push(`${excluded.length} pre-token derivative records were kept out of the early candidate pool. Watchlist records remain on the coverage floor even when they match these rules.`);
md.push('');
md.push('## Top five farm-plan audit');
md.push('');
for (const farm of topFive) {
  md.push(`### ${farm.rank}. ${farm.entry.name} (\`${farm.entry.slug}\`)`);
  md.push(`- Official entry in snapshot: slug \`${farm.entry.slug}\`; CoinGecko id: ${farm.entry.gecko_id ?? 'null'}. No website URL is present in the sealed snapshot, so none is listed.`);
  md.push(`- Supported chains: ${farm.chains.join(', ') || 'unknown'}`);
  md.push(`- Capital occupied: $${farm.capital_usd}; minimum hold: ${farm.hold_days} days`);
  md.push(`- Fees: ${farm.fees.join(' ')}`);
  md.push(`- Exit condition: ${farm.exit_condition}`);
  md.push(`- Reward eligibility: **${farm.reward_eligibility}**. ${farm.eligibility_note}`);
  md.push('');
}

fs.writeFileSync(path.join(outDir, 'rank-report.md'), md.join('\n') + '\n');
console.log(`wrote ${path.join(outDir, 'rank-report.json')} and rank-report.md`);
console.log(`comparables=${comparable.length} ratio=${medianRatio.toFixed(4)} moved=${movers.length} unchanged=${unchanged} excluded=${excluded.length}`);
