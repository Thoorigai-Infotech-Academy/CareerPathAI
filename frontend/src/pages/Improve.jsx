import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, RefreshCw, Search, Sparkles, TrendingUp } from 'lucide-react';
import BrandIcon from '../components/BrandIcon';
import { createJobSearchSuggestions } from '../utils/jobSearch.js';
import {
  careerApi,
  getCurrentUserId,
  getStoredResumeMetadata,
  getUserCachedData,
  loadCachedJobs,
  loadCachedResumeFixes,
  setUserCachedData,
} from '../services/api';
import { getSearchDatasetKey } from '../utils/searchCache.js';

const getTargetRoleSuggestions = (jobs, query, datasetKey, indexDatasetKey) => (
  createJobSearchSuggestions(jobs, query, 8, datasetKey, indexDatasetKey)
    .filter((suggestion) => suggestion.kind !== 'Company')
    .slice(0, 8)
);

function mapFixMyResumeToCards(fixData) {
  if (!fixData) return [];

  if (Array.isArray(fixData)) {
    return fixData.map((entry, index) => {
      if (typeof entry === 'string') {
        return {
          id: `ai-fix-${index}`,
          section: 'Suggestion',
          original: '',
          suggested: entry,
          priority: 'Medium',
          reason: '',
          keywords: [],
          accepted: false,
        };
      }

      const keywords = entry.keywords_added || entry.keywords || [];
      return {
        id: `ai-fix-${index}`,
        section: entry.section || entry.area || entry.category || 'Suggestion',
        original: entry.original_text || entry.original || entry.before || entry.current || '',
        suggested: entry.suggested_text
          || entry.suggested
          || entry.improved
          || entry.rewritten
          || entry.after
          || entry.recommendation
          || JSON.stringify(entry),
        priority: ['High', 'Medium', 'Low'].includes(entry.priority) ? entry.priority : 'Medium',
        reason: entry.reason || entry.explanation || '',
        keywords: Array.isArray(keywords) ? keywords.filter((keyword) => typeof keyword === 'string') : [],
        accepted: false,
      };
    });
  }

  if (typeof fixData === 'object') {
    const listCandidate =
      fixData.improvements
      || fixData.suggestions
      || fixData.rewrites
      || fixData.edits
      || fixData.items;

    if (Array.isArray(listCandidate)) return mapFixMyResumeToCards(listCandidate);

    return Object.entries(fixData)
      .filter(([, value]) => value)
      .map(([key, value], index) => ({
        id: `ai-fix-${index}`,
        section: key.replace(/_/g, ' '),
        original: typeof value === 'object' && !Array.isArray(value)
          ? value.original_text || value.original || value.before || ''
          : '',
        suggested: typeof value === 'object' && !Array.isArray(value)
          ? value.suggested_text || value.suggested || value.improved || value.after || JSON.stringify(value)
          : Array.isArray(value) ? value.join(' • ') : String(value),
        priority: typeof value === 'object' && ['High', 'Medium', 'Low'].includes(value.priority)
          ? value.priority
          : 'Medium',
        reason: typeof value === 'object' ? value.reason || '' : '',
        keywords: typeof value === 'object' && Array.isArray(value.keywords_added)
          ? value.keywords_added.filter((keyword) => typeof keyword === 'string')
          : [],
        accepted: false,
      }));
  }

  return [];
}

export default function Improve() {
  const [initialFixes] = useState(() => getUserCachedData(getCurrentUserId(), 'resumeFixes'));
  const [resumeId, setResumeId] = useState(() => initialFixes?.resume?.resume_id || '');
  const [items, setItems] = useState(() =>
    mapFixMyResumeToCards(initialFixes?.aiAnalysis?.main_section?.fix_my_resume));
  const [targetRole, setTargetRole] = useState('');
  const [initialJobs] = useState(() => {
    const cachedJobs = getUserCachedData(getCurrentUserId(), 'jobs');
    return Array.isArray(cachedJobs) ? cachedJobs : [];
  });
  const [jobs, setJobs] = useState(initialJobs);
  const [roleSuggestionsOpen, setRoleSuggestionsOpen] = useState(false);
  const [activeRoleSuggestionIndex, setActiveRoleSuggestionIndex] = useState(0);
  const [loadingRoleSuggestions, setLoadingRoleSuggestions] = useState(
    () => Boolean(getCurrentUserId()) && initialJobs.length === 0,
  );
  const [roleSuggestionsError, setRoleSuggestionsError] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [loadingAi, setLoadingAi] = useState(() => !initialFixes);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const roleAutocompleteRef = useRef(null);

  const deferredTargetRole = useDeferredValue(targetRole);
  const roleSearchIndexKey = useMemo(
    () => getSearchDatasetKey(`jobs:${getCurrentUserId()}`, jobs),
    [jobs],
  );
  const roleSearchDatasetKey = `${roleSearchIndexKey}:improve-suggestions`;
  const roleSuggestionsReady = deferredTargetRole === targetRole;
  const roleSuggestions = useMemo(
    () => getTargetRoleSuggestions(
      jobs,
      deferredTargetRole,
      roleSearchDatasetKey,
      roleSearchIndexKey,
    ),
    [deferredTargetRole, jobs, roleSearchDatasetKey, roleSearchIndexKey],
  );

  useEffect(() => {
    const closeRoleSuggestionsOutside = (event) => {
      if (!roleAutocompleteRef.current?.contains(event.target)) setRoleSuggestionsOpen(false);
    };
    document.addEventListener('pointerdown', closeRoleSuggestionsOutside);
    return () => document.removeEventListener('pointerdown', closeRoleSuggestionsOutside);
  }, []);

  useEffect(() => {
    const userId = getCurrentUserId();
    if (!userId) return undefined;
    let active = true;

    loadCachedJobs(userId)
      .then((availableJobs) => {
        if (active) setJobs(availableJobs);
      })
      .catch((loadError) => {
        if (active) {
          setRoleSuggestionsError(
            loadError.response?.data?.detail || 'Could not load target role suggestions.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingRoleSuggestions(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const fetchExistingFixes = async () => {
      const userId = getCurrentUserId();
      if (!userId) {
        setError('Sign in to view resume suggestions.');
        setLoadingAi(false);
        return;
      }

      try {
        const cachedFixes = await loadCachedResumeFixes(userId);
        if (!cachedFixes.resume) {
          setError('No resume uploaded yet. Upload a resume to get suggestions.');
          return;
        }

        setResumeId(String(cachedFixes.resume.resume_id));
        setItems(mapFixMyResumeToCards(cachedFixes.aiAnalysis?.main_section?.fix_my_resume));
      } catch (loadError) {
        setError(loadError.response?.data?.detail || 'Could not load resume suggestions.');
      } finally {
        setLoadingAi(false);
      }
    };

    fetchExistingFixes();
  }, []);

  const handleRunFixMyResume = async (roleValue = targetRole) => {
    if (!resumeId) {
      setError('No uploaded resume found. Please upload a resume first.');
      return;
    }

    const userId = getCurrentUserId();
    const cachedResumeAnalysis = getUserCachedData(userId, 'resumeAnalysis');
    setLoadingAi(true);
    setError('');

    try {
      const { data } = await careerApi.analyzeResumeWithAI(resumeId, roleValue.trim() || null);
      const aiAnalysis = data?.ai_analysis;
      const mapped = mapFixMyResumeToCards(aiAnalysis?.main_section?.fix_my_resume);
      setItems(mapped);
      setActiveFilter('all');
      setUserCachedData(userId, 'resumeFixes', {
        resume: getStoredResumeMetadata(userId) || { resume_id: Number(resumeId) },
        aiAnalysis: aiAnalysis || null,
      });

      if (cachedResumeAnalysis) {
        setUserCachedData(userId, 'resumeAnalysis', {
          ...cachedResumeAnalysis,
          analysis: {
            ...cachedResumeAnalysis.analysis,
            suggested_roles: aiAnalysis?.suggested_roles
              || aiAnalysis?.main_section?.important_features?.suggested_roles
              || cachedResumeAnalysis.analysis?.suggested_roles,
            ai_analysis: aiAnalysis || null,
          },
        });
      }

      if (!mapped.length) setError('Gemini returned no rewrite items for this resume.');
    } catch (requestError) {
      setError(
        requestError.response?.data?.detail
          || 'Failed to generate AI resume fixes. Check backend Gemini API key.',
      );
    } finally {
      setLoadingAi(false);
    }
  };

  const selectRoleSuggestion = (suggestion) => {
    setTargetRole(suggestion.value);
    setRoleSuggestionsOpen(false);
    setActiveRoleSuggestionIndex(0);
  };

  const handleTargetRoleKeyDown = (event) => {
    if (event.key === 'Escape') {
      setRoleSuggestionsOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    const shouldReadCurrentSuggestions = event.key !== 'Enter' || roleSuggestionsOpen;
    const currentSuggestions = !shouldReadCurrentSuggestions
      ? []
      : roleSuggestionsReady
        ? roleSuggestions
        : getTargetRoleSuggestions(
          jobs,
          targetRole,
          roleSearchDatasetKey,
          roleSearchIndexKey,
        );
    if (event.key === 'ArrowDown' && currentSuggestions.length > 0) {
      event.preventDefault();
      setRoleSuggestionsOpen(true);
      setActiveRoleSuggestionIndex((current) => (current + 1) % currentSuggestions.length);
      return;
    }
    if (event.key === 'ArrowUp' && currentSuggestions.length > 0) {
      event.preventDefault();
      setRoleSuggestionsOpen(true);
      setActiveRoleSuggestionIndex((current) => (
        (current - 1 + currentSuggestions.length) % currentSuggestions.length
      ));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (loadingAi) return;
      if (roleSuggestionsOpen && currentSuggestions.length > 0) {
        const index = Math.min(
          Math.max(activeRoleSuggestionIndex, 0),
          currentSuggestions.length - 1,
        );
        const suggestion = currentSuggestions[index];
        selectRoleSuggestion(suggestion);
        void handleRunFixMyResume(suggestion.value);
      } else {
        void handleRunFixMyResume();
      }
    }
  };

  const acceptSuggestion = (id) => {
    setItems((currentItems) =>
      currentItems.map((item) => (item.id === id ? { ...item, accepted: true } : item)));
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1500);
    } catch {
      setError('Could not copy the suggestion. Check clipboard permissions and try again.');
    }
  };

  const visibleItems = items;
  const reviewCount = visibleItems.filter((item) => !item.accepted).length;
  const highPriorityCount = visibleItems.filter((item) => item.priority === 'High').length;
  const filteredItems = visibleItems.filter((item) => {
    if (activeFilter === 'high') return item.priority === 'High';
    if (activeFilter === 'review') return !item.accepted;
    return true;
  });

  const filters = [
    { id: 'all', label: 'All Fixes', count: visibleItems.length },
    { id: 'high', label: 'High Priority', count: highPriorityCount },
    { id: 'review', label: 'Review Needed', count: reviewCount },
  ];

  return (
    <section className="improve-page">
      <header className="improve-header improve-page-header">
        <div className="improve-heading">
          <h1>Fix My Resume <BrandIcon Icon={Sparkles} colors={['#fbbf24', '#a855f7']} size={24} /></h1>
          <p>Review clearer wording and role-relevant keywords side-by-side using Gemini AI.</p>
        </div>

        <div className="improve-controls">
          <div className="improve-role-autocomplete" ref={roleAutocompleteRef}>
            <label className="improve-role-input">
              <Search size={16} color="#d946ef" aria-hidden="true" />
              <input
                type="text"
                aria-label="Target role"
                placeholder="Target Role (e.g., Software Engineer, Product Manager)"
                value={targetRole}
                aria-autocomplete="list"
                aria-controls="improve-role-suggestions"
                aria-expanded={roleSuggestionsOpen}
                aria-activedescendant={roleSuggestionsOpen && roleSuggestionsReady && roleSuggestions[activeRoleSuggestionIndex]
                  ? `improve-role-suggestion-${activeRoleSuggestionIndex}` : undefined}
                onChange={(event) => {
                  const query = event.target.value;
                  setTargetRole(query);
                  setRoleSuggestionsOpen(Boolean(query.trim()));
                  setActiveRoleSuggestionIndex(0);
                }}
                onFocus={() => setRoleSuggestionsOpen(Boolean(targetRole.trim()))}
                onKeyDown={handleTargetRoleKeyDown}
              />
            </label>
            {roleSuggestionsOpen && (
              <div
                id="improve-role-suggestions"
                className="improve-role-suggestions"
                role="listbox"
                aria-label="Target role and skill suggestions"
              >
                {!roleSuggestionsReady ? (
                  <div className="improve-role-suggestion-empty" role="status">Updating suggestions...</div>
                ) : loadingRoleSuggestions ? (
                  <div className="improve-role-suggestion-empty" role="status">Loading target roles and skills...</div>
                ) : roleSuggestionsError ? (
                  <div className="improve-role-suggestion-empty" role="alert">{roleSuggestionsError}</div>
                ) : roleSuggestions.length > 0 ? roleSuggestions.map((suggestion, index) => (
                  <button
                    type="button"
                    id={`improve-role-suggestion-${index}`}
                    key={`${suggestion.kind}:${suggestion.value}`}
                    className={`improve-role-suggestion${index === activeRoleSuggestionIndex ? ' is-active' : ''}`}
                    role="option"
                    aria-selected={index === activeRoleSuggestionIndex}
                    onMouseEnter={() => setActiveRoleSuggestionIndex(index)}
                    onClick={() => selectRoleSuggestion(suggestion)}
                  >
                    <span className="improve-role-suggestion-copy">
                      <span className="improve-role-suggestion-title">{suggestion.value}</span>
                      <span className="improve-role-suggestion-kind">{suggestion.kind}</span>
                    </span>
                    <span className="improve-role-suggestion-count">
                      {suggestion.count} {suggestion.count === 1 ? 'job' : 'jobs'}
                    </span>
                  </button>
                )) : (
                  <div className="improve-role-suggestion-empty">No matching target roles or skills.</div>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleRunFixMyResume()}
            disabled={loadingAi}
            className="ai-btn-primary improve-generate-button"
          >
            {loadingAi ? <RefreshCw size={15} color="#d946ef" className="improve-spinning" /> : <Sparkles size={15} color="#f59e0b" />}
            {loadingAi ? 'Analyzing...' : 'Generate AI Fixes'}
          </button>
        </div>
      </header>

      {error && <div className="improve-message improve-error" role="alert">{error}</div>}
      {loadingAi && (
        <div className="improve-message improve-loading" role="status">
          <RefreshCw size={15} color="#d946ef" className="improve-spinning" />
          Loading your resume suggestions...
        </div>
      )}

      <div className="improve-tabs" role="tablist" aria-label="Filter resume suggestions">
        {filters.map((filter) => (
          <button
            key={filter.id}
            type="button"
            role="tab"
            aria-selected={activeFilter === filter.id}
            className={`improve-tab${activeFilter === filter.id ? ' is-active' : ''}`}
            onClick={() => setActiveFilter(filter.id)}
          >
            {filter.label} <span>({filter.count})</span>
          </button>
        ))}
      </div>

      <div className="improve-list">
        {filteredItems.map((item) => (
          <article className="improve-card" key={item.id}>
            <div className="improve-card-header">
              <div className="improve-card-labels">
                <h2>{item.section}</h2>
                <span className={`improve-priority priority-${item.priority.toLowerCase()}`}>
                  {item.priority} Priority
                </span>
                <span className="improve-ai-badge"><Sparkles size={12} color="#d946ef" /> AI Suggested Edit</span>
              </div>
              <span className={`improve-status${item.accepted ? ' is-accepted' : ''}`}>
                {item.accepted ? <Check size={13} color="#10b981" /> : <TrendingUp size={13} color="#f59e0b" />}
                {item.accepted ? 'Accepted' : 'Ready to review'}
              </span>
            </div>

            <div className="improve-comparison">
              <section className="improve-text-panel original-panel">
                <h3>Original Text</h3>
                <p>{item.original || 'No original text was provided for this suggestion.'}</p>
              </section>
              <section className="improve-text-panel suggested-panel">
                <h3>Suggested Text</h3>
                <p>{item.suggested}</p>
              </section>
            </div>

            <div className="improve-details">
              <section className="improve-reason">
                <h3>Why this works</h3>
                <p>{item.reason || 'A clearer, more role-relevant rewrite of the original resume content.'}</p>
              </section>
              {item.keywords.length > 0 && (
                <section className="improve-keywords">
                  <h3>Keywords Added</h3>
                  <div className="improve-keyword-list">
                    {item.keywords.map((keyword, index) => (
                      <span className="improve-keyword" key={`${item.id}-keyword-${index}`}>{keyword}</span>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <div className="improve-actions">
              <button
                type="button"
                onClick={() => acceptSuggestion(item.id)}
                disabled={item.accepted}
                aria-pressed={item.accepted}
                className="ai-btn-primary improve-accept-button"
              >
                <Check size={15} color="#10b981" /> {item.accepted ? 'Accepted' : 'Accept Suggestion'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy(item.id, item.suggested)}
                className="ai-btn-secondary"
              >
                <Copy size={14} color="#3b82f6" /> {copiedId === item.id ? 'Copied!' : 'Copy Text'}
              </button>
            </div>
          </article>
        ))}

        {!loadingAi && filteredItems.length === 0 && (
          <div className="improve-empty">
            {items.length === 0 && !error
              ? 'No resume suggestions are available yet. Generate AI fixes to create suggestions from your resume.'
              : 'No suggestions match this filter.'}
          </div>
        )}
      </div>
    </section>
  );
}
