import { useEffect, useState } from 'react';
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
import { careerApi } from './services/api';

function ProtectedPage({ children, user, onLogout }) {
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Layout user={user} onLogout={onLogout}>
      {children}
    </Layout>
  );
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      if (!localStorage.getItem('careerpath_session_active')) return null;
      const saved = localStorage.getItem('careerpath_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handleLogout = () => {
    careerApi.logout().catch(() => null).finally(() => {
      localStorage.removeItem('careerpath_session_active');
      localStorage.removeItem('careerpath_user');
      setUser(null);
    });
  };

  useEffect(() => {
    const handleUnauthorized = () => setUser(null);
    window.addEventListener('careerpath:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('careerpath:unauthorized', handleUnauthorized);
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/dashboard" replace /> : <Login onLogin={setUser} />}
        />
        <Route path="/dashboard" element={<ProtectedPage user={user} onLogout={handleLogout}><Dashboard user={user} /></ProtectedPage>} />
        <Route path="/resume" element={<ProtectedPage user={user} onLogout={handleLogout}><ResumeUpload /></ProtectedPage>} />
        <Route path="/analysis" element={<ProtectedPage user={user} onLogout={handleLogout}><Analysis /></ProtectedPage>} />
        <Route path="/jobs" element={<ProtectedPage user={user} onLogout={handleLogout}><Jobs /></ProtectedPage>} />
        <Route path="/profile" element={<ProtectedPage user={user} onLogout={handleLogout}><Profile user={user} /></ProtectedPage>} />
        <Route path="/improve" element={<ProtectedPage user={user} onLogout={handleLogout}><Improve /></ProtectedPage>} />
        <Route path="/learning" element={<ProtectedPage user={user} onLogout={handleLogout}><Learning /></ProtectedPage>} />
        <Route path="/applications" element={<ProtectedPage user={user} onLogout={handleLogout}><Applications /></ProtectedPage>} />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}