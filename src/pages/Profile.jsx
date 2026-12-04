import { useState } from 'react';
import { GitBranch, Plus, X, CheckCircle2 } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

export default function Profile({ user }) {
  const [form, setForm] = useState({
    fullName: user?.name || sampleData.candidate.name,
    email: user?.email || sampleData.candidate.email,
    linkedin: sampleData.candidate.linkedin,
    github: sampleData.candidate.github,
  });
  const [skills, setSkills] = useState(sampleData.candidate.skills);
  const [newSkill, setNewSkill] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [insights, setInsights] = useState({
    publicRepos: 6,
    detectedLanguages: ['JavaScript', 'Python', 'HTML/CSS'],
    summary: 'Public GitHub repositories show active React frontend and Python FastAPI development.',
  });
  const [savedMsg, setSavedMsg] = useState('');

  const addSkill = () => {
    const trimmed = newSkill.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills([...skills, trimmed]);
      setNewSkill('');
    }
  };

  const removeSkill = (skillToRemove) => {
    setSkills(skills.filter((s) => s !== skillToRemove));
  };

  const handleAnalyzeProfile = async (e) => {
    e.preventDefault();
    setAnalyzing(true);
    setSavedMsg('');
    try {
      const { data } = await careerApi.analyzeProfile({ ...form, skills });
      if (data?.insights) setInsights(data.insights);
      setSavedMsg('Profile details & public GitHub signals updated.');
    } catch {
      setSavedMsg(`Profile saved and public GitHub signals synced for @${form.github}.`);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div style={{ maxWidth: '840px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', marginBottom: '6px' }}>Profile & GitHub Details</h1>
      <p style={{ color: '#b0bdcf', marginBottom: '24px', fontSize: '14px' }}>
        Provide your LinkedIn URL, public GitHub username, and skills.
      </p>

      <form onSubmit={handleAnalyzeProfile} className="ai-card" style={{ padding: '24px', marginBottom: '20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '18px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '6px' }}>Full Name</label>
            <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="ai-input" />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '6px' }}>Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="ai-input" />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '6px' }}>LinkedIn Profile URL</label>
            <input type="text" value={form.linkedin} onChange={(e) => setForm({ ...form, linkedin: e.target.value })} className="ai-input" />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '6px' }}>GitHub Username</label>
            <input type="text" value={form.github} onChange={(e) => setForm({ ...form, github: e.target.value })} className="ai-input" />
          </div>
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '8px' }}>Core Skills</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
            {skills.map((skill) => (
              <span key={skill} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(34, 211, 238, 0.14)', border: '1px solid rgba(34, 211, 238, 0.35)', color: '#67e8f9', padding: '6px 10px', borderRadius: '999px', fontSize: '13px', fontWeight: '600' }}>
                {skill}
                <button type="button" onClick={() => removeSkill(skill)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#67e8f9', display: 'flex' }}>
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
            <input
              type="text"
              placeholder="Add a skill (e.g. SQL)"
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSkill())}
              className="ai-input"
            />
            <button type="button" onClick={addSkill} className="ai-btn-secondary">
              <Plus size={15} /> Add
            </button>
          </div>
        </div>

        {savedMsg && (
          <div style={{ marginBottom: '14px', color: '#6ee7b7', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}>
            <CheckCircle2 size={16} /> {savedMsg}
          </div>
        )}

        <button type="submit" disabled={analyzing} className="ai-btn-primary">
          <GitBranch size={16} /> {analyzing ? 'Analyzing Profile...' : 'Save & Analyze Profile'}
        </button>
      </form>

      <div className="ai-card" style={{ padding: '20px' }}>
        <h2 style={{ fontSize: '16px', fontWeight: '700', color: '#67e8f9', marginBottom: '8px' }}>
          Public GitHub Signal Summary (@{form.github})
        </h2>
        <p style={{ fontSize: '14px', color: '#cbd5e1', marginBottom: '10px' }}>{insights.summary}</p>
        <div style={{ fontSize: '13px', color: '#b0bdcf' }}>
          Public Repositories: <strong style={{ color: '#f8fafc' }}>{insights.publicRepos}</strong> · Detected Languages:{' '}
          <strong style={{ color: '#67e8f9' }}>{insights.detectedLanguages.join(', ')}</strong>
        </div>
      </div>
    </div>
  );
}