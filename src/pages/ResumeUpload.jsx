import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp, CheckCircle2, AlertCircle, FileText } from 'lucide-react';
import { careerApi } from '../services/api';
import { supabaseStorage, SUPABASE_STORAGE_BUCKET } from '../services/supabase';

export default function ResumeUpload() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleFileChange = (e) => {
    setError('');
    setSuccess(false);
    setProgress(0);
    setStatusText('');
    const selected = e.target.files?.[0];
    if (!selected) return;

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
      localStorage.setItem('careerpath_resume_id', resumeId);
      localStorage.setItem('careerpath_uploaded_file', file.name);

      // 2. Parse resume & save extracted skills
      setProgress(65);
      setStatusText('Extracting skills and sections...');
      const analyzeRes = await careerApi.analyzeResume(resumeId);
      localStorage.setItem('careerpath_resume_analysis', JSON.stringify(analyzeRes.data.analysis));

      setProgress(90);
      setStatusText('Saving skills to your profile...');
      await careerApi.saveResumeSkills(resumeId);

      setProgress(100);
      setStatusText('Completed!');
      setSuccess(true);
    } catch (err) {
      const detail = err.response?.data?.detail || 'Failed to upload or parse resume. Check backend server.';
      setError(typeof detail === 'string' ? detail : JSON.stringify(detail));
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ maxWidth: '720px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '700', marginBottom: '6px' }}>Upload Resume</h1>
      <p style={{ color: '#b0bdcf', marginBottom: '24px', fontSize: '14px' }}>
        Upload a PDF or DOCX resume to extract education, experience, projects, certifications, and skills.
      </p>

      <form onSubmit={handleUpload} className="ai-card" style={{ padding: '28px' }}>
        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px dashed rgba(34, 211, 238, 0.45)',
            borderRadius: '14px',
            padding: '40px 20px',
            cursor: 'pointer',
            background: 'rgba(15, 23, 42, 0.6)',
            textAlign: 'center',
          }}
        >
          <FileUp size={36} color="#67e8f9" style={{ marginBottom: '12px' }} />
          <span style={{ fontWeight: '600', fontSize: '15px', color: '#f8fafc' }}>
            Click to select your resume (PDF or DOCX)
          </span>
          <span style={{ fontSize: '13px', color: '#b0bdcf', marginTop: '4px' }}>
            Maximum file size: 10 MB
          </span>
          <input type="file" accept=".pdf,.docx" onChange={handleFileChange} style={{ display: 'none' }} />
        </label>

        {file && (
          <div style={{ marginTop: '16px', padding: '12px 14px', background: 'rgba(99, 102, 241, 0.16)', border: '1px solid rgba(99, 102, 241, 0.35)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600', color: '#67e8f9' }}>
              <FileText size={16} /> {file.name}
            </span>
            <span style={{ color: '#b0bdcf', fontSize: '12px' }}>{(file.size / 1024).toFixed(1)} KB</span>
          </div>
        )}

        {uploading && (
          <div style={{ marginTop: '16px' }}>
            <div style={{ fontSize: '13px', color: '#b0bdcf', marginBottom: '6px' }}>
              {statusText || 'Uploading & parsing...'} {progress}%
            </div>
            <div style={{ width: '100%', height: '8px', background: '#1e293b', borderRadius: '999px', overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, height: '100%', background: 'linear-gradient(90deg, #6366f1, #67e8f9)', transition: 'width 0.3s' }} />
            </div>
          </div>
        )}

        {error && (
          <div style={{ marginTop: '16px', padding: '12px 14px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '10px', color: '#fca5a5', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {success && (
          <div style={{ marginTop: '16px', padding: '14px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: '10px', color: '#6ee7b7', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}>
              <CheckCircle2 size={18} /> Resume uploaded & parsed successfully!
            </span>
            <button type="button" onClick={() => navigate('/analysis')} className="ai-btn-primary">
              View Resume Analysis →
            </button>
          </div>
        )}

        <div style={{ marginTop: '20px' }}>
          <button type="submit" disabled={uploading} className="ai-btn-primary">
            {uploading ? 'Processing...' : 'Upload & Parse Resume'}
          </button>
        </div>
      </form>
    </div>
  );
}