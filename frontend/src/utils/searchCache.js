const MAX_QUERY_CACHE_ENTRIES = 120;
const MAX_INDEX_CACHE_ENTRIES = 24;
const QUERY_KEY_SEPARATOR = '\u0000';

const suggestionCache = new Map();
const resultCache = new Map();
const searchIndexCache = new Map();
const datasetIds = new WeakMap();
let nextDatasetId = 1;

export const normalizeSearchQuery = (query) => (
  String(query == null ? '' : query).trim().toLowerCase().replace(/\s+/g, ' ')
);

export const getSearchDatasetKey = (namespace, dataset) => {
  if (!dataset || typeof dataset !== 'object') return String(namespace);

  let datasetId = datasetIds.get(dataset);
  if (!datasetId) {
    datasetId = nextDatasetId;
    nextDatasetId += 1;
    datasetIds.set(dataset, datasetId);
  }
  return `${String(namespace)}:${datasetId}`;
};

const createQueryKey = (datasetKey, query) => (
  `${String(datasetKey)}${QUERY_KEY_SEPARATOR}${normalizeSearchQuery(query)}`
);

const getLruValue = (cache, key) => {
  if (!cache.has(key)) return undefined;
  const value = cache.get(key);
  cache.delete(key);
  cache.set(key, value);
  return value;
};

const setLruValue = (cache, key, value, maxEntries) => {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > maxEntries) {
    cache.delete(cache.keys().next().value);
  }
  return value;
};

export const getCachedSuggestions = (datasetKey, query) => (
  getLruValue(suggestionCache, createQueryKey(datasetKey, query))
);

export const setCachedSuggestions = (datasetKey, query, suggestions) => (
  setLruValue(
    suggestionCache,
    createQueryKey(datasetKey, query),
    suggestions,
    MAX_QUERY_CACHE_ENTRIES,
  )
);

export const getCachedSearchResults = (datasetKey, query) => (
  getLruValue(resultCache, createQueryKey(datasetKey, query))
);

export const setCachedSearchResults = (datasetKey, query, results) => (
  setLruValue(
    resultCache,
    createQueryKey(datasetKey, query),
    results,
    MAX_QUERY_CACHE_ENTRIES,
  )
);

export const getCachedSearchIndex = (datasetKey) => (
  getLruValue(searchIndexCache, String(datasetKey))
);

export const setCachedSearchIndex = (datasetKey, index) => (
  setLruValue(searchIndexCache, String(datasetKey), index, MAX_INDEX_CACHE_ENTRIES)
);

export const clearSearchCache = (datasetKey) => {
  if (datasetKey == null) {
    suggestionCache.clear();
    resultCache.clear();
    searchIndexCache.clear();
    return;
  }

  const datasetPrefix = String(datasetKey);
  const keyPrefix = `${datasetPrefix}${QUERY_KEY_SEPARATOR}`;
  const childPrefix = `${datasetPrefix}:`;
  [suggestionCache, resultCache].forEach((cache) => {
    [...cache.keys()].forEach((key) => {
      if (key.startsWith(keyPrefix) || key.startsWith(childPrefix)) cache.delete(key);
    });
  });
  [...searchIndexCache.keys()].forEach((key) => {
    if (key === datasetPrefix || key.startsWith(childPrefix)) searchIndexCache.delete(key);
  });
};
