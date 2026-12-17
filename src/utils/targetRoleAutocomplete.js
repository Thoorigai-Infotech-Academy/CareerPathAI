import { getJobSearchIndex } from './jobSearch.js';
import {
  getCachedSuggestions,
  getSearchDatasetKey,
  normalizeSearchQuery,
  setCachedSuggestions,
} from './searchCache.js';

export const INITIAL_TARGET_ROLE_SEARCH = '';
export const TARGET_ROLE_SEARCH_PLACEHOLDER = 'Search your Skill Gaps & Learning Plan';
const TARGET_ROLE_SESSION_KEY_PREFIX = 'careerpath:learning-target-role:v1:';

const getSessionStorage = () => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch (error) {
    console.warn('Could not access the saved target job selection:', error);
    return null;
  }
};

const getQueryTokens = (query) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

const matchesQuery = (fields, tokens) => (
  tokens.every((token) => fields.some((field) => field.includes(token)))
);

const hasWordPrefixMatch = (words, tokens) => (
  tokens.some((token) => words.some((word) => word.startsWith(token)))
);

export const filterTargetJobs = (
  jobs,
  query,
  datasetKey = getSearchDatasetKey('job-search', jobs),
  indexDatasetKey = datasetKey,
) => {
  const normalizedQuery = normalizeSearchQuery(query);
  const tokens = getQueryTokens(normalizedQuery);
  if (tokens.length === 0) return jobs;

  const cachedSuggestions = getCachedSuggestions(datasetKey, normalizedQuery);
  if (cachedSuggestions !== undefined) return cachedSuggestions;

  const filteredJobs = getJobSearchIndex(jobs, indexDatasetKey)
    .map(({ job, index, normalizedFields, targetRoleSearchWords }) => {
      const searchFields = [
        ...normalizedFields.title,
        ...normalizedFields.role,
        ...normalizedFields.company,
      ];
      return {
        job,
        index,
        matches: matchesQuery(searchFields, tokens),
        prefixMatch: hasWordPrefixMatch(targetRoleSearchWords, tokens),
      };
    })
    .filter((entry) => entry.matches)
    .sort((first, second) => (
      Number(second.prefixMatch) - Number(first.prefixMatch) || first.index - second.index
    ))
    .map((entry) => entry.job);
  setCachedSuggestions(datasetKey, normalizedQuery, filteredJobs);
  return filteredJobs;
};

export const getTargetJobOptionContent = (job) => ({
  title: job.title || job.role || 'Untitled role',
  company: job.company || 'Company not specified',
});

export const selectTargetJob = (job) => ({ selectedJobId: String(job.id) });

const targetRoleSessionKey = (userId) => (
  userId == null ? null : `${TARGET_ROLE_SESSION_KEY_PREFIX}${String(userId)}`
);

const readSavedTargetRoleState = (userId, storage) => {
  const key = targetRoleSessionKey(userId);
  if (!storage || !key) {
    return { selectedJobId: '', searchText: INITIAL_TARGET_ROLE_SEARCH };
  }

  try {
    const saved = JSON.parse(storage.getItem(key) || 'null');
    return {
      selectedJobId: saved && typeof saved.jobId === 'string' ? saved.jobId : '',
      searchText: saved && typeof saved.searchText === 'string'
        ? saved.searchText
        : INITIAL_TARGET_ROLE_SEARCH,
    };
  } catch (error) {
    console.warn('Could not read the saved target job selection:', error);
    return { selectedJobId: '', searchText: INITIAL_TARGET_ROLE_SEARCH };
  }
};

export const persistTargetRoleState = (
  searchText,
  selectedJobId,
  userId,
  storage = getSessionStorage(),
) => {
  const key = targetRoleSessionKey(userId);
  if (!storage || !key) return;

  try {
    storage.setItem(key, JSON.stringify({
      jobId: selectedJobId == null ? '' : String(selectedJobId),
      searchText,
    }));
  } catch (error) {
    console.warn('Could not persist the target role search state:', error);
  }
};

export const persistTargetRoleSearch = (
  searchText,
  selectedJobId,
  userId,
  storage = getSessionStorage(),
) => {
  const saved = readSavedTargetRoleState(userId, storage);
  persistTargetRoleState(searchText, saved.selectedJobId || selectedJobId, userId, storage);
};

export const getTargetRoleState = (jobs, userId, storage = getSessionStorage()) => {
  const saved = readSavedTargetRoleState(userId, storage);
  const hasSavedJob = jobs.some((job) => String(job.id) === saved.selectedJobId);
  const fallbackJobId = jobs.length && jobs[0].id != null ? String(jobs[0].id) : '';

  return {
    selectedJobId: hasSavedJob ? saved.selectedJobId : fallbackJobId,
    searchText: saved.searchText,
  };
};

export const resolveTargetJobId = (jobs, userId, storage = getSessionStorage()) => (
  getTargetRoleState(jobs, userId, storage).selectedJobId
);

export const getTargetRoleKeyAction = (key, suggestionCount, activeIndex) => {
  if (key === 'Escape') return { type: 'close' };
  if (key === 'Enter') {
    return suggestionCount > 0
      ? { type: 'select', index: Math.min(Math.max(activeIndex, 0), suggestionCount - 1) }
      : { type: 'close' };
  }
  if (key === 'ArrowDown' && suggestionCount > 0) {
    return { type: 'move', index: (activeIndex + 1) % suggestionCount };
  }
  if (key === 'ArrowUp' && suggestionCount > 0) {
    return { type: 'move', index: (activeIndex - 1 + suggestionCount) % suggestionCount };
  }
  return null;
};

export const clearTargetRoleSearch = () => '';