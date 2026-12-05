import { useState, useEffect } from 'react';
import { Briefcase, MapPin, ExternalLink, BookmarkPlus, CheckCircle2 } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('All');
  const [savedIds, setSavedIds] = useState([]);

  useEffect(() => {
    const fetchJobsAndMatches = async () => {
      setLoading(true);
      setError('');
      try {
        const { data: jobList } = await careerApi.getJobs();

        if (!jobList || jobList.length === 0) {
          setJobs(sampleData.jobs);
          setLoading(false);
          return;
        }

        // Fetch real skill match score for each job from /api/matching/1/{job_id}
        const enrichedJobs = await Promise.all(
          jobList.map(async (job) => {
            try {
              const { data: match } = await careerApi.matchJob(1, job.id);
              const matched = match.matching_skills || [];
              const missing = match.missing_skills || [];
              const totalReq = matched.length + missing.length;

              return {
                id: job.id,
                title: job.title,
                company: job.company,
                location: job.location || 'Remote / India',
                workMode: job.job_type || 'Full-time',
                source: 'CareerPath Live DB',
                date: job.created_at ? job.created_at.slice(0, 10) : '2026-12',
                applyUrl: job.source_url || '#',
                matchScore: Math.round(match.match_percentage || 0),
                matchedSkills: matched,
                missingSkills: missing,
                reasons: [
                  totalReq > 0
                    ? `Matches ${matched.length} of ${totalReq} required skills`
                    : 'No specific skill requirements listed yet',
                  job.description ? job.description.slice(0, 90) + (job.description.length > 90 ? '...' : '') : 'Verified job listing',
                ],
              };
            } catch {
              return {
                id: job.id,
                title: job.title,
                company: job.company,
                location: job.location || 'India',
                workMode: job.job_type || 'Full-time',
                source: 'CareerPath Live DB',
                date: '2026-12',
                applyUrl: job.source_url || '#',
                matchScore: 0,
                matchedSkills: [],
                missingSkills: [],
                reasons: [job.description || 'Match score unavailable'],
              };
            }
          })
        );

        // Sort highest match score first
        enrichedJobs.sort((a, b) => b.matchScore - a.matchScore);
        setJobs(enrichedJobs);
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to load jobs from backend.');
        setJobs(sampleData.jobs);
      } finally {
        setLoading(false);
      }
    };

    fetchJobsAndMatches();
  }, []);

  const filteredJobs = jobs.filter((job) => {
    const matchesRole = job.title.toLowerCase().includes(roleFilter.toLowerCase());
    const matchesLoc = job.location.toLowerCase().includes(locationFilter.toLowerCase());
    const matchesMode = modeFilter === 'All' || job.workMode.toLowerCase() === modeFilter.toLowerCase();
    return matchesRole && matchesLoc && matchesMode;
  });

  const handleSaveJob = async (job) => {
    if (savedIds.includes(job.id)) return;
    try {
      if (typeof job.id !== 'number') {
        throw new Error('This sample listing cannot be saved until it is available in the job database.');
      }
      await careerApi.saveApplication(job.id, '');
      setSavedIds([...savedIds, job.id]);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save job application.');
    }
  };

  return (
    <div style={{ maxWidth: '960px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
        Job Discovery & Match Scores
      </h1>
      <p style={{ color: '#b0bdcf', marginBottom: '20px', fontSize: '14px' }}>
        {loading
          ? 'Fetching jobs and calculating skill match scores...'
          : 'Explore job listings ranked by real skill overlap, transparent score breakdowns, and match reasons.'}
      </p>

      {error && (
        <div style={{ marginBottom: '16px', padding: '12px 14px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '10px', color: '#fca5a5', fontSize: '13px' }}>
          {error}
        </div>
      )}

      {/* Filters */}
      <div
        className="ai-card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
          padding: '16px',
          marginBottom: '20px',
        }}
      >
        <input
          type="text"
          placeholder="Filter by role (e.g. Frontend)"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="ai-input"
        />
        <input
          type="text"
          placeholder="Filter by location (e.g. Chennai)"
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="ai-input"
        />
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="ai-input"
        >
          <option value="All">All Work Modes</option>
          <option value="On-site">On-site</option>
          <option value="Hybrid">Hybrid</option>
          <option value="Remote">Remote</option>
          <option value="Full-time">Full-time</option>
        </select>
      </div>

      {/* Job Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {filteredJobs.map((job) => {
          const isSaved = savedIds.includes(job.id);
          return (
            <div key={job.id} className="ai-card" style={{ padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#f8fafc', margin: '0 0 6px' }}>{job.title}</h2>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '13px', color: '#b0bdcf' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#cbd5e1' }}>
                      <Briefcase size={14} color="#a5b4fc" /> {job.company}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <MapPin size={14} color="#67e8f9" /> {job.location} ({job.workMode})
                    </span>
                    <span>Source: {job.source} · {job.date}</span>
                  </div>
                </div>

                <div
                  style={{
                    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(34, 211, 238, 0.2))',
                    border: '1px solid rgba(34, 211, 238, 0.45)',
                    color: '#67e8f9',
                    padding: '6px 14px',
                    borderRadius: '999px',
                    fontWeight: '700',
                    fontSize: '14px',
                    boxShadow: '0 0 14px rgba(34, 211, 238, 0.2)',
                  }}
                >
                  Match Score: {job.matchScore}%
                </div>
              </div>

              {/* Match Breakdown & Reasons */}
              <div style={{ background: 'rgba(9, 13, 22, 0.65)', border: '1px solid rgba(148, 163, 184, 0.14)', borderRadius: '12px', padding: '14px', marginBottom: '16px', fontSize: '13px' }}>
                <div style={{ marginBottom: '6px', color: '#cbd5e1' }}>
                  <strong style={{ color: '#6ee7b7' }}>Matched Skills:</strong>{' '}
                  {job.matchedSkills.length > 0 ? job.matchedSkills.join(', ') : 'None yet'}
                </div>
                <div style={{ marginBottom: '8px', color: '#cbd5e1' }}>
                  <strong style={{ color: '#fca5a5' }}>Missing Skills:</strong>{' '}
                  {job.missingSkills.length > 0 ? job.missingSkills.join(', ') : 'None'}
                </div>
                <div style={{ color: '#b0bdcf' }}>
                  <strong style={{ color: '#e2e8f0' }}>Why it matches:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                    {job.reasons.map((r, idx) => (
                      <li key={idx} style={{ marginBottom: '3px' }}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="ai-btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  Official Application Link <ExternalLink size={14} />
                </a>

                <button
                  type="button"
                  onClick={() => handleSaveJob(job)}
                  className="ai-btn-secondary"
                  style={isSaved ? { borderColor: '#6ee7b7', color: '#6ee7b7', background: 'rgba(16, 185, 129, 0.12)' } : undefined}
                >
                  {isSaved ? <><CheckCircle2 size={15} /> Saved to Tracker</> : <><BookmarkPlus size={15} /> Save Job</>}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}