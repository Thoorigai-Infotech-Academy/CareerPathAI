import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/login';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import ResumeUpload from './pages/ResumeUpload';
import Analysis from './pages/Analysis';
import Jobs from './pages/Jobs';
import Profile from './pages/Profile';
import Improve from './pages/Improve';
import Learning from './pages/Learning';
import Applications from './pages/Applications';

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('careerpath_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const ProtectedPage = ({ children }) => {
    if (!user) return <Navigate to="/login" replace />;
    return (
      <Layout user={user} onLogout={() => setUser(null)}>
        {children}
      </Layout>
    );
  };

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/dashboard" replace /> : <Login onLogin={setUser} />}
        />
        <Route path="/dashboard" element={<ProtectedPage><Dashboard user={user} /></ProtectedPage>} />
        <Route path="/resume" element={<ProtectedPage><ResumeUpload /></ProtectedPage>} />
        <Route path="/analysis" element={<ProtectedPage><Analysis /></ProtectedPage>} />
        <Route path="/jobs" element={<ProtectedPage><Jobs /></ProtectedPage>} />
        <Route path="/profile" element={<ProtectedPage><Profile user={user} /></ProtectedPage>} />
        <Route path="/improve" element={<ProtectedPage><Improve /></ProtectedPage>} />
        <Route path="/learning" element={<ProtectedPage><Learning /></ProtectedPage>} />
        <Route path="/applications" element={<ProtectedPage><Applications /></ProtectedPage>} />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}