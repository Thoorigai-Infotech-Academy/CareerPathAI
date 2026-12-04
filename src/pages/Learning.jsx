import { useState } from 'react';
import { CheckCircle2, AlertCircle, BookOpen } from 'lucide-react';
import { sampleData } from '../services/api';

export default function Learning() {
  const { presentSkills, missingSkills, priorityGaps } = sampleData.skillGaps;
  const [plan] = useState(sampleData.learningPlan);

  return (
    <div style={{ maxWidth: '940px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
        Skill Gaps & Learning Plan
      </h1>
      <p style={{ color: '#b0bdcf', marginBottom: '22px', fontSize: '14px' }}>
        Compare your current skills against target job requirements and follow practical learning steps.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '26px' }}>
        <div className="ai-card" style={{ padding: '20px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#6ee7b7', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle2 size={17} /> Skills Already Present
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {presentSkills.map((s) => (
              <span key={s} style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(52, 211, 153, 0.35)', color: '#6ee7b7', padding: '5px 12px', borderRadius: '999px', fontSize: '13px', fontWeight: '600' }}>
                {s}
              </span>
            ))}
          </div>
        </div>

        <div className="ai-card" style={{ padding: '20px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#f9a8d4', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertCircle size={17} /> Missing & Priority Skills
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {missingSkills.map((s) => {
              const isPriority = priorityGaps.includes(s);
              return (
                <span
                  key={s}
                  style={{
                    background: isPriority ? 'rgba(244, 114, 182, 0.16)' : 'rgba(30, 41, 59, 0.8)',
                    color: isPriority ? '#f9a8d4' : '#cbd5e1',
                    border: isPriority ? '1px solid rgba(244, 114, 182, 0.45)' : '1px solid rgba(148, 163, 184, 0.25)',
                    padding: '5px 12px',
                    borderRadius: '999px',
                    fontSize: '13px',
                    fontWeight: '600',
                  }}
                >
                  {s} {isPriority && '(Priority)'}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#f8fafc', marginBottom: '14px' }}>
        Recommended Learning Steps
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {plan.map((item) => (
          <div key={item.skill} className="ai-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '700', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BookOpen size={17} color="#67e8f9" /> {item.skill}
              </span>
              <span style={{ background: 'rgba(99, 102, 241, 0.22)', border: '1px solid rgba(99, 102, 241, 0.45)', color: '#a5b4fc', padding: '4px 11px', borderRadius: '999px', fontSize: '12px', fontWeight: '700' }}>
                {item.priority} Priority
              </span>
            </div>
            <div style={{ fontSize: '13px', color: '#b0bdcf', marginBottom: '10px' }}>
              Resource: <strong style={{ color: '#67e8f9' }}>{item.resource}</strong>
            </div>
            <ol style={{ paddingLeft: '20px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.6 }}>
              {item.steps.map((step) => (
                <li key={step} style={{ marginBottom: '4px' }}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}