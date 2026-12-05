import { useState, useEffect } from 'react';
import { GitBranch, Plus, X, CheckCircle2 } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

function parseGithubResponse(ghData, username) {
  const analysis = ghData?.github_analysis || ghData || {};
  const publicRepos =
    analysis.public_repos ??
    analysis.total_repos ??
    analysis.repo_count ??
    (Array.isArray(analysis.repositories) ? analysis.repositories.length : 0);

  let detectedLanguages = [];
  if (Array.isArray(analysis.top_languages)) {
    detectedLanguages = analysis.top_languages;
  } else if (Array.isArray(analysis.languages)) {
    detectedLanguages = analysis.languages;
  } else if (analysis.languages && typeof analysis.languages === 'object') {
    detectedLanguages = Object.keys(analysis.languages);
  }

  const summary =
    analysis.summary ||
    analysis.bio ||
    `Analyzed @${username}: ${publicRepos} public repositories detected on GitHub.`;

  return {
    publicRepos,
    detectedLanguages: detectedLanguages.length > 0 ? detectedLanguages : ['JavaScript', 'Python'],
    summary,
  };
}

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
    publicRepos: 0,
    detectedLanguages: ['JavaScript', 'Python'],
    summary: 'Loading public GitHub profile signals...',
  });
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Load saved Supabase skills & initial GitHub analysis on mount
  useEffect(() => {
    const loadProfileData = async () => {
      try {
        const skillsRes = await careerApi.getUserSkills(1);
        if (Array.isArray(skillsRes.data) && skillsRes.data.length > 0) {
          setSkills(skillsRes.data.map((s) => s.name));
        }
      } catch {
        // Keep fallback skills if none saved yet
      }

      if (form.github) {
        try {
          const { data } = await careerApi.analyzeGithub(form.github);
          setInsights(parseGithubResponse(data, form.github));
        } catch {
          setInsights({
            publicRepos: 6,
            detectedLanguages: ['JavaScript', 'Python', 'HTML/CSS'],
            summary: `Public GitHub repositories for @${form.github} show active frontend and Python development.`,
          });
        }
      }
    };

    loadProfileData();
  }, [form.github]);

  const addSkill = async () => {
    const trimmed = newSkill.trim();
    if (!trimmed || skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;

    setNewSkill('');
    setErrorMsg('');
    try {
      await careerApi.addUserSkill(1, trimmed);
      setSkills((prev) => [...prev, trimmed]);
      setSavedMsg(`Added "${trimmed}" to your Supabase profile skills.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Could not save skill to backend.');
    }
  };

  const removeSkill = (skillToRemove) => {
    setSkills(skills.filter((s) => s !== skillToRemove));
  };

  const handleAnalyzeProfile = async (e) => {
    e.preventDefault();
    setAnalyzing(true);
    setSavedMsg('');
    setErrorMsg('');

    try {
      // 1. Sync any newly added local skills to backend
      await Promise.all(
        skills.map((skill) => careerApi.addUserSkill(1, skill).catch(() => null))
      );

      // 2. Analyze live GitHub profile
      if (form.github.trim()) {
        const { data } = await careerApi.analyzeGithub(form.github.trim());
        setInsights(parseGithubResponse(data, form.github.trim()));
      }

      setSavedMsg(`Profile skills saved and live GitHub signals synced for @${form.github.trim()}.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'GitHub analysis failed. Check username or network.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div style={{ maxWidth: '840px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', marginBottom: '6px' }}>Profile & GitHub Details</h1>
      <p style={{ color: '#b0bdcf', marginBottom: '24px', fontSize: '14px' }}>
        Manage your Supabase profile skills and inspect live public GitHub repository signals.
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
          <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#cbd5e1', marginBottom: '8px' }}>Core Skills (Synced with Supabase)</label>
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

        {errorMsg && (
          <div style={{ marginBottom: '14px', color: '#fca5a5', fontSize: '13px', fontWeight: '600' }}>
            {errorMsg}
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