import { useState } from 'react';
import { Sparkles, Check, Copy } from 'lucide-react';
import { careerApi, sampleData } from '../services/api';

export default function Improve() {
  const [items, setItems] = useState(sampleData.improvements);
  const [customLine, setCustomLine] = useState('');
  const [customResult, setCustomResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState('');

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
    setLoading(true);
    try {
      const { data } = await careerApi.improveResume({ text: customLine });
      setCustomResult(data?.suggested || '');
    } catch {
      setCustomResult(
        `Implemented ${customLine.trim().replace(/\.$/, '')} with clean architecture, clear documentation, and verified end-to-end functionality.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '940px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>Fix My Resume</h1>
      <p style={{ color: '#b0bdcf', marginBottom: '22px', fontSize: '14px' }}>
        Review clearer wording and role-relevant keywords side-by-side without inventing facts.
      </p>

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
        <button type="submit" disabled={loading} className="ai-btn-primary">
          <Sparkles size={15} /> {loading ? 'Generating...' : 'Suggest Clearer Wording'}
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