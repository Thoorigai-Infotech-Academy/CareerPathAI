import { useState, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Edit3, Save, Sparkles, RefreshCw } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

export default function Analysis() {
  const [resumeId, setResumeId] = useState(() => localStorage.getItem('careerpath_resume_id') || '');
  const [candidate, setCandidate] = useState(sampleData.candidate);
  const [analysis, setAnalysis] = useState(sampleData.analysis);
  const [editing, setEditing] = useState(false);
  const [skillsText, setSkillsText] = useState(sampleData.candidate.skills.join(', '));
  const [projectsText, setProjectsText] = useState(sampleData.candidate.projects.join(', '));
  const [loading, setLoading] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [error, setError] = useState('');

  // Map backend parsed_data & ai_analysis into UI state
  const applyBackendData = (parsed = {}, aiData = null) => {
    const structured = aiData?.structured_resume || parsed;
    const mainSection = aiData?.main_section;

    const skills = structured?.skills || parsed?.skills || sampleData.candidate.skills;
    const rawProjects = structured?.projects || parsed?.projects || sampleData.candidate.projects;
    const projects = Array.isArray(rawProjects)
      ? rawProjects.map((p) => (typeof p === 'string' ? p : p.title || p.name || JSON.stringify(p)))
      : sampleData.candidate.projects;

    const rawEdu = structured?.education || parsed?.education || sampleData.candidate.education;
    const education = Array.isArray(rawEdu)
      ? rawEdu.map((e) =>
          typeof e === 'string'
            ? { degree: e, institution: '', year: '' }
            : { degree: e.degree || e.qualification || 'Degree', institution: e.institution || e.college || '', year: e.year || e.graduation_year || '' }
        )
      : sampleData.candidate.education;

    const rawExp = structured?.experience || parsed?.experience || sampleData.candidate.experience;
    const experience = Array.isArray(rawExp)
      ? rawExp.map((x) =>
          typeof x === 'string'
            ? { role: x, company: '', duration: '' }
            : { role: x.role || x.title || 'Experience', company: x.company || x.organization || '', duration: x.duration || x.years || '' }
        )
      : sampleData.candidate.experience;

    const certifications = structured?.certifications || parsed?.certifications || sampleData.candidate.certifications;

    setCandidate((prev) => ({
      ...prev,
      name: mainSection?.candidate_name || structured?.name || prev.name,
      education,
      experience,
      projects,
      certifications: Array.isArray(certifications) ? certifications : [String(certifications)],
      skills,
    }));

    setSkillsText(skills.join(', '));
    setProjectsText(projects.join(', '));

    if (mainSection) {
      setAnalysis({
        strengths: mainSection.important_features?.length
          ? mainSection.important_features
          : sampleData.analysis.strengths,
        missingInfo: mainSection.missed_in_resume?.length
          ? mainSection.missed_in_resume
          : sampleData.analysis.missingInfo,
        roleCategories: mainSection.target_role
          ? [mainSection.target_role, ...sampleData.analysis.roleCategories.filter((r) => r !== mainSection.target_role)]
          : sampleData.analysis.roleCategories,
      });
    }
  };

  useEffect(() => {
    const loadResumeData = async () => {
      setLoading(true);
      setError('');
      try {
        let activeId = resumeId;
        if (!activeId) {
          const listRes = await careerApi.getUserResumes(1);
          const resumes = listRes.data?.resumes || [];
          if (resumes.length > 0) {
            activeId = resumes[resumes.length - 1].resume_id;
            setResumeId(activeId);
            localStorage.setItem('careerpath_resume_id', activeId);
          }
        }

        if (activeId) {
          const res = await careerApi.getResumeAnalysis(activeId);
          const parsed = res.data?.analysis || {};
          applyBackendData(parsed, parsed.ai_analysis || null);
        }
      } catch (err) {
        // Fallback to cached upload analysis if available
        const cached = localStorage.getItem('careerpath_resume_analysis');
        if (cached) {
          applyBackendData(JSON.parse(cached), null);
        } else {
          setError(err.response?.data?.detail || 'Could not fetch saved resume analysis.');
        }
      } finally {
        setLoading(false);
      }
    };

    loadResumeData();
  }, [resumeId]);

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
          {candidate.education.map((edu, idx) => (
            <div key={idx} style={{ fontSize: '14px', color: '#f1f5f9', marginBottom: '6px' }}>
              <strong>{edu.degree}</strong>
              {(edu.institution || edu.year) && (
                <div style={{ color: '#b0bdcf', fontSize: '13px' }}>
                  {[edu.institution, edu.year].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#a5b4fc', marginBottom: '10px' }}>Experience & Certifications</h3>
          {candidate.experience.map((exp, idx) => (
            <div key={idx} style={{ fontSize: '14px', color: '#f1f5f9', marginBottom: '8px' }}>
              <strong>{exp.role}</strong> {exp.company && `— ${exp.company}`} {exp.duration && `(${exp.duration})`}
            </div>
          ))}
          <div style={{ fontSize: '13px', color: '#b0bdcf' }}>Certifications: {candidate.certifications.join(', ')}</div>
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#67e8f9', marginBottom: '10px' }}>Projects</h3>
          {editing ? (
            <textarea rows={3} value={projectsText} onChange={(e) => setProjectsText(e.target.value)} className="ai-input" />
          ) : (
            <ul style={{ paddingLeft: '18px', fontSize: '14px', color: '#cbd5e1' }}>
              {candidate.projects.map((proj, i) => <li key={i} style={{ marginBottom: '4px' }}>{proj}</li>)}
            </ul>
          )}
        </div>

        <div className="ai-card" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#a5b4fc', marginBottom: '10px' }}>Extracted Skills</h3>
          {editing ? (
            <textarea rows={3} value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className="ai-input" />
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {candidate.skills.map((skill, i) => (
                <span key={i} style={{ background: 'rgba(34, 211, 238, 0.14)', border: '1px solid rgba(34, 211, 238, 0.35)', color: '#67e8f9', padding: '4px 10px', borderRadius: '999px', fontSize: '13px', fontWeight: '600' }}>
                  {skill}
                </span>
              ))}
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
              {analysis.strengths.map((item, i) => <li key={i} style={{ marginBottom: '4px' }}>{item}</li>)}
            </ul>
          </div>

          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontWeight: '700', color: '#fbbf24', fontSize: '14px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={16} /> Missing Information
            </div>
            <ul style={{ paddingLeft: '18px', fontSize: '13px', color: '#fef3c7' }}>
              {analysis.missingInfo.map((item, i) => <li key={i} style={{ marginBottom: '4px' }}>{item}</li>)}
            </ul>
          </div>

          <div style={{ background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.35)', borderRadius: '12px', padding: '14px' }}>
            <div style={{ fontWeight: '700', color: '#a5b4fc', fontSize: '14px', marginBottom: '8px' }}>
              Suggested Role Categories
            </div>
            <ul style={{ paddingLeft: '18px', fontSize: '13px', color: '#e0e7ff' }}>
              {analysis.roleCategories.map((role, i) => <li key={i} style={{ marginBottom: '4px' }}>{role}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}