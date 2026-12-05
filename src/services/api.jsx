import axios from 'axios';

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const API_BASE_URL = configuredApiUrl || (import.meta.env.DEV ? 'http://localhost:8000' : '');

if (import.meta.env.PROD && !configuredApiUrl) {
  console.error('VITE_API_URL must point to the deployed API in production.');
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && error.config?.url !== '/api/users/google') {
      localStorage.removeItem('careerpath_session_active');
      localStorage.removeItem('careerpath_user');
      window.dispatchEvent(new Event('careerpath:unauthorized'));
    }
    return Promise.reject(error);
  },
);

export const getCurrentUserId = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('careerpath_user') || '{}');
    return saved.id || null;
  } catch {
    return null;
  }
};

const currentUserId = () => {
  const userId = getCurrentUserId();
  if (!userId) throw new Error('Sign in before making this request.');
  return userId;
};

export const careerApi = {
  // 1. Users & Skills (users.py & user_skills.py)
  googleSignIn: (idToken) => api.post('/api/users/google', { id_token: idToken }),
  logout: () => api.post('/api/users/logout'),
  getUserSkills: () => api.get(`/api/users/${currentUserId()}/skills`),
  addUserSkill: (userIdOrSkill, maybeSkillName) => {
    const skillName = maybeSkillName !== undefined ? maybeSkillName : userIdOrSkill;
    return api.post(`/api/users/${currentUserId()}/skills`, { skill_name: skillName });
  },

  // 2. Resume Upload & Parsing (resumes.py)
  createResumeUploadUrl: (payload) => api.post('/api/resumes/upload-url', payload),
  completeResumeUpload: (payload) => api.post('/api/resumes/complete-upload', payload),
  uploadResume: (formData) => {
    return api.post('/api/resumes/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  getUserResumes: () => api.get(`/api/resumes/user/${currentUserId()}`),
  analyzeResume: (resumeId) => api.get(`/api/resumes/${resumeId}/analyze`),
  getResumeAnalysis: (resumeId) => api.get(`/api/resumes/${resumeId}/analysis`),
  saveResumeSkills: (resumeId) => api.post(`/api/resumes/${resumeId}/save-skills`),

  // 3. Gemini AI Resume Analysis & Fix My Resume (ai_resume.py & resume_analysis.py)
  analyzeResumeWithAI: (resumeId, targetRole = null) =>
    api.post(`/api/ai-resume/${resumeId}/analyze`, null, {
      params: targetRole ? { target_role: targetRole } : {},
    }),
  getAiResumeAnalysis: (resumeId) => api.get(`/api/ai-resume/${resumeId}/analysis`),
  compareResumeWithJob: (resumeId, jobId) =>
    api.get(`/api/resume-analysis/${resumeId}/${jobId}`),

  // 4. Jobs & Matching (jobs.py & job_matching.py)
  getJobs: (params) => api.get('/api/jobs/', { params }),
  createJob: (payload) => api.post('/api/jobs/', payload),
  addJobSkill: (jobId, skillName) =>
    api.post(`/api/jobs/${jobId}/skills`, { skill_name: skillName }),
  matchJob: (userId, jobId) => {
    const resolvedJobId = jobId !== undefined ? jobId : userId;
    return api.get(`/api/matching/${currentUserId()}/${resolvedJobId}`);
  },

  // 5. Skill Gap & Learning Recommendations (skill_gap.py & learning_recommendations.py)
  getSkillGap: (userId, jobId) => {
    const resolvedJobId = jobId !== undefined ? jobId : userId;
    return api.get(`/api/skill-gap/${currentUserId()}/${resolvedJobId}`);
  },
  getLearningRecommendations: (userId, jobId) => {
    const resolvedJobId = jobId !== undefined ? jobId : userId;
    return api.get(`/api/learning/${currentUserId()}/${resolvedJobId}`);
  },

  // 6. Application Tracking (applications.py)
  getUserApplications: () => api.get(`/api/applications/user/${currentUserId()}`),
  saveApplication: (userId, jobId, notes = '') => {
    const resolvedUserId = currentUserId();
    const resolvedJobId = typeof jobId === 'number' ? jobId : userId;
    const resolvedNotes = typeof jobId === 'number' ? notes : jobId || '';
    return api.post(`/api/applications/${resolvedUserId}/${resolvedJobId}`, {
      notes: resolvedNotes,
    });
  },
  updateApplicationStatus: (applicationId, status) =>
    api.patch(`/api/applications/${applicationId}/status`, { status }),

  // 7. GitHub Profile Analyzer (github.py)
  analyzeGithub: (username) => api.get(`/api/github/${encodeURIComponent(username)}`),
};

export const sampleData = {
  candidate: {
    name: 'Krishna',
    email: 'krishna@gmail.com',
    linkedin: 'linkedin.com/in/krishna-dev',
    github: 'smile18krishna-creator',
    education: [{ degree: 'B.Tech Information Technology', institution: 'Anna University', year: '2026' }],
    experience: [{ role: 'Frontend Developer Intern', company: 'Squad Project', duration: '2026' }],
    projects: ['CareerPath AI Web App', 'FastAPI Gemini Tool Calling Service', 'RAG PDF Search Pipeline'],
    certifications: ['Python & Generative AI Foundations'],
    skills: ['React', 'JavaScript', 'Vite', 'Python', 'FastAPI', 'Git'],
  },
  analysis: {
    strengths: ['Hands-on React + Python full-stack project experience', 'Familiar with REST APIs and Git workflows'],
    missingInfo: ['Quantified project impact metrics', 'Deployment / live demo URLs'],
    roleCategories: ['Frontend Developer (React)', 'Junior Full-Stack Developer', 'Python Backend Trainee'],
  },
  jobs: [
    {
      id: 'job-1',
      title: 'Frontend React Developer',
      company: 'Zoho Corp',
      location: 'Chennai, India',
      workMode: 'On-site',
      source: 'Official Careers Feed',
      date: '2026-12-01',
      applyUrl: 'https://careers.zohocorp.com',
      matchScore: 86,
      matchedSkills: ['React', 'JavaScript', 'Git'],
      missingSkills: ['TypeScript'],
      reasons: ['Matches 3 of 4 core frontend skills', 'Strong React SPA project background'],
    },
    {
      id: 'job-2',
      title: 'Junior Full-Stack Engineer',
      company: 'Freshworks',
      location: 'Chennai, India',
      workMode: 'Hybrid',
      source: 'Permitted Job Board',
      date: '2026-12-02',
      applyUrl: 'https://www.freshworks.com/company/careers/',
      matchScore: 79,
      matchedSkills: ['React', 'Python', 'FastAPI'],
      missingSkills: ['SQL', 'Docker'],
      reasons: ['Matches both React frontend and Python FastAPI skills', 'Missing containerization & SQL'],
    },
  ],
  improvements: [
    {
      id: 'imp-1',
      section: 'Projects',
      original: 'Built frontend pages in React and connected with backend APIs.',
      suggested: 'Developed modular React pages integrated with FastAPI REST endpoints for resume parsing and job matching.',
      accepted: false,
    },
    {
      id: 'imp-2',
      section: 'Skills & Tools',
      original: 'Used Git for team project.',
      suggested: 'Collaborated in a 4-member Agile workflow using Git branches and pull requests for continuous integration.',
      accepted: false,
    },
  ],
  skillGaps: {
    presentSkills: ['React', 'JavaScript', 'Python', 'FastAPI', 'Git'],
    missingSkills: ['TypeScript', 'SQL', 'Docker'],
    priorityGaps: ['TypeScript', 'SQL'],
  },
  learningPlan: [
    {
      skill: 'TypeScript',
      priority: 'High',
      resource: 'TypeScript Handbook (Official Docs)',
      steps: ['Learn basic types & interfaces', 'Convert 2 React components to .tsx', 'Type API request/response models'],
    },
    {
      skill: 'SQL',
      priority: 'High',
      resource: 'SQLite & PostgreSQL Essentials',
      steps: ['Practice SELECT, JOIN, and GROUP BY queries', 'Design candidate & jobs relational tables'],
    },
  ],
  applications: [
    {
      id: 'app-1',
      jobTitle: 'Frontend React Developer',
      company: 'Zoho Corp',
      applyUrl: 'https://careers.zohocorp.com',
      status: 'Saved',
      updatedAt: '2026-12-03',
    },
  ],
};