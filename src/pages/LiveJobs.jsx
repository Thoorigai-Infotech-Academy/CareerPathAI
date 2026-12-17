import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Briefcase, ExternalLink, MapPin, Radio, Search } from 'lucide-react';
import { api, careerApi, getCurrentUserId } from '../services/api';
import { jobMatchesExperienceFilters } from '../utils/jobExperience.js';
import { formatLivePostedAge } from '../utils/jobPostedDate.js';
import {
  getCachedSearchIndex,
  getCachedSearchResults,
  getSearchDatasetKey,
  normalizeSearchQuery,
  setCachedSearchIndex,
  setCachedSearchResults,
} from '../utils/searchCache.js';
import {
  getUserCachedData,
  invalidateUserDataCache,
  setUserCachedData,
} from '../utils/userDataCache.js';
import './LiveJobs.css';

const PAGE_SIZE = 50;
const LIVE_JOBS_CACHE_KEY = 'standaloneLiveJobs';
const SOURCE_LABELS = {
  remotive: 'Remotive',
  arbeitnow: 'Arbeitnow',
  rapidapi: 'RapidAPI',
};
const EXPERIENCE_OPTIONS = [
  { value: 'entry', label: 'Entry level (0-2 years)' },
  { value: 'mid', label: 'Mid-level (2-5 years)' },
  { value: 'senior', label: 'Senior (5-8 years)' },
  { value: 'lead', label: 'Lead (8+ years)' },
];
const SCORE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: '70-plus', label: '70%+' },
  { value: '50-69', label: '50–69%' },
  { value: '30-49', label: '30–49%' },
  { value: 'under-30', label: '<30%' },
];
const LOCATION_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'india', label: 'India' },
  { value: 'remote', label: 'Remote' },
];
const INDIA_LOCATION_PATTERN = /\b(?:delhi\s+ncr|new\s+delhi|tamil\s+nadu|thiruvananthapuram|tiruchirappalli|coimbatore|bengaluru|bangalore|chennai|mumbai|hyderabad|ahmedabad|gurgaon|gurugram|kolkata|jaipur|kochi|trichy|madurai|karnataka|maharashtra|telangana|noida|pune|delhi|india|ist)\b/i;
const NON_INDIA_LOCATION_PATTERN = /\b(?:worldwide|global|anywhere|apac|u\.s\.a?\.?|usa|united\s+states(?:\s+of\s+america)?|us|uk|united\s+kingdom|germany|france|europe|eu|european\s+union|canada|australia|singapore|japan|china|brazil|mexico|south\s+africa|united\s+arab\s+emirates|uae)\b/i;
const getFilterPillStyle = (selected) => ({
  padding: '6px 11px',
  border: `1px solid ${selected ? 'rgba(34, 211, 238, 0.6)' : 'rgba(139, 158, 183, 0.25)'}`,
  borderRadius: '999px',
  background: selected ? 'rgba(34, 211, 238, 0.16)' : 'rgba(8, 15, 27, 0.72)',
  color: selected ? '#a5f3fc' : '#c4cfdd',
  font: 'inherit',
  fontSize: '12px',
  cursor: 'pointer',
});

const readCachedLiveJobs = () => {
  const userId = getCurrentUserId();
  const cached = userId ? getUserCachedData(userId, LIVE_JOBS_CACHE_KEY) : undefined;
  return cached
    && Array.isArray(cached.jobs)
    && Number.isFinite(cached.fetchedAt)
    ? cached
    : null;
};

export default function LiveJobs() {
  const userId = getCurrentUserId();
  const [initialCache] = useState(readCachedLiveJobs);
  const [jobs, setJobs] = useState(() => initialCache?.jobs || []);
  const [searchText, setSearchText] = useState('');
  const [role, setRole] = useState('');
  const [experience, setExperience] = useState('');
  const [locationFilter, setLocationFilter] = useState('all');
  const [scoreTier, setScoreTier] = useState('all');
  const [page, setPage] = useState(() => initialCache?.page || 1);
  const [hasMore, setHasMore] = useState(() => Boolean(initialCache?.hasMore));
  const [loading, setLoading] = useState(() => !initialCache);
  const [error, setError] = useState('');
  const [source, setSource] = useState(() => initialCache?.source || '');
  const [fetchedAt, setFetchedAt] = useState(() => (
    Number.isFinite(initialCache?.fetchedAt) ? initialCache.fetchedAt : null
  ));
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [expandedJobId, setExpandedJobId] = useState('');
  const [actionStatuses, setActionStatuses] = useState({});
  const [actionBusy, setActionBusy] = useState({});
  const [actionErrors, setActionErrors] = useState({});
  const sentinelRef = useRef(null);
  const loadingRef = useRef(false);
  const requestIdRef = useRef(0);
  const initialJobs = initialCache?.jobs || [];
  const jobsRef = useRef(initialJobs);
  const fetchedAtRef = useRef(Number.isFinite(initialCache?.fetchedAt) ? initialCache.fetchedAt : null);
  const loadedIdsRef = useRef(new Set(initialJobs.map((job) => String(job.id))));
  const deferredSearchText = useDeferredValue(searchText);
  const deferredRole = useDeferredValue(role);
  const searchDatasetKey = useMemo(
    () => getSearchDatasetKey(`live-jobs:${userId}`, jobs),
    [jobs, userId],
  );

  const fetchPage = useCallback(async (requestedPage, append, forceRefresh = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError('');
    const requestId = requestIdRef.current;

    try {
      const { data } = forceRefresh
        ? await api.get('/api/jobs/live/standalone', {
          params: { page: requestedPage, limit: PAGE_SIZE, force_refresh: true },
        })
        : await careerApi.getStandaloneLiveJobs({ page: requestedPage, limit: PAGE_SIZE });
      if (requestId !== requestIdRef.current) return;

      const incomingJobs = Array.isArray(data?.jobs) ? data.jobs : [];
      if (!append) loadedIdsRef.current = new Set();
      const newJobs = incomingJobs.filter((job) => {
        const id = String(job.id);
        if (loadedIdsRef.current.has(id)) return false;
        loadedIdsRef.current.add(id);
        return true;
      });
      const nextJobs = append ? [...jobsRef.current, ...newJobs] : newJobs;
      jobsRef.current = nextJobs;
      setJobs(nextJobs);
      setPage(requestedPage);
      const nextHasMore = Boolean(data?.has_more) && newJobs.length > 0;
      setHasMore(nextHasMore);
      setSource(data?.source || '');
      const nextFetchedAt = append && fetchedAtRef.current ? fetchedAtRef.current : Date.now();
      fetchedAtRef.current = nextFetchedAt;
      setFetchedAt(nextFetchedAt);
      setCurrentTime(Date.now());
      const userId = getCurrentUserId();
      if (userId) {
        setUserCachedData(userId, LIVE_JOBS_CACHE_KEY, {
          jobs: nextJobs,
          fetchedAt: nextFetchedAt,
          source: data?.source || '',
          page: requestedPage,
          hasMore: nextHasMore,
        });
      }
    } catch (requestError) {
      if (requestId === requestIdRef.current) {
        setError(requestError.response?.data?.detail || 'Could not load live jobs.');
        setHasMore(false);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (initialCache) return undefined;
    requestIdRef.current += 1;
    loadingRef.current = false;
    void fetchPage(1, false);

    return () => {
      requestIdRef.current += 1;
    };
  }, [fetchPage, initialCache]);

  useEffect(() => {
    if (fetchedAt === null) return undefined;
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [fetchedAt]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !loadingRef.current) {
        void fetchPage(page + 1, true);
      }
    }, { rootMargin: '320px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchPage, hasMore, loading, page]);

  const searchIndex = useMemo(() => {
    const cachedIndex = getCachedSearchIndex(searchDatasetKey);
    if (cachedIndex !== undefined) return cachedIndex;
    const index = jobs.map((job) => ({
      job,
      searchableText: [
        job.title,
        job.company,
        ...(Array.isArray(job.skills) ? job.skills : []),
      ].join(' ').toLowerCase(),
      title: String(job.title || '').toLowerCase(),
      location: String(job.location || '').toLowerCase(),
    }));
    return setCachedSearchIndex(searchDatasetKey, index);
  }, [jobs, searchDatasetKey]);

  const filterLiveJobs = useCallback((searchValue, roleValue) => {
    const normalizedSearch = normalizeSearchQuery(searchValue);
    const normalizedRole = normalizeSearchQuery(roleValue);
    const cacheQuery = JSON.stringify([
      normalizedSearch,
      normalizedRole,
      experience,
      locationFilter,
      scoreTier,
    ]);
    const cachedResults = getCachedSearchResults(searchDatasetKey, cacheQuery);
    if (cachedResults !== undefined) return cachedResults.slice();

    const filteredResults = searchIndex.filter(({ job, searchableText, title, location }) => {
      const matchesSearch = !normalizedSearch || searchableText.includes(normalizedSearch);
      const indiaLocated = INDIA_LOCATION_PATTERN.test(location)
        && !NON_INDIA_LOCATION_PATTERN.test(location);
      const matchesLocation = locationFilter === 'all'
        || (locationFilter === 'india' && indiaLocated)
        || (locationFilter === 'remote' && /\bremote\b/.test(location));
      const matchesRole = !normalizedRole || title.includes(normalizedRole);
      const matchesExperience = !experience
        || jobMatchesExperienceFilters(job.experience_requirement, [experience]);
      const score = Number.isFinite(job.ats_score) ? job.ats_score : null;
      const matchesScore = scoreTier === 'all'
        || (score !== null && scoreTier === '70-plus' && score >= 70)
        || (score !== null && scoreTier === '50-69' && score >= 50 && score < 70)
        || (score !== null && scoreTier === '30-49' && score >= 30 && score < 50)
        || (score !== null && scoreTier === 'under-30' && score < 30);
      return matchesSearch && matchesLocation && matchesRole && matchesExperience && matchesScore;
    });
    const results = filteredResults.map(({ job }) => job);
    setCachedSearchResults(searchDatasetKey, cacheQuery, results);
    return results;
  }, [experience, locationFilter, scoreTier, searchDatasetKey, searchIndex]);

  const filteredJobs = useMemo(
    () => filterLiveJobs(deferredSearchText, deferredRole),
    [deferredRole, deferredSearchText, filterLiveJobs],
  );
  const minutesSinceSync = fetchedAt === null
    ? null
    : Math.floor(Math.max(0, currentTime - fetchedAt) / 60_000);
  const syncLabel = minutesSinceSync === null
    ? 'Last synced: Not yet'
    : minutesSinceSync === 0
      ? 'Last synced: Just now'
      : `Updated ${minutesSinceSync} min${minutesSinceSync === 1 ? '' : 's'} ago`;

  const handleSearchKeyDown = (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const currentResults = searchText === deferredSearchText && role === deferredRole
      ? filteredJobs
      : filterLiveJobs(searchText, role);
    const firstMatch = currentResults[0];
    if (firstMatch) setExpandedJobId(firstMatch.id);
  };

  const handleRefresh = () => {
    const userId = getCurrentUserId();
    if (userId) invalidateUserDataCache(userId, [LIVE_JOBS_CACHE_KEY]);
    requestIdRef.current += 1;
    loadingRef.current = false;
    loadedIdsRef.current = new Set();
    jobsRef.current = [];
    fetchedAtRef.current = null;
    setJobs([]);
    setPage(1);
    setHasMore(false);
    setSource('');
    setFetchedAt(null);
    setExpandedJobId('');
    void fetchPage(1, false, true);
  };

  const handleLiveJobAction = async (job, status) => {
    const jobId = String(job.id);
    setActionBusy((current) => ({ ...current, [jobId]: true }));
    setActionErrors((current) => ({ ...current, [jobId]: '' }));
    try {
      const { data } = await careerApi.saveLiveApplication({
        ...(Number.isInteger(job.job_id) ? { job_id: job.job_id } : {}),
        title: job.title,
        company: job.company,
        location: job.location,
        job_type: job.job_type,
        experience_requirement: job.experience_requirement,
        description: job.description,
        skills: job.skills,
        apply_url: job.source_url,
        source: job.source || job.provider,
        external_id: job.external_id || job.id,
        ats_score: job.ats_score,
      }, status);
      setActionStatuses((current) => ({ ...current, [jobId]: data.status }));
    } catch (requestError) {
      setActionErrors((current) => ({
        ...current,
        [jobId]: requestError.response?.data?.detail || 'Could not save this live job.',
      }));
    } finally {
      setActionBusy((current) => ({ ...current, [jobId]: false }));
    }
  };

  return (
    <div className="live-jobs-page">
      <header className="live-jobs-header">
        <div>
          <p className="live-jobs-eyebrow"><Radio size={14} /> CAREERPATH / LIVE JOBS</p>
          <h1>Live Jobs</h1>
          <p>Current external listings, matched to your parsed resume in memory.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <span className="live-jobs-indicator"><span /> LIVE LISTINGS</span>
          <span style={{ color: '#aab6c7', fontSize: 12, whiteSpace: 'nowrap' }}>{syncLabel}</span>
          <button
            type="button"
            className="live-jobs-load-more"
            disabled={loading}
            onClick={handleRefresh}
          >Refresh Live Jobs</button>
        </div>
      </header>

      {error && <div className="live-jobs-error" role="alert">{error}</div>}

      <section className="live-jobs-filters" aria-label="Live job filters">
        <div className="live-jobs-search">
          <label htmlFor="live-jobs-search-input"><Search size={17} /></label>
          <input
            id="live-jobs-search-input"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search live job titles, companies, and skills"
          />
        </div>
        <label className="live-jobs-filter">
          <span>Role</span>
          <input
            type="search"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Filter by role"
          />
        </label>
        <label className="live-jobs-filter">
          <span>Experience</span>
          <select value={experience} onChange={(event) => setExperience(event.target.value)}>
            <option value="">Any experience</option>
            {EXPERIENCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="live-jobs-filter">
          <span>AI match score</span>
          <select
            value={scoreTier}
            onChange={(event) => setScoreTier(event.target.value)}
          >
            {SCORE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600, marginRight: 3 }}>Location</span>
          {LOCATION_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={locationFilter === option.value}
              onClick={() => setLocationFilter(option.value)}
              style={getFilterPillStyle(locationFilter === option.value)}
            >{option.label}</button>
          ))}
        </div>
      </section>

      <div className="live-jobs-results-heading">
        <div>
          <h2>Live openings</h2>
          <p>{filteredJobs.length} matching loaded {filteredJobs.length === 1 ? 'job' : 'jobs'}</p>
        </div>
        {source && <span className="live-jobs-source">Source: {source}</span>}
      </div>

      <section className="live-jobs-grid" aria-label="Live job listings" aria-busy={loading}>
        {filteredJobs.map((job) => {
          const expanded = expandedJobId === job.id;
          const portalSource = String(job.source || job.provider || '').toLowerCase();
          const portalLabel = SOURCE_LABELS[portalSource] || job.source || job.provider || 'Job portal';
          return (
            <article className="live-job-card" key={job.id}>
              <div className="live-job-card-heading">
                <div>
                  <div className="live-job-title-row">
                    <h3>
                      <button
                        type="button"
                        className="live-job-title-button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedJobId(expanded ? '' : job.id)}
                      >
                        {job.title}
                      </button>
                    </h3>
                    <span className="live-job-badge">LIVE JOB</span>
                    <span
                      style={{
                        padding: '3px 7px',
                        border: '1px solid rgba(139, 158, 183, 0.3)',
                        borderRadius: 999,
                        color: '#c4cfdd',
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >{portalLabel}</span>
                  </div>
                  <p className="live-job-company">{job.company}</p>
                </div>
                <span className={`live-job-score${job.ats_score == null ? ' is-unavailable' : ''}`}>
                  {job.ats_score == null ? 'Match unavailable' : `${job.ats_score}% match`}
                </span>
              </div>
              <div className="live-job-meta">
                <span><MapPin size={14} />{job.location}</span>
                <span><Briefcase size={14} />{job.experience_requirement}</span>
                <span>{formatLivePostedAge(job.posted_at)}</span>
              </div>
              {expanded && (
                <div className="live-job-details" id={`live-job-details-${job.id}`}>
                  {job.skills?.length > 0 && <p><strong>Skills:</strong> {job.skills.join(', ')}</p>}
                  {job.score_basis && <p>{job.score_basis}</p>}
                  <p className="live-job-description">
                    {job.description || 'No role description is available.'}
                  </p>
                </div>
              )}
              <div className="live-job-actions">
                <button
                  type="button"
                  disabled={Boolean(actionBusy[job.id]) || actionStatuses[job.id] === 'saved'}
                  onClick={() => handleLiveJobAction(job, 'saved')}
                >
                  {actionStatuses[job.id] === 'saved' ? 'Saved ✓' : 'Save Job'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(actionBusy[job.id]) || actionStatuses[job.id] === 'applied'}
                  onClick={() => handleLiveJobAction(job, 'applied')}
                >
                  {actionStatuses[job.id] === 'applied' ? 'Applied ✓' : 'Quick Apply'}
                </button>
                {job.source_url && (
                  <a
                    href={job.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Apply Externally <ExternalLink size={14} />
                  </a>
                )}
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedJobId(expanded ? '' : job.id)}
                >{expanded ? 'Hide Details' : 'View Details'}</button>
              </div>
              {actionErrors[job.id] && (
                <p className="live-job-action-error" role="alert">{actionErrors[job.id]}</p>
              )}
            </article>
          );
        })}
        {!loading && filteredJobs.length === 0 && (
          <div className="live-jobs-empty">
            {jobs.length
              ? 'No live jobs match these filters.'
              : 'No live listings are available right now.'}
          </div>
        )}
        {loading && <p className="live-jobs-loading" role="status">Loading live jobs...</p>}
        {hasMore && (
          <div className="live-jobs-sentinel" ref={sentinelRef} aria-hidden="true" />
        )}
        {hasMore && typeof IntersectionObserver === 'undefined' && (
          <button
            type="button"
            className="live-jobs-load-more"
            disabled={loading}
            onClick={() => fetchPage(page + 1, true)}
          >Load more live jobs</button>
        )}
      </section>
    </div>
  );
}
