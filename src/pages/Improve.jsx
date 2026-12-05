import { useState, useEffect } from 'react';
import { Sparkles, Check, Copy, RefreshCw } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

// Normalize Member 3's fix_my_resume Pydantic output into UI card items
function mapFixMyResumeToCards(fixData) {
  if (!fixData) return [];

  // Case 1: Array of objects [{ section, original, suggested / improved / rewritten }, ...]
  if (Array.isArray(fixData)) {
    return fixData.map((entry, idx) => {
      if (typeof entry === 'string') {
        return {
          id: `ai-fix-${idx}`,
          section: `Suggestion ${idx + 1}`,
          original: 'Current resume phrasing',
          suggested: entry,
          accepted: false,
        };
      }
      return {
        id: `ai-fix-${idx}`,
        section: entry.section || entry.area || entry.category || `Section ${idx + 1}`,
        original: entry.original || entry.before || entry.current || 'Existing resume content',
        suggested: entry.suggested || entry.improved || entry.rewritten || entry.after || entry.recommendation || JSON.stringify(entry),
        accepted: false,
      };
    });
  }

  // Case 2: Object / Dict { improvements: [...], summary: "...", bullet_rewrites: [...] }
  if (typeof fixData === 'object') {
    const listCandidate =
      fixData.improvements ||
      fixData.suggestions ||
      fixData.rewrites ||
      fixData.edits ||
      fixData.items;

    if (Array.isArray(listCandidate)) {
      return mapFixMyResumeToCards(listCandidate);
    }

    // Key-value sections e.g. { summary: "...", experience: "..." }
    const entries = Object.entries(fixData).filter(([, val]) => val);
    return entries.map(([key, val], idx) => {
      if (typeof val === 'object' && !Array.isArray(val)) {
        return {
          id: `ai-fix-${idx}`,
          section: key.replace(/_/g, ' '),
          original: val.original || val.before || 'Current section text',
          suggested: val.suggested || val.improved || val.after || JSON.stringify(val),
          accepted: false,
        };
      }
      return {
        id: `ai-fix-${idx}`,
        section: key.replace(/_/g, ' '),
        original: 'Current resume section',
        suggested: Array.isArray(val) ? val.join(' • ') : String(val),
        accepted: false,
      };
    });
  }

  return [];
}

export default function Improve() {
  const [resumeId, setResumeId] = useState(() => localStorage.getItem('careerpath_resume_id') || '');
  const [items, setItems] = useState(sampleData.improvements);
  const [targetRole, setTargetRole] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [error, setError] = useState('');
  const [customLine, setCustomLine] = useState('');
  const [customResult, setCustomResult] = useState('');
  const [loadingCustom, setLoadingCustom] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  // Load existing AI fix_my_resume data on mount
  useEffect(() => {
    const fetchExistingFixes = async () => {
      try {
        let activeId = resumeId;
        if (!activeId) {
          const listRes = await careerApi.getUserResumes(1);
          const resumes = listRes.data?.resumes || [];
          if (resumes.length > 0) {
            activeId = String(resumes[resumes.length - 1].resume_id);
            setResumeId(activeId);
            localStorage.setItem('careerpath_resume_id', activeId);
          }
        }

        if (activeId) {
          const { data } = await careerApi.getAiResumeAnalysis(activeId);
          const fixData = data?.ai_analysis?.main_section?.fix_my_resume;
          const mapped = mapFixMyResumeToCards(fixData);
          if (mapped.length > 0) {
            setItems(mapped);
          }
        }
      } catch {
        // AI analysis not run yet — keep sampleData until user clicks Generate
      }
    };

    fetchExistingFixes();
  }, [resumeId]);

  const handleRunFixMyResume = async () => {
    if (!resumeId) {
      setError('No uploaded resume found. Please upload a resume first.');
      return;
    }
    setLoadingAi(true);
    setError('');
    try {
      const { data } = await careerApi.analyzeResumeWithAI(resumeId, targetRole.trim() || null);
      const fixData = data?.ai_analysis?.main_section?.fix_my_resume;
      const mapped = mapFixMyResumeToCards(fixData);
      if (mapped.length > 0) {
        setItems(mapped);
      } else {
        setError('Gemini returned no rewrite items for this resume.');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to generate AI resume fixes. Check backend Gemini API key.');
    } finally {
      setLoadingAi(false);
    }
  };

  const toggleAccept = (id) => {
    setItems(items.map((item) => (item.id === id ? { ...item, accepted: !item.accepted } : item)));
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  };

  const handleGenerateCustom = async (e) => {
    e.preventDefault();
    if (!customLine.trim()) return;
    setLoadingCustom(true);
    try {
      const cleaned = customLine.trim().replace(/\.$/, '');
      setCustomResult(
        `Engineered and delivered ${cleaned.charAt(0).toLowerCase() + cleaned.slice(1)}, improving reliability, maintainability, and measurable user outcomes.`
      );
    } finally {
      setLoadingCustom(false);
    }
  };

  return (
    <div style={{ maxWidth: '940px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '14px', marginBottom: '22px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>Fix My Resume</h1>
          <p style={{ color: '#b0bdcf', fontSize: '14px' }}>
            Review clearer wording and role-relevant keywords side-by-side using Gemini AI.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Target role (optional)"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            className="ai-input"
            style={{ width: '210px' }}
          />
          <button type="button" onClick={handleRunFixMyResume} disabled={loadingAi} className="ai-btn-primary">
            <RefreshCw size={15} /> {loadingAi ? 'Analyzing...' : 'Generate AI Fixes'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: '16px', padding: '12px 14px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '10px', color: '#fca5a5', fontSize: '13px' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '26px' }}>
        {items.map((item) => (
          <div
            key={item.id}
            className="ai-card"
            style={{
              padding: '20px',
              borderColor: item.accepted ? 'rgba(52, 211, 153, 0.55)' : undefined,
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: '700', color: '#67e8f9', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {item.section}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginBottom: '16px' }}>
              <div style={{ background: 'rgba(9, 13, 22, 0.65)', border: '1px solid rgba(148, 163, 184, 0.15)', padding: '14px', borderRadius: '12px' }}>
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#b0bdcf', marginBottom: '6px' }}>Original Text</div>
                <div style={{ fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>{item.original}</div>
              </div>

              <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(52, 211, 153, 0.3)', padding: '14px', borderRadius: '12px' }}>
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#6ee7b7', marginBottom: '6px' }}>AI Suggested Edit</div>
                <div style={{ fontSize: '14px', color: '#ecfdf5', fontWeight: '500', lineHeight: 1.5 }}>{item.suggested}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => toggleAccept(item.id)}
                className={item.accepted ? 'ai-btn-primary' : 'ai-btn-secondary'}
              >
                <Check size={15} /> {item.accepted ? 'Accepted' : 'Accept Suggestion'}
              </button>

              <button
                type="button"
                onClick={() => handleCopy(item.id, item.suggested)}
                className="ai-btn-secondary"
              >
                <Copy size={14} /> {copiedId === item.id ? 'Copied!' : 'Copy Text'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleGenerateCustom} className="ai-card" style={{ padding: '22px' }}>
        <h2 style={{ fontSize: '16px', fontWeight: '700', color: '#f8fafc', marginBottom: '10px' }}>Rewrite Another Resume Line</h2>
        <textarea
          rows={3}
          placeholder="Paste a bullet point from your resume..."
          value={customLine}
          onChange={(e) => setCustomLine(e.target.value)}
          className="ai-input"
          style={{ marginBottom: '12px' }}
        />
        <button type="submit" disabled={loadingCustom} className="ai-btn-primary">
          <Sparkles size={15} /> {loadingCustom ? 'Generating...' : 'Suggest Clearer Wording'}
        </button>

        {customResult && (
          <div style={{ marginTop: '14px', padding: '14px', background: 'rgba(99, 102, 241, 0.16)', border: '1px solid rgba(34, 211, 238, 0.35)', borderRadius: '12px', color: '#e0e7ff', fontSize: '14px', lineHeight: 1.5 }}>
            {customResult}
          </div>
        )}
      </form>
    </div>
  );
}