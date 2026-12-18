import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, FileUp, CheckCircle2, AlertCircle, FileText } from 'lucide-react';
import BrandIcon from '../components/BrandIcon';
import {
  careerApi,
  getCurrentUserId,
  getStoredResumeMetadata,
  getUserCachedData,
  loadLatestResumeMetadata,
  setStoredResumeMetadata,
  setUserCachedData,
} from '../services/api';
import { supabaseStorage, SUPABASE_STORAGE_BUCKET } from '../services/supabase';

const RESUME_UPLOAD_STEPPER_CACHE_KEY = 'resumeUploadStepper';

export default function ResumeUpload() {
  const navigate = useNavigate();
  const userId = getCurrentUserId();
  const [currentResume, setCurrentResume] = useState(() => getStoredResumeMetadata(userId));
  const [parsedResumeData, setParsedResumeData] = useState(
    () => getUserCachedData(userId, 'resumeAnalysis')?.analysis || null,
  );
  const [cachedStepperState, setCachedStepperState] = useState(() => {
    const cached = getUserCachedData(userId, RESUME_UPLOAD_STEPPER_CACHE_KEY);
    return cached && cached.completed === true ? cached : null;
  });
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;

    loadLatestResumeMetadata(userId)
      .then((resume) => {
        if (active) setCurrentResume(resume);
      })
      .catch((metadataError) => {
        console.error('Could not load active resume metadata:', metadataError);
        if (active && !getStoredResumeMetadata(userId)) {
          setError('Could not load the current resume details from your account.');
        }
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const handleFileChange = (e) => {
    setError('');
    setSuccess(false);
    setProgress(0);
    setStatusText('');
    const selected = e.target.files?.[0];
    if (!selected) return;
    setCachedStepperState(null);
    setUserCachedData(userId, RESUME_UPLOAD_STEPPER_CACHE_KEY, null);

    if (!/\.(pdf|docx)$/i.test(selected.name)) {
      setFile(null);
      setError('Invalid file format. Please upload a PDF (.pdf) or Word (.docx) resume.');
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setFile(null);
      setError('File size exceeds 10 MB limit.');
      return;
    }
    setParsedResumeData(null);
    setFile(selected);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a PDF or DOCX resume file first.');
      return;
    }
    if (import.meta.env.PROD && !supabaseStorage) {
      setError('Production resume uploads require the Supabase public URL and publishable key.');
      return;
    }
    setUploading(true);
    setError('');
    setProgress(25);
    setStatusText(supabaseStorage ? 'Preparing secure upload...' : 'Uploading resume to server...');

    try {
      let uploadRes;
      if (supabaseStorage) {
        const intentRes = await careerApi.createResumeUploadUrl({
          filename: file.name,
          size: file.size,
        });
        const { path, token } = intentRes.data;
        const contentType = file.type || (file.name.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        const { error: storageError } = await supabaseStorage.storage
          .from(intentRes.data.bucket || SUPABASE_STORAGE_BUCKET)
          .uploadToSignedUrl(path, token, file, { contentType, upsert: false });
        if (storageError) throw new Error(storageError.message);

        setProgress(45);
        setStatusText('Verifying private storage upload...');
        uploadRes = await careerApi.completeResumeUpload({
          path,
          filename: file.name,
          size: file.size,
        });
      } else {
        const formData = new FormData();
        formData.append('file', file);
        uploadRes = await careerApi.uploadResume(formData);
      }

      const resumeId = uploadRes.data.resume_id;
      const newResume = {
        ...uploadRes.data,
        resume_id: resumeId,
        filename: uploadRes.data.filename || file.name,
      };
      setStoredResumeMetadata(userId, newResume);
      setCurrentResume(newResume);

      // 2. Parse resume & save extracted skills
      setProgress(65);
      setStatusText('Extracting skills and sections...');
      const analysisResponse = await careerApi.analyzeResume(resumeId);
      const parsedData = analysisResponse.data?.analysis;
      setParsedResumeData(parsedData && typeof parsedData === 'object' ? parsedData : null);

      setProgress(90);
      setStatusText('Saving skills to your profile...');
      await careerApi.saveResumeSkills(resumeId);
      setStoredResumeMetadata(userId, newResume);
      const completedStepperState = {
        completed: true,
        progress: 100,
        uploadedFileName: newResume.filename,
        steps: {
          resumeFileSelected: true,
          textExtracted: true,
          skillsScored: true,
          jobMatchReady: true,
        },
      };
      setUserCachedData(userId, RESUME_UPLOAD_STEPPER_CACHE_KEY, completedStepperState);
      setCachedStepperState(completedStepperState);

      setProgress(100);
      setStatusText('Completed!');
      setSuccess(true);
    } catch (err) {
      const detail = err.response?.data?.detail
        || (err.request ? 'Could not reach the CareerPath API. Check the API URL and connection.' : err.message)
        || 'Failed to upload or parse resume.';
      setError(typeof detail === 'string' ? detail : JSON.stringify(detail));
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const processingComplete = success || cachedStepperState?.completed === true;
  const processingFileName = file?.name || cachedStepperState?.uploadedFileName;
  const processingSteps = [
    {
      label: 'Resume File Selected',
      complete: Boolean(file) || cachedStepperState?.steps?.resumeFileSelected === true,
      active: false,
    },
    {
      label: 'Extract Text & Sections',
      complete: cachedStepperState?.steps?.textExtracted === true || success,
      active: false,
    },
    {
      label: 'AI Skill & ATS Scoring',
      complete: cachedStepperState?.steps?.skillsScored === true || success,
      active: uploading && !processingComplete,
    },
    {
      label: 'Job Match Engine Ready',
      complete: cachedStepperState?.steps?.jobMatchReady === true || success,
      active: false,
    },
  ];
  const processingProgress = processingComplete
    ? cachedStepperState?.progress || 100
    : uploading ? progress : file ? 25 : 0;
  const telemetryStatus = error
    ? 'Needs attention'
    : processingComplete ? 'Complete'
      : uploading ? 'Processing'
        : 'Ready';
  const telemetryReadiness = error && !uploading ? 0 : uploading ? progress : 100;
  const parsedSectionKeys = ['education', 'experience', 'projects', 'certifications', 'skills'];
  const recognizedSectionCount = parsedResumeData
    ? parsedSectionKeys.filter((key) => Array.isArray(parsedResumeData[key]) && parsedResumeData[key].length > 0).length
    : null;
  const parsedSkillCount = Array.isArray(parsedResumeData?.skills) ? parsedResumeData.skills.length : null;
  const parsedExperienceCount = Array.isArray(parsedResumeData?.experience)
    ? parsedResumeData.experience.length
    : null;
  const parsingActive = uploading && statusText.includes('Extracting');
  const skillSyncActive = uploading && statusText.includes('Saving skills');
  const telemetryStages = processingComplete
    ? [
        recognizedSectionCount === null ? 100 : Math.round((recognizedSectionCount / parsedSectionKeys.length) * 100),
        parsedSkillCount === null ? 100 : parsedSkillCount > 0 ? 100 : 0,
        parsedExperienceCount === null ? 100 : parsedExperienceCount > 0 ? 100 : 0,
      ]
    : [
        recognizedSectionCount !== null
          ? Math.round((recognizedSectionCount / parsedSectionKeys.length) * 100)
          : cachedStepperState?.steps?.textExtracted ? 100 : parsingActive ? Math.min(progress, 95) : 0,
        parsedSkillCount !== null
          ? parsedSkillCount > 0 ? 100 : 0
          : cachedStepperState?.steps?.skillsScored ? 100 : skillSyncActive ? Math.min(progress, 95) : 0,
        parsedExperienceCount !== null
          ? parsedExperienceCount > 0 ? 100 : 0
          : cachedStepperState?.steps?.jobMatchReady ? 100 : skillSyncActive ? Math.min(progress, 95) : 0,
      ];
  const telemetryFileName = file?.name || currentResume?.filename || '';
  const telemetryFileType = telemetryFileName.match(/\.([^.]+)$/)?.[1]?.toUpperCase() || '—';

  return (
    <div className="resume-upload-page">
      <header className="resume-upload-header">
        <h1 className="resume-upload-title">
          <BrandIcon Icon={FileUp} colors={['#10b981', '#34d399']} size={24} />
          Upload Resume
        </h1>
        <p className="resume-upload-description">
          Upload a PDF or DOCX resume to extract education, experience, projects, certifications, and skills.
        </p>
      </header>

      {currentResume?.filename && (
        <div
          className="resume-upload-current"
        >
          Current Resume: <strong>{currentResume.filename}</strong>
        </div>
      )}

      <div className="resume-upload-grid">
        <form onSubmit={handleUpload} className="ai-card resume-upload-form">
          <div className={`orbit ${uploading ? 'orbit-active' : ''}`}>
            <div>
              {uploading && <div className="scan" />}
              <label className="resume-upload-dropzone">
                <BrandIcon
                  Icon={FileUp}
                  colors={['#10b981', '#34d399']}
                  size={30}
                  badgeSize={48}
                  className="resume-upload-brand-icon"
                />
                <span className="resume-upload-dropzone-title">
                  Click to select your resume (PDF or DOCX)
                </span>
                <span className="resume-upload-dropzone-hint">
                  Maximum file size: 10 MB
                </span>
                <input type="file" accept=".pdf,.docx" onChange={handleFileChange} style={{ display: 'none' }} />
              </label>
            </div>
          </div>

          {file && (
            <div className="resume-upload-file">
              <span className="resume-upload-file-name">
                <FileText size={16} color="#3b82f6" /> {file.name}
              </span>
              <span className="resume-upload-file-size">{(file.size / 1024).toFixed(1)} KB</span>
            </div>
          )}

          {uploading && (
            <div className="resume-upload-transfer">
              <div className="resume-upload-transfer-label">
                {statusText || 'Uploading & parsing...'} {progress}%
              </div>
              <div className="resume-upload-transfer-track">
                <div style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          {error && (
            <div className="resume-upload-message is-error">
              <AlertCircle size={16} color="#ef4444" /> {error}
            </div>
          )}

          {success && (
            <div className="resume-upload-message is-success">
              <span>
                <CheckCircle2 size={18} color="#10b981" /> Resume uploaded & parsed successfully!
              </span>
              <button type="button" onClick={() => navigate('/analysis')} className="ai-btn-primary">
                View Resume Analysis →
              </button>
            </div>
          )}

          <div className="resume-upload-submit">
            <button type="submit" disabled={uploading} className="ai-btn-primary">
              {uploading ? 'Processing...' : 'Upload & Parse Resume'}
            </button>
          </div>

          <article className="resume-telemetry-card" aria-label="AI Resume Parsing Telemetry">
            <div className="resume-telemetry-heading">
              <div className="resume-telemetry-title">
                <BrandIcon Icon={Activity} colors={['#22d3ee', '#6366f1']} size={20} />
                <h2>AI Resume Parsing Telemetry</h2>
              </div>
              <span className={`resume-telemetry-status${telemetryStatus === 'Needs attention' ? ' is-warning' : ''}`}>
                <span aria-hidden="true" />
                Live Status: {telemetryStatus}
              </span>
            </div>

            <div className="resume-telemetry-main">
              <div
                className="resume-readiness-ring"
                role="progressbar"
                aria-label="Resume parsing readiness"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={telemetryReadiness}
                style={{ '--resume-readiness': `${telemetryReadiness}%` }}
              >
                <span>{telemetryReadiness}%</span>
                <small>{uploading ? 'ACTIVE' : error ? 'CHECK' : 'READY'}</small>
              </div>
              <div className="resume-telemetry-metrics">
                {[
                  'Section Recognition',
                  'Semantic Skill Extraction',
                  'Context & Experience Mapping',
                ].map((label, index) => (
                  <div className="resume-telemetry-metric" key={label}>
                    <div className="resume-telemetry-metric-label">
                      <span>{label}</span>
                      <span>{telemetryStages[index]}%</span>
                    </div>
                    <div
                      className="resume-telemetry-track"
                      role="progressbar"
                      aria-label={label}
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-valuenow={telemetryStages[index]}
                    >
                      <span style={{ width: `${telemetryStages[index]}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="resume-telemetry-summary">
              <div>
                <span>Source</span>
                <strong>{telemetryFileName ? telemetryFileType : 'Awaiting file'}</strong>
              </div>
              <div>
                <span>Sections</span>
                <strong>
                  {recognizedSectionCount !== null
                    ? `${recognizedSectionCount}/${parsedSectionKeys.length} found`
                    : cachedStepperState?.steps?.textExtracted ? 'Recognized' : uploading ? 'In progress' : 'Ready'}
                </strong>
              </div>
              <div>
                <span>Skills</span>
                <strong>
                  {parsedSkillCount !== null
                    ? `${parsedSkillCount} found`
                    : cachedStepperState?.steps?.skillsScored || success ? 'Synced' : uploading ? 'Pending' : 'Ready'}
                </strong>
              </div>
              <div>
                <span>Experience</span>
                <strong>
                  {parsedExperienceCount !== null
                    ? `${parsedExperienceCount} found`
                    : cachedStepperState?.steps?.jobMatchReady ? 'Mapped' : uploading ? 'Pending' : 'Ready'}
                </strong>
              </div>
            </div>
          </article>
        </form>

        <aside className="resume-processing-card" aria-label="AI resume processing progress">
          <div className="resume-progress-heading">
            <div>
              <span className="resume-processing-eyebrow">PROCESSING PIPELINE</span>
              <h2>AI Resume Analysis</h2>
              {processingFileName && (
                <span className="resume-progress-file">
                  <FileText size={14} color="#3b82f6" aria-hidden="true" />
                  <span>{processingFileName}</span>
                </span>
              )}
            </div>
            <span className="resume-progress-value">{processingProgress}%</span>
          </div>
          <div
            className="resume-progress-track"
            role="progressbar"
            aria-label="Resume processing progress"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={processingProgress}
          >
            <div className="resume-progress-fill" style={{ width: `${processingProgress}%` }} />
          </div>
          <ol className="resume-processing-steps">
            {processingSteps.map((step, index) => (
              <li
                key={step.label}
                className={`resume-processing-step${step.complete ? ' is-complete' : ''}${step.active ? ' is-active' : ''}`}
              >
                <span className="resume-step-marker" aria-hidden="true">
                  {step.complete ? <CheckCircle2 size={20} color="#10b981" /> : <span className="resume-step-dot" />}
                </span>
                <span className="resume-step-copy">
                  <span className="resume-step-title">{step.label}</span>
                  <span className="resume-step-status">
                    {step.complete ? 'Complete' : step.active ? 'In progress' : `Step ${index + 1}`}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}