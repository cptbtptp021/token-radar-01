import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASELINE_MODEL,
  MODEL,
  buildBoard,
  farmAudit,
  isExcludedDerivative,
  isRankable,
} from '../lib/model.ts';

function preToken(overrides = {}) {
  return {
    slug: 'protocol',
    name: 'Protocol',
    category: null,
    chains: ['Ethereum'],
    tvl_usd: 1_000_000,
    change_7d: 10,
    mcap_usd: null,
    listed_at: null,
    gecko_id: null,
    symbol: null,
    ...overrides,
  };
}

test('baseline model keeps the shipped formula constants unchanged', () => {
  assert.deepEqual(BASELINE_MODEL, MODEL);
});

test('wrapped and staking derivatives are excluded from the early rankable pool', () => {
  const wrapped = preToken({ slug: 'wrapped-asset', name: 'Wrapped Asset', category: 'Stablecoin Wrapper' });
  const staking = preToken({ slug: 'liquid-staking', name: 'Liquid Staking Vault', category: 'Liquid Staking' });
  const restaking = preToken({ slug: 'restaking', name: 'Restaking Vault', category: 'Restaking' });
  const anchoredBtc = preToken({ slug: 'anchored-btc', name: 'Anchor BTC Vault', category: 'Anchor BTC' });
  const ordinary = preToken({ slug: 'ordinary', name: 'Ordinary Vault', category: 'Lending' });

  assert.equal(isExcludedDerivative(wrapped), true);
  assert.equal(isExcludedDerivative(staking), true);
  assert.equal(isExcludedDerivative(restaking), true);
  assert.equal(isExcludedDerivative(anchoredBtc), true);
  assert.equal(isRankable(wrapped), false);
  assert.equal(isRankable(staking), false);
  assert.equal(isRankable(restaking), false);
  assert.equal(isRankable(ordinary), true);
});

test('a watchlist derivative still appears on the board coverage floor', () => {
  const derivative = preToken({
    slug: 'watchlist-staking',
    name: 'Watchlist Staking Pool',
    category: 'Staking Pool',
  });
  const ordinary = preToken({ slug: 'ordinary', name: 'Ordinary Vault', category: 'Lending' });
  const snapshot = {
    as_of: '2026-12-04',
    source: 'test snapshot',
    floor_usd: 10_000_000,
    protocols: [derivative, ordinary],
    watchlist: [derivative.slug],
  };

  const board = buildBoard(snapshot);
  const slugs = board.map((row) => row.slug);
  assert.ok(slugs.includes(derivative.slug));
  assert.ok(slugs.includes(ordinary.slug));
});

test('farm audit records snapshot facts and leaves reward eligibility unknown', () => {
  const protocol = preToken({ slug: 'audit-protocol', name: 'Audit Protocol', chains: ['Base', 'Ethereum'] });
  const audit = farmAudit(protocol, 120);

  assert.deepEqual(audit.entry, { slug: protocol.slug, name: protocol.name, gecko_id: null });
  assert.deepEqual(audit.chains, ['Base', 'Ethereum']);
  assert.equal(audit.capital_usd, 50);
  assert.equal(audit.hold_days, 60);
  assert.equal(audit.reward_eligibility, 'Unknown');
  assert.match(audit.eligibility_note, /not been confirmed/);
  assert.equal(audit.fees.length, 3);
  assert.match(audit.exit_condition, /official app/);
});
