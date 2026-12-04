import { useState } from 'react';
import { Briefcase, MapPin, ExternalLink, BookmarkPlus, CheckCircle2 } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

export default function Jobs() {
  const [jobs] = useState(sampleData.jobs);
  const [roleFilter, setRoleFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('All');
  const [savedIds, setSavedIds] = useState([]);

  const filteredJobs = jobs.filter((job) => {
    const matchesRole = job.title.toLowerCase().includes(roleFilter.toLowerCase());
    const matchesLoc = job.location.toLowerCase().includes(locationFilter.toLowerCase());
    const matchesMode = modeFilter === 'All' || job.workMode === modeFilter;
    return matchesRole && matchesLoc && matchesMode;
  });

  const handleSaveJob = async (job) => {
    if (savedIds.includes(job.id)) return;
    try {
      await careerApi.saveApplication({
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        applyUrl: job.applyUrl,
        status: 'Saved',
      });
    } catch {
      // Save locally when backend is offline
    }
    setSavedIds([...savedIds, job.id]);
  };

  return (
    <div style={{ maxWidth: '960px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
        Job Discovery & Match Scores
      </h1>
      <p style={{ color: '#b0bdcf', marginBottom: '20px', fontSize: '14px' }}>
        Explore permitted job listings ranked by skill overlap, transparent score breakdowns, and match reasons.
      </p>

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
                  <strong style={{ color: '#6ee7b7' }}>Matched Skills:</strong> {job.matchedSkills.join(', ')}
                </div>
                <div style={{ marginBottom: '8px', color: '#cbd5e1' }}>
                  <strong style={{ color: '#fca5a5' }}>Missing Skills:</strong> {job.missingSkills.join(', ')}
                </div>
                <div style={{ color: '#b0bdcf' }}>
                  <strong style={{ color: '#e2e8f0' }}>Why it matches:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                    {job.reasons.map((r) => (
                      <li key={r} style={{ marginBottom: '3px' }}>{r}</li>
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