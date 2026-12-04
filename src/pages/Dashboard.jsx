import { Link } from 'react-router-dom';
import { FileCheck2, Briefcase, Target, ClipboardList, ArrowRight, Sparkles } from 'lucide-react';

const DASHBOARD_DATA = {
  candidateName: 'Krishna',
  skillsCount: 6,
  priorityGaps: ['TypeScript', 'SQL'],
  missingCount: 3,
  applicationsCount: 1,
  jobs: [
    { id: 'job-1', title: 'Frontend React Developer', company: 'Zoho Corp', location: 'Chennai, India', matchScore: 86 },
    { id: 'job-2', title: 'Junior Full-Stack Engineer', company: 'Freshworks', location: 'Chennai, India', matchScore: 79 },
  ],
  skillBars: [
    { name: 'React & Frontend', pct: 88 },
    { name: 'Python & FastAPI', pct: 82 },
    { name: 'Git & API Integration', pct: 90 },
    { name: 'SQL & TypeScript', pct: 45 },
  ],
};

export default function Dashboard({ user }) {
  const topMatch = DASHBOARD_DATA.jobs[0].matchScore;

  const stats = [
    { title: 'Resume Status', value: 'Parsed', sub: `${DASHBOARD_DATA.skillsCount} skills extracted`, color: '#67e8f9', icon: FileCheck2, to: '/analysis' },
    { title: 'Job Matches', value: `${DASHBOARD_DATA.jobs.length} Roles`, sub: `Top match: ${topMatch}%`, color: '#a5b4fc', icon: Briefcase, to: '/jobs' },
    { title: 'Skill Gaps', value: `${DASHBOARD_DATA.missingCount} Missing`, sub: DASHBOARD_DATA.priorityGaps.join(', '), color: '#f9a8d4', icon: Target, to: '/learning' },
    { title: 'Applications', value: `${DASHBOARD_DATA.applicationsCount} Tracked`, sub: 'Active status tracker', color: '#6ee7b7', icon: ClipboardList, to: '/applications' },
  ];

  return (
    <div style={{ maxWidth: '1080px' }}>
      <div style={{ marginBottom: '26px' }}>
        <h1 style={{ fontSize: '26px', fontWeight: '700', color: '#f8fafc', marginBottom: '6px' }}>
          Welcome back, {user?.name || DASHBOARD_DATA.candidateName}
        </h1>
        <p style={{ color: '#b0bdcf', fontSize: '14px' }}>
          AI-powered resume intelligence, skill gap telemetry, and ranked job matches.
        </p>
      </div>

      {/* Top 4 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {stats.map(({ title, value, sub, color, icon: Icon, to }) => (
          <Link key={title} to={to} className="ai-card" style={{ textDecoration: 'none', padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: '#b0bdcf' }}>{title}</span>
              <Icon size={18} color={color} />
            </div>
            <div style={{ fontSize: '24px', fontWeight: '700', color }}>{value}</div>
            <div style={{ fontSize: '12px', color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>{sub}</span>
              <ArrowRight size={13} color={color} />
            </div>
          </Link>
        ))}
      </div>

      {/* Middle Visual Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '18px' }}>
        {/* Radial Resume Match Ring */}
        <div className="ai-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: '100%', fontSize: '15px', fontWeight: '700', color: '#f8fafc', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} color="#67e8f9" /> Resume Skill Match
          </div>
          <div
            style={{
              width: '156px',
              height: '156px',
              borderRadius: '50%',
              background: `conic-gradient(#67e8f9 0% ${topMatch * 0.55}%, #6366f1 ${topMatch * 0.55}% ${topMatch}%, rgba(30,41,59,0.8) ${topMatch}% 100%)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 28px rgba(34, 211, 238, 0.25)',
            }}
          >
            <div style={{ width: '124px', height: '124px', borderRadius: '50%', background: '#0b1120', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: '30px', fontWeight: '800', color: '#f8fafc' }}>{topMatch}%</span>
              <span style={{ fontSize: '11px', color: '#67e8f9', fontWeight: '600' }}>TOP MATCH</span>
            </div>
          </div>
        </div>

        {/* Glowing Skill Gap Progress Bars */}
        <div className="ai-card" style={{ padding: '24px' }}>
          <div style={{ fontSize: '15px', fontWeight: '700', color: '#f8fafc', marginBottom: '16px' }}>
            Skill Readiness Breakdown
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {DASHBOARD_DATA.skillBars.map((bar) => (
              <div key={bar.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                  <span style={{ color: '#cbd5e1' }}>{bar.name}</span>
                  <span style={{ color: '#67e8f9', fontWeight: '700' }}>{bar.pct}%</span>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'rgba(30, 41, 59, 0.9)', borderRadius: '999px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${bar.pct}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #6366f1, #67e8f9)',
                      borderRadius: '999px',
                      boxShadow: '0 0 10px rgba(34, 211, 238, 0.45)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Ranked Job Matches */}
        <div className="ai-card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <span style={{ fontSize: '15px', fontWeight: '700', color: '#f8fafc' }}>Top Job Matches</span>
            <Link to="/jobs" style={{ fontSize: '12px', color: '#67e8f9', textDecoration: 'none', fontWeight: '600' }}>View all →</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {DASHBOARD_DATA.jobs.map((job) => (
              <div key={job.id} style={{ background: 'rgba(15, 23, 42, 0.9)', border: '1px solid rgba(99, 102, 241, 0.22)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <span style={{ fontWeight: '700', fontSize: '14px', color: '#f8fafc' }}>{job.title}</span>
                  <span style={{ background: 'rgba(34, 211, 238, 0.15)', color: '#67e8f9', padding: '3px 9px', borderRadius: '999px', fontSize: '12px', fontWeight: '700' }}>
                    {job.matchScore}%
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#b0bdcf' }}>{job.company} · {job.location}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}