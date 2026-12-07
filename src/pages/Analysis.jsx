import { useState, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Edit3, Save, Sparkles, RefreshCw } from 'lucide-react';
import { careerApi, getCurrentUserId } from '../services/api';

const EMPTY_CANDIDATE = {
  name: '',
  education: [],
  experience: [],
  projects: [],
  certifications: [],
  skills: [],
};

const EMPTY_ANALYSIS = {
  strengths: [],
  missingInfo: [],
  roleCategories: [],
};

export default function Analysis() {
  const [resumeId, setResumeId] = useState('');
  const [candidate, setCandidate] = useState(EMPTY_CANDIDATE);
  const [analysis, setAnalysis] = useState(EMPTY_ANALYSIS);
  const [editing, setEditing] = useState(false);
  const [skillsText, setSkillsText] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [loading, setLoading] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [error, setError] = useState('');

  // Map backend parsed_data & ai_analysis into UI state
  const applyBackendData = (parsed = {}, aiData = null) => {
    const structured = aiData?.structured_resume || parsed;
    const mainSection = aiData?.main_section;

    const skills = Array.isArray(structured?.skills)
      ? structured.skills
      : Array.isArray(parsed?.skills) ? parsed.skills : [];
    const rawProjects = structured?.projects || parsed?.projects;
    const projects = Array.isArray(rawProjects)
      ? rawProjects.map((p) => (typeof p === 'string' ? p : p.title || p.name || JSON.stringify(p)))
      : [];

    const rawEdu = structured?.education || parsed?.education;
    const education = Array.isArray(rawEdu)
      ? rawEdu.map((e) =>
          typeof e === 'string'
            ? { degree: e, institution: '', year: '' }
            : { degree: e.degree || e.qualification || '', institution: e.institution || e.college || '', year: e.year || e.graduation_year || '' }
        )
      : [];

    const rawExp = structured?.experience || parsed?.experience;
    const experience = Array.isArray(rawExp)
      ? rawExp.map((x) =>
          typeof x === 'string'
            ? { role: x, company: '', duration: '' }
            : { role: x.role || x.title || '', company: x.company || x.organization || '', duration: x.duration || x.years || '' }
        )
      : [];

    const rawCertifications = structured?.certifications || parsed?.certifications;
    const certifications = Array.isArray(rawCertifications)
      ? rawCertifications
      : rawCertifications ? [String(rawCertifications)] : [];

    setCandidate({
      name: mainSection?.candidate_name || structured?.name || '',
      education,
      experience,
      projects,
      certifications,
      skills,
    });

    setSkillsText(skills.join(', '));
    setProjectsText(projects.join(', '));

    setAnalysis({
      strengths: Array.isArray(mainSection?.important_features) ? mainSection.important_features : [],
      missingInfo: Array.isArray(mainSection?.missed_in_resume) ? mainSection.missed_in_resume : [],
      roleCategories: mainSection?.target_role ? [mainSection.target_role] : [],
    });
  };

  useEffect(() => {
    const loadResumeData = async () => {
      setLoading(true);
      setError('');
      setResumeId('');
      setCandidate(EMPTY_CANDIDATE);
      setAnalysis(EMPTY_ANALYSIS);

      const userId = getCurrentUserId();
      if (!userId) {
        setError('Sign in to view resume analysis.');
        setLoading(false);
        return;
      }

      try {
        const listRes = await careerApi.getUserResumes(userId);
        const resumes = listRes.data?.resumes || [];
        if (!resumes.length) {
          setError('No resume uploaded yet. Upload a resume to see your analysis.');
          return;
        }

        const activeId = resumes[resumes.length - 1].resume_id;
        setResumeId(activeId);
        const res = await careerApi.getResumeAnalysis(activeId);
        const parsed = res.data?.analysis || {};
        applyBackendData(parsed, parsed.ai_analysis || null);
      } catch (err) {
        setError(err.response?.data?.detail || 'Could not fetch saved resume analysis.');
      } finally {
        setLoading(false);
      }
    };

    loadResumeData();
  }, []);

  const handleRunGeminiAI = async () => {
    if (!resumeId) {
      setError('No uploaded resume found. Please upload a resume first.');
      return;
    }
    setRunningAi(true);
    setError('');
    try {
      const { data } = await careerApi.analyzeResumeWithAI(resumeId);
      if (data?.ai_analysis) {
        applyBackendData({}, data.ai_analysis);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Gemini AI analysis failed. Check GEMINI_API_KEY in backend/.env.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleSaveCorrections = async () => {
    const updatedCandidate = {
      ...candidate,
      skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
      projects: projectsText.split(',').map((p) => p.trim()).filter(Boolean),
    };
    setCandidate(updatedCandidate);
    setEditing(false);

    if (resumeId) {
      await handleRunGeminiAI();
    }
  };

  return (
    <div style={{ maxWidth: '960px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '700', marginBottom: '4px' }}>Resume Analysis</h1>
          <p style={{ color: '#b0bdcf', fontSize: '14px' }}>
            {loading ? 'Loading extracted resume data...' : `Review extracted resume details${resumeId ? ` (Resume #${resumeId})` : ''} and run Gemini AI analysis.`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleRunGeminiAI} disabled={runningAi} className="ai-btn-primary">
            <RefreshCw size={15} /> {runningAi ? 'Running Gemini AI...' : 'Run Gemini AI Analysis'}
          </button>

          {!editing ? (
            <button type="button" onClick={() => setEditing(true)} className="ai-btn-secondary">
              <Edit3 size={15} /> Correct Extracted Details
            </button>
          ) : (
            <button type="button" onClick={handleSaveCorrections} className="ai-btn-primary">
              <Save size={15} /> Save & Re-Analyze
            </button>
          )}
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: '18px', padding: '12px 14px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '10px', color: '#fca5a5', fontSize: '13px' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '22px' }}>
        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#67e8f9', marginBottom: '10px' }}>Education</h3>
          {candidate.education.length ? candidate.education.map((edu, idx) => (
            <div key={idx} style={{ fontSize: '14px', color: '#f1f5f9', marginBottom: '6px' }}>
              <strong>{edu.degree}</strong>
              {(edu.institution || edu.year) && (
                <div style={{ color: '#b0bdcf', fontSize: '13px' }}>
                  {[edu.institution, edu.year].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          )) : <div style={{ fontSize: '13px', color: '#94a3b8' }}>No education details found.</div>}
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#a5b4fc', marginBottom: '10px' }}>Experience & Certifications</h3>
          {candidate.experience.length ? candidate.experience.map((exp, idx) => (
            <div key={idx} style={{ fontSize: '14px', color: '#f1f5f9', marginBottom: '8px' }}>
              <strong>{exp.role}</strong> {exp.company && `— ${exp.company}`} {exp.duration && `(${exp.duration})`}
            </div>
          )) : <div style={{ fontSize: '13px', color: '#94a3b8' }}>No experience details found.</div>}
          <div style={{ fontSize: '13px', color: '#b0bdcf' }}>
            Certifications: {candidate.certifications.length ? candidate.certifications.join(', ') : 'None found.'}
          </div>
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#67e8f9', marginBottom: '10px' }}>Projects</h3>
          {editing ? (
            <textarea rows={3} value={projectsText} onChange={(e) => setProjectsText(e.target.value)} className="ai-input" />
          ) : (
            <ul style={{ paddingLeft: '18px', fontSize: '14px', color: '#cbd5e1' }}>
              {candidate.projects.length
                ? candidate.projects.map((proj, i) => <li key={i} style={{ marginBottom: '4px' }}>{proj}</li>)
                : <li>No projects found.</li>}
            </ul>
          )}
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#a5b4fc', marginBottom: '10px' }}>Extracted Skills</h3>
          {editing ? (
            <textarea rows={3} value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className="ai-input" />
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {candidate.skills.length ? candidate.skills.map((skill, i) => (
                <span key={i} style={{ background: 'rgba(34, 211, 238, 0.14)', border: '1px solid rgba(34, 211, 238, 0.35)', color: '#67e8f9', padding: '4px 10px', borderRadius: '999px', fontSize: '13px', fontWeight: '600' }}>
                  {skill}
                </span>
              )) : <span style={{ fontSize: '13px', color: '#94a3b8' }}>No skills found.</span>}
            </div>
          )}
        </div>
      </div>

      <div className="ai-card" style={{ padding: '22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <Sparkles size={18} color="#67e8f9" />
          <h2 style={{ fontSize: '17px', fontWeight: '700', color: '#f8fafc' }}>
            AI Profile Assessment {runningAi && '(Analyzing with Gemini...)'}
          </h2>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
          <div style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontWeight: '700', color: '#6ee7b7', fontSize: '14px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={16} /> Strengths
            </div>
            <ul style={{ paddingLeft: '18px', fontSize: '13px', color: '#d1fae5' }}>
              {analysis.strengths.length
                ? analysis.strengths.map((item, i) => <li key={i} style={{ marginBottom: '4px' }}>{item}</li>)
                : <li>No assessment data available yet.</li>}
            </ul>
          </div>

          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontWeight: '700', color: '#fbbf24', fontSize: '14px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={16} /> Missing Information
            </div>
            <ul style={{ paddingLeft: '18px', fontSize: '13px', color: '#fef3c7' }}>
              {analysis.missingInfo.length
                ? analysis.missingInfo.map((item, i) => <li key={i} style={{ marginBottom: '4px' }}>{item}</li>)
                : <li>No assessment data available yet.</li>}
            </ul>
          </div>

          <div style={{ background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.35)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontWeight: '700', color: '#a5b4fc', fontSize: '14px', marginBottom: '8px' }}>
              Suggested Role Categories
            </div>
            <ul style={{ paddingLeft: '18px', fontSize: '13px', color: '#e0e7ff' }}>
              {analysis.roleCategories.length
                ? analysis.roleCategories.map((role, i) => <li key={i} style={{ marginBottom: '4px' }}>{role}</li>)
                : <li>No role suggestions available yet.</li>}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}