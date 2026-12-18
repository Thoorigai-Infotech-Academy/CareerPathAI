import { memo, useState, useEffect, useRef, useCallback, useDeferredValue, useMemo } from 'react';
import {
  Briefcase,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Layers3,
  MapPin,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import BrandIcon from '../components/BrandIcon';
import './Jobs.css';
import {
  getExperienceLevelForYears,
  jobMatchesExperienceRange,
  parseExperienceRange,
  selectExperienceLevel as getNextExperienceLevel,
} from '../utils/jobExperience.js';
import { formatPostedDate } from '../utils/jobPostedDate.js';
import {
  createJobSearchSuggestions,
  getJobSearchIndex,
} from '../utils/jobSearch.js';
import {
  getCachedSuggestions,
  getCachedSearchResults,
  getSearchDatasetKey,
  normalizeSearchQuery,
  setCachedSearchResults,
} from '../utils/searchCache.js';
import {
  EMPTY_JOB_FILTERS,
  persistJobDiscoverState,
  readJobDiscoverState,
  selectTargetRole,
} from '../utils/jobDiscoverState.js';
import {
  careerApi,
  getCurrentUserId,
  getUserCachedData,
  loadCachedApplications,
  loadCachedJobMatches,
  loadCachedJobs,
  loadUserCachedData,
  setUserCachedData,
} from '../services/api';

const ROLE_OPTIONS = [
  { label: 'Cyber Security Engineer', terms: ['cyber', 'security'] },
  { label: 'Backend Developer', terms: ['backend', 'back-end', 'fastapi'] },
  { label: 'AI / ML Engineer', terms: ['ai engineer', 'machine learning', 'ml engineer'] },
  { label: 'Full Stack Engineer', terms: ['full stack', 'full-stack'] },
  { label: 'Cloud Solutions Architect', terms: ['cloud', 'solutions architect'] },
  { label: 'DevOps Engineer', terms: ['devops', 'dev ops'] },
];

const EXPERIENCE_OPTIONS = [
  { id: 'entry', label: 'Entry Level (0 - 2 Years) - Match Resume (Cyber Security, M.Tech 2025)', summary: 'Entry Level (0-2 yrs)' },
  { id: 'mid', label: 'Mid-Level (2 - 5 Years)', summary: 'Mid-Level (2-5 yrs)' },
  { id: 'senior', label: 'Senior Level (5 - 8 Years)', summary: 'Senior Level (5-8 yrs)' },
  { id: 'lead', label: 'Lead / Principal (8+ Years)', summary: 'Lead / Principal (8+ yrs)' },
];

const EXPERIENCE_LEVEL_YEARS = { entry: 2, mid: 5, senior: 8, lead: 12 };

const SCORE_OPTIONS = [
  { value: 0, label: 'Any match score', summary: 'Any', className: 'is-neutral' },
  { value: 50, label: 'Above 50%', summary: 'Moderate Match', className: 'is-moderate' },
  { value: 70, label: 'Above 70%', summary: 'Good Match', className: 'is-good' },
  { value: 80, label: 'Above 80%', summary: 'High Match', className: 'is-high' },
  { value: 90, label: 'Above 90%', summary: 'Excellent Match', className: 'is-excellent' },
];

const roleMatches = (normalizedTitle, role) => (
  role.terms.some((term) => normalizedTitle.includes(term))
);

const inferWorkMode = (job) => {
  const details = `${job.title || ''} ${job.location || ''} ${job.description || ''}`.toLowerCase();
  const isRemote = /\bremote\b|work from home|\bwfh\b/.test(details);
  const isHybrid = /\bhybrid\b/.test(details);
  if (isRemote && isHybrid) return 'Remote / Hybrid';
  if (isRemote) return 'Remote';
  if (isHybrid) return 'Hybrid';
  if (/on[- ]?site|in[- ]person|work from office/.test(details)) return 'On-site';
  return 'Work mode not specified';
};

const highlightSearchMatch = (value, query) => {
  const normalizedQuery = query.trim();
  const start = value.toLowerCase().indexOf(normalizedQuery.toLowerCase());
  if (!normalizedQuery || start < 0) return value;
  const end = start + normalizedQuery.length;
  return (
    <>
      {value.slice(0, start)}
      <mark>{value.slice(start, end)}</mark>
      {value.slice(end)}
    </>
  );
};

const buildEnrichedJobs = (jobList, matches = [], batchMatchError = '') => {
  const matchesByJobId = new Map(matches.map((match) => [match.job_id, match]));

  return jobList.map((job) => {
    const match = matchesByJobId.get(job.id);
    const matched = match?.matching_skills || [];
    const missing = match?.missing_skills || [];
    const totalReq = matched.length + missing.length;
    const matchScore = totalReq > 0 && Number.isFinite(match?.match_percentage)
      ? Math.round(match.match_percentage)
      : null;
    const atsScore = Number.isFinite(match?.ats_score) ? Math.round(match.ats_score) : null;

    return {
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location || 'Not specified',
      experienceRequirement: job.experience_requirement || 'Not specified',
      workMode: inferWorkMode(job),
      jobType: job.job_type || 'Not specified',
      roleCategory: job.role_category || job.roleCategory || job.category || job.role || '',
      jobSkills: [job.required_skills, job.skills]
        .flatMap((skills) => Array.isArray(skills) ? skills : [])
        .map((skill) => typeof skill === 'string' ? skill : skill?.name)
        .filter(Boolean),
      description: job.description || '',
      source: job.source || 'CareerPath',
      date: job.posted_at || null,
      applyUrl: job.source_url || '',
      matchScore,
      atsScore,
      scoreBasis: match?.score_basis || '',
      skillScore: Object.prototype.hasOwnProperty.call(match || {}, 'required_skills_match_score')
        ? (Number.isFinite(match?.required_skills_match_score)
          ? match.required_skills_match_score : null)
        : matchScore,
      roleScore: Number.isFinite(match?.semantic_role_fit_score)
        ? match.semantic_role_fit_score : null,
      experienceScore: Number.isFinite(match?.experience_project_relevance_score)
        ? match.experience_project_relevance_score : null,
      matchedSkills: matched,
      missingSkills: missing,
      matchError: matchScore === null
        ? batchMatchError || 'Match score unavailable.'
        : '',
      reasons: [
        ...(totalReq > 0 ? [`Matches ${matched.length} of ${totalReq} required skills`] : []),
        ...(job.description ? [job.description.slice(0, 90) + (job.description.length > 90 ? '...' : '')] : []),
      ],
    };
  });
};

const getHydratedCachedJobs = (userId) => {
  if (!userId) return undefined;
  const cachedPage = getUserCachedData(userId, 'jobsPage');
  if (Array.isArray(cachedPage)) return cachedPage;

  const cachedJobs = getUserCachedData(userId, 'jobs');
  const cachedMatches = getUserCachedData(userId, 'jobMatches');
  if (Array.isArray(cachedJobs) && Array.isArray(cachedMatches)) {
    const enriched = buildEnrichedJobs(cachedJobs, cachedMatches);
    setUserCachedData(userId, 'jobsPage', enriched);
    return enriched;
  }
  return undefined;
};

const JobsSearch = memo(function JobsSearch({
  initialSearch,
  resetKey,
  jobs,
  searchDatasetKey,
  suggestionsDatasetKey,
  onSearchIdle,
  onApplySearch,
  onApplyFilters,
  onClearFilters,
  previewCount,
}) {
  const [searchText, setSearchText] = useState(initialSearch);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0);
  const searchContainerRef = useRef(null);
  const searchTimerRef = useRef(null);
  const previousResetKey = useRef(resetKey);
  const deferredSearchText = useDeferredValue(searchText);
  const cachedSuggestions = searchText.trim()
    ? getCachedSuggestions(suggestionsDatasetKey, searchText)
    : undefined;
  const deferredSuggestions = useMemo(
    () => createJobSearchSuggestions(
      jobs,
      deferredSearchText,
      8,
      suggestionsDatasetKey,
      searchDatasetKey,
    ),
    [deferredSearchText, jobs, searchDatasetKey, suggestionsDatasetKey],
  );
  const suggestions = cachedSuggestions ?? deferredSuggestions;
  const suggestionsReady = cachedSuggestions !== undefined || deferredSearchText === searchText;
  const showSuggestions = suggestionsOpen && searchText.trim() !== '';

  useEffect(() => {
    if (previousResetKey.current === resetKey) return;
    previousResetKey.current = resetKey;
    setSearchText('');
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(0);
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
  }, [resetKey]);

  useEffect(() => {
    const dismissSuggestionsOutsideSearch = (event) => {
      if (!searchContainerRef.current?.contains(event.target)) setSuggestionsOpen(false);
    };
    document.addEventListener('pointerdown', dismissSuggestionsOutsideSearch);
    return () => document.removeEventListener('pointerdown', dismissSuggestionsOutsideSearch);
  }, []);

  useEffect(() => () => {
    if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
  }, []);

  const applySearchImmediately = useCallback((search) => {
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    setSearchText(search);
    onApplySearch(search);
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(0);
  }, [onApplySearch]);

  const applyFilters = useCallback(() => {
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    onApplyFilters(searchText);
    setSuggestionsOpen(false);
  }, [onApplyFilters, searchText]);

  const selectSuggestion = useCallback((suggestion) => {
    applySearchImmediately(suggestion.value);
  }, [applySearchImmediately]);

  const handleSearchKeyDown = useCallback((event) => {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const currentSuggestions = suggestionsReady
        ? suggestions
        : createJobSearchSuggestions(
          jobs,
          searchText,
          8,
          suggestionsDatasetKey,
          searchDatasetKey,
        );
      if (showSuggestions && currentSuggestions.length > 0) {
        const suggestionIndex = Math.min(
          Math.max(activeSuggestionIndex, 0),
          currentSuggestions.length - 1,
        );
        selectSuggestion(currentSuggestions[suggestionIndex]);
      } else {
        applySearchImmediately(searchText);
      }
      return;
    }
    if (!showSuggestions || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const currentSuggestions = suggestionsReady
      ? suggestions
      : createJobSearchSuggestions(
        jobs,
        searchText,
        8,
        suggestionsDatasetKey,
        searchDatasetKey,
      );
    if (currentSuggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSuggestionIndex((current) => (current + 1) % currentSuggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSuggestionIndex((current) => (current - 1 + currentSuggestions.length) % currentSuggestions.length);
    }
  }, [
    activeSuggestionIndex,
    applySearchImmediately,
    jobs,
    searchDatasetKey,
    searchText,
    selectSuggestion,
    showSuggestions,
    suggestions,
    suggestionsDatasetKey,
    suggestionsReady,
  ]);

  return (
    <>
      <div className="jobs-search-container" ref={searchContainerRef}>
        <label className="jobs-search">
          <Search size={16} color="#3b82f6" aria-hidden="true" />
          <input
            type="search"
            placeholder="Search jobs, skills, or titles (e.g., Python, FastAPI, Cyber Security)..."
            value={searchText}
            onChange={(event) => {
              const nextSearch = event.target.value;
              setSearchText(nextSearch);
              setSuggestionsOpen(Boolean(nextSearch.trim()));
              setActiveSuggestionIndex(0);
              if (searchTimerRef.current !== null) window.clearTimeout(searchTimerRef.current);
              searchTimerRef.current = window.setTimeout(() => {
                searchTimerRef.current = null;
                onSearchIdle(nextSearch);
              }, 180);
            }}
            onFocus={() => setSuggestionsOpen(Boolean(searchText.trim()))}
            onKeyDown={handleSearchKeyDown}
            aria-label="Search jobs, skills, or titles"
            aria-autocomplete="list"
            aria-controls="jobs-search-suggestions"
            aria-expanded={showSuggestions}
            aria-activedescendant={showSuggestions && suggestionsReady && suggestions[activeSuggestionIndex]
              ? `job-search-suggestion-${activeSuggestionIndex}` : undefined}
          />
        </label>
        {showSuggestions && (
          <div id="jobs-search-suggestions" className="jobs-search-suggestions" role="listbox" aria-label="Job search suggestions" aria-busy={!suggestionsReady}>
            {!suggestionsReady ? (
              <div className="jobs-search-no-suggestions" role="status">Updating suggestions...</div>
            ) : suggestions.length > 0 ? suggestions.map((suggestion, index) => (
              <button
                type="button"
                id={`job-search-suggestion-${index}`}
                key={`${suggestion.kind}:${suggestion.value}`}
                className={`jobs-search-suggestion${index === activeSuggestionIndex ? ' is-active' : ''}`}
                role="option"
                aria-selected={index === activeSuggestionIndex}
                onMouseEnter={() => setActiveSuggestionIndex(index)}
                onClick={() => selectSuggestion(suggestion)}
              >
                <span className="jobs-suggestion-copy">
                  <span className="jobs-suggestion-value">{highlightSearchMatch(suggestion.value, searchText)}</span>
                  <span className="jobs-suggestion-kind">{suggestion.kind}</span>
                </span>
                <span className="jobs-suggestion-count">{suggestion.count} {suggestion.count === 1 ? 'job' : 'jobs'}</span>
              </button>
            )) : (
              <div className="jobs-search-no-suggestions">No matching suggestions</div>
            )}
          </div>
        )}
      </div>
      <div className="jobs-filter-actions">
        <button type="button" className="jobs-clear-button" onClick={onClearFilters}>Clear All</button>
        <button type="button" className="jobs-apply-button" onClick={applyFilters}>
          Apply Filters <span>({previewCount} Jobs Found)</span>
        </button>
      </div>
    </>
  );
});

const JobResultCard = memo(function JobResultCard({
  job,
  isSaved,
  expanded,
  onToggleDetails,
  onSave,
}) {
  const toggleJobDetails = useCallback(() => onToggleDetails(job.id), [job.id, onToggleDetails]);
  const saveJob = useCallback(() => onSave(job), [job, onSave]);
  const atsScore = Number.isFinite(job.atsScore) ? job.atsScore : null;
  const displayScore = atsScore ?? job.matchScore;

  return (
    <article className="jobs-result-card">
      <div className="jobs-card-heading">
        <div className="jobs-card-title-block">
          <h3>
            <button
              type="button"
              className="jobs-card-title-button"
              aria-expanded={expanded}
              onClick={toggleJobDetails}
            >
              {job.title}
            </button>
          </h3>
          <p className="jobs-card-company">{job.company}</p>
        </div>
        <span className={`jobs-score-badge${displayScore === null ? ' is-unavailable' : ''}`}>
          {displayScore === null ? 'Match unavailable' : `${displayScore}% AI Match Score`}
        </span>
      </div>

      <div className="jobs-card-meta">
        <span><MapPin size={14} color="#3b82f6" />{job.workMode} · {job.location}</span>
        <span><Briefcase size={14} color="#6366f1" />{job.experienceRequirement}</span>
        <span>{job.jobType}</span>
        <span>{formatPostedDate(job.date)}</span>
      </div>
      <p className="jobs-matched-skills">
        <strong>Matches:</strong> {job.matchScore === null ? 'Skills unavailable' : job.matchedSkills.length ? job.matchedSkills.join(', ') : 'No matching skills listed'}
      </p>

      {expanded && (
        <div className="jobs-card-details" id={`jobs-card-details-${job.id}`}>
          {atsScore !== null && <p>Skill match {Number.isFinite(job.skillScore) ? job.skillScore : '—'}% · Role keywords {Number.isFinite(job.roleScore) ? job.roleScore : '—'}% · Experience/projects {Number.isFinite(job.experienceScore) ? job.experienceScore : '—'}%</p>}
          {job.scoreBasis && <p>{job.scoreBasis}</p>}
          <p><strong>Missing skills:</strong> {job.matchScore === null ? 'Unavailable' : job.missingSkills.length ? job.missingSkills.join(', ') : 'None listed'}</p>
          {job.matchError && <p className="jobs-match-error">{job.matchError}</p>}
          <p className="jobs-card-full-description">
            <strong>Full job description:</strong>
            <br />
            {job.description || 'No full job description is available.'}
          </p>
          {job.reasons.length > 0 && <p><strong>Why it matches:</strong> {job.reasons.join(' · ')}</p>}
          <p className="jobs-card-source">{job.source}</p>
        </div>
      )}

      <div className="jobs-card-actions">
        <button
          type="button"
          className="jobs-details-button ai-btn-secondary"
          aria-expanded={expanded}
          onClick={toggleJobDetails}
        >{expanded ? 'Hide Details' : 'View Details'}</button>
        {job.applyUrl && (
          <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="jobs-quick-apply ai-btn-primary">
            Quick Apply <ExternalLink size={13} color="#3b82f6" />
          </a>
        )}
        <button
          type="button"
          onClick={saveJob}
          className={`jobs-save-button ai-btn-secondary${isSaved ? ' is-saved' : ''}`}
        >
          {isSaved ? <><CheckCircle2 size={14} color="#10b981" /> Saved</> : <><BookmarkPlus size={14} color="#f59e0b" /> Save Job</>}
        </button>
      </div>
    </article>
  );
});

const JobResultsGrid = memo(function JobResultsGrid({
  filteredJobs,
  allJobsCount,
  loading,
  savedIdSet,
  openDetails,
  onToggleDetails,
  onSave,
}) {
  return (
    <div className="jobs-results-grid">
      {filteredJobs.map((job) => (
        <JobResultCard
          key={job.id}
          job={job}
          isSaved={savedIdSet.has(job.id)}
          expanded={Boolean(openDetails[job.id])}
          onToggleDetails={onToggleDetails}
          onSave={onSave}
        />
      ))}
      {!loading && filteredJobs.length === 0 && (
        <div className="jobs-empty-state">
          {allJobsCount === 0 ? 'No job listings are available yet.' : 'No jobs match the selected filters.'}
        </div>
      )}
    </div>
  );
});

export default function Jobs() {
  const [initialDiscoverState] = useState(() => readJobDiscoverState());
  const [initialUserId] = useState(() => getCurrentUserId());
  const [initialJobs] = useState(() => getHydratedCachedJobs(initialUserId));
  const [initialSavedIds] = useState(() => {
    const cachedApps = initialUserId ? getUserCachedData(initialUserId, 'applications') : undefined;
    return Array.isArray(cachedApps) ? cachedApps.map((application) => application.job_id) : [];
  });
  const [jobs, setJobs] = useState(() => initialJobs || []);
  const [loading, setLoading] = useState(() => Boolean(initialUserId) && !Array.isArray(initialJobs));
  const [error, setError] = useState('');
  const [savedIds, setSavedIds] = useState(() => initialSavedIds);
  const [filters, setFilters] = useState(initialDiscoverState.filters);
  const [appliedFilters, setAppliedFilters] = useState(initialDiscoverState.appliedFilters);
  const [searchResetKey, setSearchResetKey] = useState(0);
  const [openDropdown, setOpenDropdown] = useState('');
  const [showHighestFirst, setShowHighestFirst] = useState(initialDiscoverState.showHighestFirst);
  const [openDetails, setOpenDetails] = useState({});
  const deferredFilters = useDeferredValue(filters);
  const deferredAppliedFilters = useDeferredValue(appliedFilters);
  const deferredShowHighestFirst = useDeferredValue(showHighestFirst);
  const searchDatasetKey = useMemo(
    () => getSearchDatasetKey(`jobs:${initialUserId}`, jobs),
    [initialUserId, jobs],
  );
  const suggestionsDatasetKey = `${searchDatasetKey}:jobs-suggestions`;
  const jobSearchIndex = useMemo(
    () => getJobSearchIndex(jobs, searchDatasetKey),
    [jobs, searchDatasetKey],
  );
  const jobFilterIndex = useMemo(
    () => jobSearchIndex.map(({ job, searchableText }) => ({
      job,
      searchableText,
      normalizedTitle: String(job.title || '').toLowerCase(),
      experienceRange: parseExperienceRange(job.experienceRequirement),
      matchScore: Number.isFinite(job.atsScore) ? job.atsScore : job.matchScore,
    })),
    [jobSearchIndex],
  );
  const roleCounts = useMemo(() => {
    const counts = new Map(ROLE_OPTIONS.map((role) => [role.label, 0]));
    jobFilterIndex.forEach(({ normalizedTitle }) => {
      ROLE_OPTIONS.forEach((role) => {
        if (roleMatches(normalizedTitle, role)) {
          counts.set(role.label, counts.get(role.label) + 1);
        }
      });
    });
    return counts;
  }, [jobFilterIndex]);
  const matchScoresByJob = useMemo(
    () => new Map(jobFilterIndex.map(({ job, matchScore }) => [job, matchScore])),
    [jobFilterIndex],
  );
  const [candidateName] = useState(() => {
    try {
      const user = JSON.parse(localStorage.getItem('careerpath_user') || '{}');
      return user.name || user.full_name || 'Candidate';
    } catch {
      return 'Candidate';
    }
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      persistJobDiscoverState({ filters, appliedFilters, showHighestFirst });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filters, appliedFilters, showHighestFirst]);

  useEffect(() => {
    let active = true;
    const fetchJobsAndMatches = async () => {
      setError('');
      const userId = getCurrentUserId();
      if (!userId) {
        setError('Sign in to calculate job match scores.');
        setLoading(false);
        return;
      }

      const cachedJobs = getHydratedCachedJobs(userId);
      if (cachedJobs) {
        setJobs(cachedJobs);
        setLoading(false);
        loadCachedApplications(userId)
          .then((applications) => {
            if (active) setSavedIds(applications.map((application) => application.job_id));
          })
          .catch((requestError) => {
            console.error('Could not load saved job IDs:', requestError);
          });
        return;
      }

      setLoading(true);
      try {
        const [enrichedJobs, applications] = await Promise.all([
          loadUserCachedData(userId, 'jobsPage', async () => {
            const jobList = await loadCachedJobs(userId);
            if (!jobList.length) return [];

            let matches = [];
            let batchMatchError = '';
            try {
              matches = await loadCachedJobMatches(userId);
            } catch (err) {
              batchMatchError = err.response?.data?.detail || 'Match scores are unavailable.';
            }

            return buildEnrichedJobs(jobList, matches, batchMatchError);
          }),
          loadCachedApplications(userId),
        ]);

        if (active) {
          setJobs(enrichedJobs);
          setSavedIds(applications.map((application) => application.job_id));
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.detail || 'Failed to load jobs from backend.');
          setJobs([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchJobsAndMatches();
    return () => {
      active = false;
    };
  }, []);

  const getFilteredJobs = useCallback((activeFilters) => {
    const cacheQuery = JSON.stringify(activeFilters);
    const cachedResults = getCachedSearchResults(searchDatasetKey, cacheQuery);
    if (cachedResults !== undefined) return cachedResults.slice();

    const queryTokens = normalizeSearchQuery(activeFilters.search).split(' ').filter(Boolean);
    const selectedRole = ROLE_OPTIONS.find((option) => option.label === activeFilters.roles);
    const selectedExperienceLevels = activeFilters.experience ? [activeFilters.experience] : [];
    const selectedYears = activeFilters.yearsActive ? activeFilters.years : null;

    const results = jobFilterIndex
      .filter(({ searchableText, normalizedTitle, experienceRange, matchScore }) => {
        const matchesSearch = queryTokens.every((token) => searchableText.includes(token));
        const matchesRoles = !selectedRole || roleMatches(normalizedTitle, selectedRole);
        const matchesExperience = jobMatchesExperienceRange(
          experienceRange,
          selectedExperienceLevels,
          selectedYears,
        );
        const matchesScore = activeFilters.score === 0
          || (matchScore !== null && matchScore >= activeFilters.score);
        return matchesSearch && matchesRoles && matchesExperience && matchesScore;
      })
      .map(({ job }) => job);
    setCachedSearchResults(searchDatasetKey, cacheQuery, results);
    return results;
  }, [jobFilterIndex, searchDatasetKey]);

  const previewJobs = useMemo(
    () => getFilteredJobs(deferredFilters),
    [deferredFilters, getFilteredJobs],
  );
  const filteredJobs = useMemo(() => {
    const results = getFilteredJobs(deferredAppliedFilters);
    if (!deferredShowHighestFirst) return results;
    return results.sort((first, second) => {
      const firstScore = matchScoresByJob.get(first);
      const secondScore = matchScoresByJob.get(second);
      return (secondScore ?? -1) - (firstScore ?? -1);
    });
  }, [deferredAppliedFilters, deferredShowHighestFirst, getFilteredJobs, matchScoresByJob]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setAppliedFilters((current) => ({ ...current, [key]: value }));
  };
  const selectExperienceLevel = (level) => {
    const nextLevel = getNextExperienceLevel(filters.experience, level);
    const experienceFilters = {
      experience: nextLevel,
      years: nextLevel ? EXPERIENCE_LEVEL_YEARS[nextLevel] : 4,
      yearsActive: Boolean(nextLevel),
    };
    setFilters((current) => ({ ...current, ...experienceFilters }));
    setAppliedFilters((current) => ({ ...current, ...experienceFilters }));
  };
  const updateExperienceYears = (years) => {
    const experience = getExperienceLevelForYears(years);
    const experienceFilters = { experience, years, yearsActive: true };
    setFilters((current) => ({ ...current, ...experienceFilters }));
    setAppliedFilters((current) => ({ ...current, ...experienceFilters }));
  };
  const handleSearchIdle = useCallback((search) => {
    setFilters((current) => ({ ...current, search }));
    setAppliedFilters((current) => ({ ...current, search }));
  }, []);
  const applySearchImmediately = useCallback((search) => {
    setFilters((current) => ({ ...current, search }));
    setAppliedFilters((current) => ({ ...current, search }));
  }, []);
  const applyAllFilters = useCallback((search) => {
    setFilters((current) => ({ ...current, search }));
    setAppliedFilters({ ...filters, search });
    setOpenDropdown('');
  }, [filters]);
  const toggleRoleSelection = (role) => {
    const roles = selectTargetRole(filters.roles, role);
    setFilters((current) => ({ ...current, roles }));
    setAppliedFilters((current) => ({ ...current, roles }));
    setOpenDropdown('');
  };
  const clearFilters = useCallback(() => {
    const resetFilters = { ...EMPTY_JOB_FILTERS };
    setFilters(resetFilters);
    setAppliedFilters(resetFilters);
    setShowHighestFirst(true);
    setSearchResetKey((current) => current + 1);
    setOpenDropdown('');
  }, []);

  const toggleJobDetails = useCallback((jobId) => {
    setOpenDetails((current) => ({ ...current, [jobId]: !current[jobId] }));
  }, []);

  const handleSaveJob = useCallback(async (job) => {
    try {
      await careerApi.saveApplication(getCurrentUserId(), job.id, '');
      setSavedIds((current) => current.includes(job.id) ? current : [...current, job.id]);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save job application.');
    }
  }, []);

  const savedIdSet = useMemo(() => new Set(savedIds), [savedIds]);

  return (
    <div className="jobs-page">
      <header className="jobs-page-heading">
        <div>
          <p className="jobs-eyebrow">CAREERPATH / DISCOVER</p>
          <h1><BrandIcon Icon={Briefcase} colors={['#38bdf8', '#6366f1']} size={26} /> Find your next role</h1>
          <p>{loading ? 'Fetching jobs and calculating your match scores...' : 'A focused view of roles ranked against your resume.'}</p>
        </div>
      </header>

      {error && <div className="jobs-error">{error}</div>}

      <section className="jobs-filter-panel" aria-label="Job filters">
        <div className="jobs-search-row">
          <JobsSearch
            initialSearch={initialDiscoverState.filters.search}
            resetKey={searchResetKey}
            jobs={jobs}
            searchDatasetKey={searchDatasetKey}
            suggestionsDatasetKey={suggestionsDatasetKey}
            onSearchIdle={handleSearchIdle}
            onApplySearch={applySearchImmediately}
            onApplyFilters={applyAllFilters}
            onClearFilters={clearFilters}
            previewCount={previewJobs.length}
          />
        </div>

        <div className="jobs-filter-grid">
          <div className="jobs-filter-field jobs-role-field">
            <div className={`jobs-filter-control${openDropdown === 'roles' ? ' is-open' : ''}`}>
              <span className="jobs-filter-icon is-target"><Target size={15} color="#3b82f6" /></span>
              <div className="jobs-filter-value">
                <div className="jobs-filter-label">
                  <span>Target Roles</span>
                </div>
                <div className="jobs-selected-pills">
                  {filters.roles ? (
                    <span className="jobs-filter-pill">
                      {filters.roles}
                      <button
                        type="button"
                        aria-label={`Remove ${filters.roles} filter`}
                        onClick={() => toggleRoleSelection(filters.roles)}
                      ><X size={11} color="#f43f5e" /></button>
                    </span>
                  ) : <span className="jobs-control-placeholder">All Roles</span>}
                </div>
              </div>
              <button
                type="button"
                className="jobs-dropdown-toggle"
                aria-label="Toggle target roles"
                aria-expanded={openDropdown === 'roles'}
                onClick={() => setOpenDropdown(openDropdown === 'roles' ? '' : 'roles')}
              ><ChevronDown size={15} color="#93c5fd" /></button>
              {openDropdown === 'roles' && (
                <div className="jobs-dropdown-menu" role="group" aria-label="Target roles">
                  {ROLE_OPTIONS.map((role) => {
                    const checked = filters.roles === role.label;
                    const count = roleCounts.get(role.label) || 0;
                    return (
                      <label className="jobs-option-row" key={role.label}>
                        <input type="checkbox" checked={checked} onChange={() => toggleRoleSelection(role.label)} />
                        <span className="jobs-checkbox-mark">{checked && <Check size={11} color="#10b981" />}</span>
                        <span className={`jobs-role-dot jobs-role-dot-${ROLE_OPTIONS.indexOf(role)}`} aria-hidden="true" />
                        <span className="jobs-option-label">{role.label}</span>
                        <span className="jobs-option-count">{count} jobs</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="jobs-filter-field jobs-experience-field">
            <div className={`jobs-filter-control${openDropdown === 'experience' ? ' is-open' : ''}`}>
              <span className="jobs-filter-icon is-experience"><Layers3 size={15} color="#6366f1" /></span>
              <button
                type="button"
                className="jobs-summary-trigger"
                aria-expanded={openDropdown === 'experience'}
                onClick={() => setOpenDropdown(openDropdown === 'experience' ? '' : 'experience')}
              >
                <span className="jobs-experience-trigger-copy">
                  <span className="jobs-filter-label">Experience Level</span>
                  <span className="jobs-experience-summary">
                    {filters.experience
                      ? <span className="jobs-filter-pill">{EXPERIENCE_OPTIONS.find((option) => option.id === filters.experience)?.summary}</span>
                      : <span className="jobs-control-placeholder">Any experience level</span>}
                  </span>
                </span>
                <ChevronDown size={15} color="#818cf8" />
              </button>
              {filters.experience && (
                <button
                  type="button"
                  className="jobs-inline-clear"
                  aria-label="Clear experience level"
                  onClick={() => selectExperienceLevel(filters.experience)}
                ><X size={13} color="#f43f5e" /></button>
              )}
              {openDropdown === 'experience' && (
                <div className="jobs-dropdown-menu jobs-experience-menu" role="radiogroup" aria-label="Experience level">
                  <button
                    type="button"
                    className={`jobs-experience-option${filters.experience === '' ? ' is-selected' : ''}`}
                    role="radio"
                    aria-checked={filters.experience === ''}
                    onClick={() => selectExperienceLevel('')}
                  >
                    <span className="jobs-radio-mark" />
                    <span className="jobs-option-label">Any Experience Level</span>
                  </button>
                  {EXPERIENCE_OPTIONS.map((option) => {
                    const checked = filters.experience === option.id;
                    return (
                      <button
                        type="button"
                        className={`jobs-experience-option${checked ? ' is-selected' : ''}`}
                        key={option.id}
                        role="radio"
                        aria-checked={checked}
                        onClick={() => selectExperienceLevel(option.id)}
                      >
                        <span className="jobs-radio-mark" />
                        <span className="jobs-option-label">{option.label}</span>
                      </button>
                    );
                  })}
                  <div className="jobs-years-control">
                    <div className="jobs-years-label"><span>0 years</span><span>Up to {filters.years} years</span></div>
                    <input
                      type="range"
                      min="0"
                      max="12"
                      value={filters.years}
                      aria-label="Experience years selected"
                      onChange={(event) => updateExperienceYears(Number(event.target.value))}
                    />
                    <div className="jobs-years-ticks" aria-hidden="true"><span>Entry</span><span>Mid</span><span>Senior</span><span>Lead</span></div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="jobs-filter-field jobs-score-field">
            <div className={`jobs-filter-control${openDropdown === 'score' ? ' is-open' : ''}`}>
              <span className="jobs-filter-icon is-score"><Sparkles size={15} color="#d946ef" /></span>
              <button
                type="button"
                className="jobs-score-trigger"
                aria-expanded={openDropdown === 'score'}
                onClick={() => setOpenDropdown(openDropdown === 'score' ? '' : 'score')}
              >
                <span className="jobs-experience-trigger-copy">
                  <span className="jobs-filter-label">Match Score</span>
                  <span className={`jobs-match-pill ${SCORE_OPTIONS.find((option) => option.value === filters.score)?.className || (filters.score > 0 ? 'is-high' : 'is-neutral')}`}>
                    {SCORE_OPTIONS.find((option) => option.value === filters.score)?.summary || (filters.score > 0 ? `>${filters.score}%` : 'Any')}
                  </span>
                </span>
                <ChevronDown size={15} color="#d946ef" />
              </button>
              {filters.score > 0 && (
                <button
                  type="button"
                  className="jobs-inline-clear"
                  aria-label="Clear match score filter"
                  onClick={() => updateFilter('score', 0)}
                ><X size={13} color="#f43f5e" /></button>
              )}
              {openDropdown === 'score' && (
                <div className="jobs-dropdown-menu jobs-score-menu" role="group" aria-label="Minimum match score">
                  {SCORE_OPTIONS.map((option) => (
                    <button
                      type="button"
                      key={option.value}
                      className={`jobs-score-option${filters.score === option.value ? ' is-selected' : ''}`}
                      onClick={() => {
                        updateFilter('score', option.value);
                        setOpenDropdown('');
                      }}
                    >
                      <span className={`jobs-match-pill ${option.className}`}>{option.summary}</span>
                      <span className="jobs-option-label">{option.label}</span>
                      {filters.score === option.value && <Check size={14} color="#10b981" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>
      </section>

      <section className="jobs-results-section" aria-labelledby="jobs-results-title">
        <div className="jobs-results-heading">
          <div>
            <h2 id="jobs-results-title">Job Matches for {candidateName}</h2>
            <p>{filteredJobs.length} Matching Jobs based on Resume &amp; Selected Filters</p>
          </div>
          <label className="jobs-sort-toggle">
            <span>Show highest AI match score first</span>
            <input type="checkbox" checked={showHighestFirst} onChange={(event) => setShowHighestFirst(event.target.checked)} />
            <span className="jobs-switch" aria-hidden="true" />
          </label>
        </div>

        <JobResultsGrid
          filteredJobs={filteredJobs}
          allJobsCount={jobs.length}
          loading={loading}
          savedIdSet={savedIdSet}
          openDetails={openDetails}
          onToggleDetails={toggleJobDetails}
          onSave={handleSaveJob}
        />
      </section>
    </div>
  );
}