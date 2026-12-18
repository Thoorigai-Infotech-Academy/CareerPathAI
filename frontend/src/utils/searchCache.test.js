import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearSearchCache,
  getCachedSearchIndex,
  getCachedSearchResults,
  getCachedSuggestions,
  getSearchDatasetKey,
  setCachedSearchIndex,
  setCachedSearchResults,
  setCachedSuggestions,
} from './searchCache.js';

test('suggestion cache normalizes queries and isolates datasets', () => {
  clearSearchCache();
  const suggestions = [{ value: 'Backend Engineer' }];

  setCachedSuggestions('jobs:user-1', '  BACKEND   engineer ', suggestions);
  setCachedSuggestions('jobs:user-1:jobs-suggestions', 'backend', suggestions);
  setCachedSearchResults('jobs:user-1', 'Backend Engineer', suggestions);

  assert.equal(getCachedSuggestions('jobs:user-1', 'backend engineer'), suggestions);
  assert.equal(getCachedSuggestions('jobs:user-2', 'backend engineer'), undefined);
  assert.equal(getCachedSuggestions('jobs:user-1:jobs-suggestions', 'BACKEND'), suggestions);
  assert.equal(getCachedSearchResults('jobs:user-1', ' backend engineer '), suggestions);
  clearSearchCache('jobs:user-1');
  assert.equal(getCachedSuggestions('jobs:user-1', 'backend engineer'), undefined);
  assert.equal(getCachedSuggestions('jobs:user-1:jobs-suggestions', 'backend'), undefined);
  assert.equal(getCachedSearchResults('jobs:user-1', 'backend engineer'), undefined);
});

test('search datasets get stable per-object keys and indexed data is cached', () => {
  clearSearchCache();
  const firstDataset = [{ id: 1 }];
  const secondDataset = [{ id: 1 }];
  const firstKey = getSearchDatasetKey('jobs:user-1', firstDataset);
  const index = [{ normalizedTitle: 'backend engineer' }];

  assert.equal(getSearchDatasetKey('jobs:user-1', firstDataset), firstKey);
  assert.notEqual(getSearchDatasetKey('jobs:user-1', secondDataset), firstKey);
  setCachedSearchIndex(firstKey, index);
  assert.equal(getCachedSearchIndex(firstKey), index);
  clearSearchCache();
  assert.equal(getCachedSearchIndex(firstKey), undefined);
});

test('suggestion cache evicts least-recently-used entries at its size cap', () => {
  clearSearchCache();
  for (let index = 0; index < 121; index += 1) {
    setCachedSuggestions('jobs:cap-test', `query-${index}`, [index]);
  }

  assert.equal(getCachedSuggestions('jobs:cap-test', 'query-0'), undefined);
  assert.deepEqual(getCachedSuggestions('jobs:cap-test', 'query-120'), [120]);
  clearSearchCache();
});
