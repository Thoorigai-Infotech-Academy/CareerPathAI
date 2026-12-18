import {
  getCachedSearchIndex,
  getCachedSuggestions,
  getSearchDatasetKey,
  normalizeSearchQuery,
  setCachedSearchIndex,
  setCachedSuggestions,
} from './searchCache.js';

const asStrings = (value) => {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return values
    .map((item) => typeof item === 'string' ? item : item?.name || item?.skill_name || '')
    .filter((item) => item.trim() !== '');
};

const getSearchFields = (job) => {
  const skills = [
    ...asStrings(job.jobSkills),
    ...asStrings(job.skills),
    ...asStrings(job.required_skills),
    ...asStrings(job.matchedSkills),
    ...asStrings(job.missingSkills),
  ];
  const roles = [
    job.roleCategory,
    job.role_category,
    job.category,
    job.role,
    job.job_role,
  ].filter((value) => typeof value === 'string' && value.trim() !== '');

  return {
    title: asStrings(job.title),
    skill: skills,
    role: roles,
    company: asStrings(job.company),
    searchable: [
      ...asStrings(job.title),
      ...asStrings(job.company),
      ...asStrings(job.location),
      ...asStrings(job.workMode),
      ...asStrings(job.jobType),
      ...skills,
      ...roles,
      ...asStrings(job.description),
    ],
  };
};

export const getJobSearchText = (job) => getSearchFields(job).searchable.join(' ').toLowerCase();

export const jobMatchesSearch = (job, query) => {
  return jobMatchesSearchText(getJobSearchText(job), query);
};

export const jobMatchesSearchText = (searchableText, query) => {
  const queryTokens = normalizeSearchQuery(query).split(' ').filter(Boolean);
  if (queryTokens.length === 0) return true;
  return queryTokens.every((token) => searchableText.includes(token));
};

export const getJobSearchIndex = (
  jobs,
  datasetKey = getSearchDatasetKey('job-search', jobs),
) => {
  const cachedIndex = getCachedSearchIndex(datasetKey);
  if (cachedIndex !== undefined) return cachedIndex;

  const searchIndex = jobs.map((job, index) => {
    const fields = getSearchFields(job);
    const normalizedFields = Object.fromEntries(
      Object.entries(fields).map(([key, values]) => [
        key,
        values.map((value) => value.trim().toLowerCase()),
      ]),
    );
    const targetRoleSearchFields = [
      ...normalizedFields.title,
      ...normalizedFields.role,
      ...normalizedFields.company,
    ];
    return {
      job,
      index,
      fields,
      normalizedFields,
      targetRoleSearchWords: targetRoleSearchFields.flatMap(
        (field) => field.match(/[\p{L}\p{N}]+/gu) || [],
      ),
      searchableText: fields.searchable.join(' ').toLowerCase(),
    };
  });
  return setCachedSearchIndex(datasetKey, searchIndex);
};

export const createJobSearchSuggestions = (
  jobs,
  query,
  limit = 8,
  datasetKey = getSearchDatasetKey('job-search', jobs),
  indexDatasetKey = datasetKey,
) => {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery) return [];

  const cachedSuggestions = getCachedSuggestions(datasetKey, normalizedQuery);
  if (cachedSuggestions !== undefined) return cachedSuggestions.slice(0, limit);

  const suggestionsByKey = new Map();
  const kinds = ['title', 'skill', 'role', 'company'];
  const queryTokens = normalizedQuery.split(' ');
  const indexedJobs = getJobSearchIndex(jobs, indexDatasetKey);

  indexedJobs.forEach(({ fields, normalizedFields }) => {
    const seenForJob = new Set();
    kinds.forEach((kind) => {
      fields[kind].forEach((value, index) => {
        const normalizedValue = normalizedFields[kind][index];
        if (!queryTokens.every((token) => normalizedValue.includes(token))) return;
        const key = `${kind}:${normalizedValue}`;
        if (seenForJob.has(key)) return;
        seenForJob.add(key);
        const suggestion = suggestionsByKey.get(key) || { value: value.trim(), kind, count: 0 };
        suggestion.count += 1;
        suggestionsByKey.set(key, suggestion);
      });
    });
  });

  const kindOrder = new Map(kinds.map((kind, index) => [kind, index]));
  const suggestions = [...suggestionsByKey.values()]
    .sort((first, second) => {
      const firstStartsWithQuery = first.value.toLowerCase().startsWith(normalizedQuery);
      const secondStartsWithQuery = second.value.toLowerCase().startsWith(normalizedQuery);
      if (firstStartsWithQuery !== secondStartsWithQuery) return firstStartsWithQuery ? -1 : 1;
      if (kindOrder.get(first.kind) !== kindOrder.get(second.kind)) {
        return kindOrder.get(first.kind) - kindOrder.get(second.kind);
      }
      return first.value.localeCompare(second.value);
    })
    .map((suggestion) => ({
      ...suggestion,
      kind: suggestion.kind[0].toUpperCase() + suggestion.kind.slice(1),
    }));
  setCachedSuggestions(datasetKey, normalizedQuery, suggestions);
  return suggestions.slice(0, limit);
};