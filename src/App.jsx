import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './lib/app.jsx';
import { Providers, Spinner } from './components/ui.jsx';
import Join from './pages/Join.jsx';
import Audience from './pages/Audience.jsx';
import Login from './pages/Login.jsx';

const AdminLayout = lazy(() => import('./pages/AdminLayout.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Editor = lazy(() => import('./pages/Editor.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Present = lazy(() => import('./pages/Present.jsx'));
const Control = lazy(() => import('./pages/Control.jsx'));
const Results = lazy(() => import('./pages/Results.jsx'));
const Status = lazy(() => import('./pages/Status.jsx'));
const ChangePassword = lazy(() => import('./pages/ChangePassword.jsx'));

function RequireAuth({ children }) {
  const { user } = useApp();
  const loc = useLocation();
  if (user === undefined) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  // Tijdelijk wachtwoord: eerst een eigen wachtwoord kiezen.
  if (user.mustChangePassword && loc.pathname !== '/change-password') {
    return <Navigate to={`/change-password?next=${encodeURIComponent(loc.pathname)}`} replace />;
  }
  if (!user.mustChangePassword && loc.pathname === '/change-password') return <Navigate to="/admin" replace />;
  return children;
}

export default function App() {
  return (
    <AppProvider>
      <Providers>
        <BrowserRouter>
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route path="/" element={<Join />} />
              <Route path="/join" element={<Join />} />
              <Route path="/j/:code" element={<Join />} />
              <Route path="/live/:pid" element={<Audience />} />
              <Route path="/login" element={<Login />} />
              <Route path="/setup" element={<Login setup />} />
              <Route path="/change-password" element={<RequireAuth><ChangePassword /></RequireAuth>} />
              <Route path="/present/:id" element={<RequireAuth><Present /></RequireAuth>} />
              <Route path="/present/:id/control" element={<RequireAuth><Control /></RequireAuth>} />
              <Route path="/admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
                <Route index element={<Dashboard />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/:tab" element={<Settings />} />
                <Route path="results/:id" element={<Results />} />
                <Route path="status" element={<Status />} />
              </Route>
              <Route path="/admin/p/:id" element={<RequireAuth><Editor /></RequireAuth>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </Providers>
    </AppProvider>
  );
}
