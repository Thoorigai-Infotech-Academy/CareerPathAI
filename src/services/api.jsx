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
  getCurrentUser: () => api.get('/api/users/me'),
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