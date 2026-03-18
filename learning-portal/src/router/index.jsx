import { createBrowserRouter, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import PortalLayout from '../layouts/PortalLayout';
import TeamLayout from '../layouts/TeamLayout';
import Login from '../pages/Login';
import Dashboard from '../pages/operator/Dashboard';
import TrainingSession from '../pages/operator/TrainingSession';
import Chat from '../pages/operator/Chat';
import Analytics from '../pages/operator/Analytics';
import CallDetail from '../pages/operator/CallDetail';
import TeamDashboard from '../pages/rop/TeamDashboard';
import OperatorsManagement from '../pages/rop/OperatorsManagement';
import TrainingAssignment from '../pages/rop/TrainingAssignment';
import TeamProgress from '../pages/rop/TeamProgress';
import Recommendations from '../pages/rop/Recommendations';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RopRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'rop' && user.role !== 'admin') return <Navigate to="/hub" replace />;
  return children;
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    return <Navigate to={user.role === 'rop' || user.role === 'admin' ? '/team' : '/hub'} replace />;
  }
  return children;
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <GuestRoute><Login /></GuestRoute>,
  },
  {
    path: '/',
    element: <ProtectedRoute><PortalLayout /></ProtectedRoute>,
    children: [
      { index: true, element: <Navigate to="/hub" replace /> },
      // Operator pages
      { path: 'hub', element: <Dashboard /> },
      { path: 'training/:id', element: <TrainingSession /> },
      { path: 'training/:id/practice', element: <Chat /> },
      { path: 'analytics', element: <Analytics /> },
      { path: 'my-calls/:id', element: <CallDetail /> },
      // Legacy redirects
      { path: 'dashboard', element: <Navigate to="/hub" replace /> },
      { path: 'my-trainings', element: <Navigate to="/hub" replace /> },
      { path: 'my-calls', element: <Navigate to="/analytics" replace /> },
      { path: 'my-scores', element: <Navigate to="/analytics" replace /> },
      // ROP pages — wrapped in TeamLayout with sub-tabs
      {
        path: 'team',
        element: <RopRoute><TeamLayout /></RopRoute>,
        children: [
          { index: true, element: <TeamDashboard /> },
          { path: 'operators', element: <OperatorsManagement /> },
          { path: 'assign-training', element: <TrainingAssignment /> },
          { path: 'progress', element: <TeamProgress /> },
          { path: 'recommendations', element: <Recommendations /> },
        ],
      },
    ],
  },
]);
