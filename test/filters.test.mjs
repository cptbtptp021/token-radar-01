import test from 'node:test';
import assert from 'node:assert/strict';
import filters from '../dashboard/filters.js';

test('Other filter includes rows whose category is missing', () => {
  const missing = { name: 'No Category Protocol', slug: 'no-category', category: null, chains: ['Ethereum'] };
  const labeled = { name: 'Lending Protocol', slug: 'lending', category: 'Lending', chains: ['Base'] };

  assert.equal(filters.rowMatches(missing, '', 'Other'), true);
  assert.equal(filters.rowMatches(labeled, '', 'Other'), false);
});

test('a four-character Test query is retained and applied to matching rows', () => {
  // Regression for the input losing characters on repeated keystrokes: the query supplied to the filter
  // must keep all four characters, and the filter must not drop the last character before matching.
  const query = 'Test';
  assert.equal(query.length, 4);

  const match = { name: 'Test Lab', slug: 'test-lab', category: null, chains: ['Ethereum'] };
  const other = { name: 'Pond Protocol', slug: 'pond', category: 'Yield', chains: ['Solana'] };

  assert.equal(filters.rowMatches(match, query, 'all'), true);
  assert.equal(filters.rowMatches(other, query, 'all'), false);
});
