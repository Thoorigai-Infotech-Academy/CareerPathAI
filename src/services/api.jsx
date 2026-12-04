import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Exact 9 endpoints from CareerPath AI Four-Member Guide
export const careerApi = {
  uploadResume: (formData) =>
    api.post('/api/resumes/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  analyzeResume: (payload) => api.post('/api/resumes/analyze', payload),
  getJobs: (params) => api.get('/api/jobs', { params }),
  matchJobs: (payload) => api.post('/api/jobs/match', payload),
  analyzeProfile: (payload) => api.post('/api/profiles/analyze', payload),
  improveResume: (payload) => api.post('/api/resumes/improve', payload),
  getSkillGaps: (params) => api.get('/api/skills/gaps', { params }),
  getLearningPlan: (payload) => api.post('/api/learning/plan', payload),
  saveApplication: (payload) => api.post('/api/applications', payload),
};

// Sample dataset per PDF Step 2 ("Prepare sample data")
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