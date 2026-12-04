import { useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

const STATUS_OPTIONS = ['Saved', 'Applied', 'Interview', 'Closed'];

const STATUS_COLORS = {
  Saved: { bg: 'rgba(148, 163, 184, 0.16)', border: 'rgba(148, 163, 184, 0.35)', text: '#cbd5e1' },
  Applied: { bg: 'rgba(34, 211, 238, 0.16)', border: 'rgba(34, 211, 238, 0.4)', text: '#67e8f9' },
  Interview: { bg: 'rgba(99, 102, 241, 0.22)', border: 'rgba(129, 140, 248, 0.45)', text: '#a5b4fc' },
  Closed: { bg: 'rgba(244, 114, 182, 0.16)', border: 'rgba(244, 114, 182, 0.35)', text: '#f9a8d4' },
};

export default function Applications() {
  const [applications, setApplications] = useState(sampleData.applications);
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [applyUrl, setApplyUrl] = useState('');

  const handleStatusChange = (id, newStatus) => {
    setApplications(
      applications.map((app) =>
        app.id === id ? { ...app, status: newStatus, updatedAt: new Date().toISOString().slice(0, 10) } : app
      )
    );
  };

  const handleAddApplication = async (e) => {
    e.preventDefault();
    if (!jobTitle.trim() || !company.trim()) return;

    const newRecord = {
      id: `app-${Date.now()}`,
      jobTitle: jobTitle.trim(),
      company: company.trim(),
      applyUrl: applyUrl.trim() || 'https://example.com',
      status: 'Saved',
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    try {
      await careerApi.saveApplication(newRecord);
    } catch {
      // Save locally when backend is offline
    }

    setApplications([newRecord, ...applications]);
    setJobTitle('');
    setCompany('');
    setApplyUrl('');
  };

  return (
    <div style={{ maxWidth: '940px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
        Application Tracker
      </h1>
      <p style={{ color: '#b0bdcf', marginBottom: '22px', fontSize: '14px' }}>
        Track saved jobs, access official application links, and update status (Saved, Applied, Interview, Closed).
      </p>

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
        <button type="submit" className="ai-btn-primary">
          <Plus size={16} /> Add Record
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
                <div style={{ fontSize: '16px', fontWeight: '700', color: '#f8fafc' }}>{app.jobTitle}</div>
                <div style={{ fontSize: '13px', color: '#b0bdcf', marginTop: '3px' }}>
                  {app.company} · Updated {app.updatedAt}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <a
                  href={app.applyUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '13px',
                    color: '#67e8f9',
                    textDecoration: 'none',
                    fontWeight: '600',
                  }}
                >
                  Official Link <ExternalLink size={14} />
                </a>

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
                    fontSize: '13px',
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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}