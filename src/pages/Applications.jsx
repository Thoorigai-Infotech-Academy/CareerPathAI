import { useState, useEffect } from 'react';
import { ClipboardList, ExternalLink, Plus, Trash2 } from 'lucide-react';
import BrandIcon from '../components/BrandIcon';
import {
  careerApi,
  getCurrentUserId,
  getHiddenApplicationIds,
  getUserCachedData,
  loadCachedApplications,
  loadCachedJobs,
  loadUserCachedData,
  setHiddenApplicationIds,
  setUserCachedData,
} from '../services/api';

const STATUS_OPTIONS = ['Saved', 'Applied', 'Interview', 'Rejected', 'Accepted'];

const STATUS_COLORS = {
  Saved: { bg: 'rgba(148, 163, 184, 0.16)', border: 'rgba(148, 163, 184, 0.35)', text: '#cbd5e1' },
  Applied: { bg: 'rgba(34, 211, 238, 0.16)', border: 'rgba(34, 211, 238, 0.4)', text: '#67e8f9' },
  Interview: { bg: 'rgba(99, 102, 241, 0.22)', border: 'rgba(129, 140, 248, 0.45)', text: '#a5b4fc' },
  Rejected: { bg: 'rgba(244, 114, 182, 0.16)', border: 'rgba(244, 114, 182, 0.35)', text: '#f9a8d4' },
  Accepted: { bg: 'rgba(16, 185, 129, 0.16)', border: 'rgba(16, 185, 129, 0.35)', text: '#6ee7b7' },
};

const formatStatusLabel = (status = '') => {
  const s = status.toLowerCase();
  return STATUS_OPTIONS.find((opt) => opt.toLowerCase() === s) || status;
};

const getApplicationAtsScore = (application) => {
  if (Number.isFinite(application.ats_score)) return application.ats_score;
  if (typeof application.notes !== 'string') return null;

  try {
    const notes = JSON.parse(application.notes);
    const score = notes?._careerpath_live_job?.ats_score;
    return Number.isFinite(score) ? score : null;
  } catch {
    return null;
  }
};

const mapApplications = (appList, jobs) => {
  const jobsMap = new Map(jobs.map((job) => [job.id, job]));
  return appList.map((app) => {
    const job = app.job || jobsMap.get(app.job_id) || {};
    return {
      id: app.id,
      jobId: app.job_id,
      jobTitle: job.title || 'Job details unavailable',
      company: job.company || '',
      applyUrl: job.source_url || '',
      status: formatStatusLabel(app.status),
      atsScore: getApplicationAtsScore(app),
    };
  });
};

const filterHiddenApplications = (applications, hiddenIds) => {
  const hiddenIdSet = new Set(hiddenIds);
  return applications.filter((application) => !hiddenIdSet.has(String(application.id)));
};

export default function Applications() {
  const userId = getCurrentUserId();
  const [initialApplications] = useState(() =>
    getUserCachedData(userId, 'applicationsPage'));
  const [applications, setApplications] = useState(() =>
    filterHiddenApplications(initialApplications || [], getHiddenApplicationIds(userId)));
  const [loading, setLoading] = useState(() => !initialApplications);
  const [error, setError] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [applyUrl, setApplyUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fetch saved applications + matching job details from backend
  useEffect(() => {
    const loadApplications = async () => {
      const cachedApplications = getUserCachedData(userId, 'applicationsPage');
      if (cachedApplications) {
        setApplications(filterHiddenApplications(
          cachedApplications,
          getHiddenApplicationIds(userId),
        ));
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      try {
        const mapped = await loadUserCachedData(userId, 'applicationsPage', async () => {
          const [appList, jobs] = await Promise.all([
            loadCachedApplications(userId),
            loadCachedJobs(userId),
          ]);
          return mapApplications(appList, jobs);
        });

        if (!active) return;
        setApplications(filterHiddenApplications(mapped, getHiddenApplicationIds(userId)));
      } catch (err) {
        if (active) {
          setError(err.response?.data?.detail || 'Failed to load applications.');
          setApplications([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    let active = true;
    void loadApplications();
    return () => {
      active = false;
    };
  }, [userId]);

  const handleStatusChange = async (id, newStatus) => {
    setError('');
    try {
      const { data: updatedApplication } = await careerApi.updateApplicationStatus(id, newStatus.toLowerCase());
      setApplications((current) => {
        const updated = current.map((app) =>
          app.id === id ? { ...app, status: formatStatusLabel(updatedApplication.status) } : app
        );
        setUserCachedData(userId, 'applicationsPage', updated);
        return updated;
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update status on server.');
    }
  };

  const handleDeleteApplication = (id) => {
    try {
      const hiddenIds = getHiddenApplicationIds(userId);
      setHiddenApplicationIds(userId, [...hiddenIds, id]);
      setApplications((current) => {
        const updated = current.filter((app) => String(app.id) !== String(id));
        setUserCachedData(userId, 'applicationsPage', updated);
        return updated;
      });
    } catch (deleteError) {
      console.error('Could not hide application from the tracker:', deleteError);
      setError('Could not hide this application. Check local storage permissions and try again.');
    }
  };

  const handleAddApplication = async (e) => {
    e.preventDefault();
    if (!jobTitle.trim() || !company.trim()) return;

    setSubmitting(true);
    setError('');

    try {
      // 1. Create job record in backend first so it gets a valid job_id
      const { data: createdJob } = await careerApi.createJob({
        title: jobTitle.trim(),
        company: company.trim(),
        ...(applyUrl.trim() ? { source_url: applyUrl.trim() } : {}),
      });

      // 2. Save job to user's application tracker
      const { data: savedApp } = await careerApi.saveApplication(getCurrentUserId(), createdJob.id);

      const newRecord = {
        id: savedApp.id,
        jobId: createdJob.id,
        jobTitle: createdJob.title,
        company: createdJob.company,
        applyUrl: createdJob.source_url || '',
        status: formatStatusLabel(savedApp.status),
      };

      setApplications((prev) => {
        const updated = [newRecord, ...prev];
        setUserCachedData(userId, 'applicationsPage', updated);
        return updated;
      });
      setJobTitle('');
      setCompany('');
      setApplyUrl('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save application to backend.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: '940px' }}>
      <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '26px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
        <BrandIcon Icon={ClipboardList} colors={['#fb923c', '#f59e0b']} size={25} />
        Application Tracker
      </h1>
      <p style={{ color: '#b0bdcf', marginBottom: '22px', fontSize: '16px' }}>
        {loading
          ? 'Loading tracked applications...'
          : 'Track saved jobs, access official application links, and update status (Saved, Applied, Interview, Rejected, Accepted).'}
      </p>

      {error && (
        <div style={{ marginBottom: '16px', padding: '12px 14px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '10px', color: '#fca5a5', fontSize: '15px' }}>
          {error}
        </div>
      )}

      <form
        onSubmit={handleAddApplication}
        className="ai-card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '10px',
          padding: '16px',
          marginBottom: '20px',
        }}
      >
        <input
          type="text"
          placeholder="Job Title *"
          value={jobTitle}
          onChange={(e) => setJobTitle(e.target.value)}
          required
          className="ai-input"
        />
        <input
          type="text"
          placeholder="Company *"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          required
          className="ai-input"
        />
        <input
          type="url"
          placeholder="Official Application URL"
          value={applyUrl}
          onChange={(e) => setApplyUrl(e.target.value)}
          className="ai-input"
        />
        <button type="submit" disabled={submitting} className="ai-btn-primary">
          <Plus size={16} color="#f97316" /> {submitting ? 'Saving...' : 'Add Record'}
        </button>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {applications.map((app) => {
          const badge = STATUS_COLORS[app.status] || STATUS_COLORS.Saved;
          return (
            <div
              key={app.id}
              className="ai-card"
              style={{
                padding: '18px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '17px', fontWeight: '700', color: '#f8fafc' }}>{app.jobTitle}</div>
                {app.company && <div style={{ fontSize: '15px', color: '#b0bdcf', marginTop: '3px' }}>{app.company}</div>}
                {app.atsScore !== null && (
                  <div style={{ fontSize: '13px', color: '#67e8f9', marginTop: '5px' }}>
                    ATS match: {app.atsScore}%
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
                {app.applyUrl && (
                  <a
                    href={app.applyUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '15px',
                      color: '#67e8f9',
                      textDecoration: 'none',
                      fontWeight: '600',
                    }}
                  >
                    Official Link <ExternalLink size={14} color="#06b6d4" />
                  </a>
                )}

                <select
                  value={app.status}
                  onChange={(e) => handleStatusChange(app.id, e.target.value)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '10px',
                    border: `1px solid ${badge.border}`,
                    background: badge.bg,
                    color: badge.text,
                    fontWeight: '700',
                    fontSize: '15px',
                    cursor: 'pointer',
                    outline: 'none',
                  }}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status} style={{ background: '#0f172a', color: '#f8fafc' }}>
                      {status}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  aria-label={`Delete ${app.jobTitle} from tracker`}
                  onClick={() => handleDeleteApplication(app.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '7px 10px',
                    borderRadius: '10px',
                    border: '1px solid rgba(248, 113, 113, 0.4)',
                    background: 'rgba(127, 29, 29, 0.2)',
                    color: '#fca5a5',
                    fontWeight: '700',
                    fontSize: '15px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Trash2 size={15} color="#ef4444" /> Delete
                </button>
              </div>
            </div>
          );
        })}
        {!loading && !error && applications.length === 0 && (
          <div className="ai-card" style={{ padding: '20px', color: '#b0bdcf', fontSize: '16px' }}>
            No applications tracked yet. Save a job or add an application to get started.
          </div>
        )}
      </div>
    </div>
  );
}