import { createBrowserRouter, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import PortalLayout from '../layouts/PortalLayout';
import Login from '../pages/Login';
import Dashboard from '../pages/operator/Dashboard';
import MyTrainings from '../pages/operator/MyTrainings';
import TrainingSession from '../pages/operator/TrainingSession';
import MyCalls from '../pages/operator/MyCalls';
import CallDetail from '../pages/operator/CallDetail';
import MyScores from '../pages/operator/MyScores';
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
  if (user.role !== 'rop' && user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    return <Navigate to={user.role === 'rop' || user.role === 'admin' ? '/team' : '/dashboard'} replace />;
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
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <Dashboard /> },
      { path: 'my-trainings', element: <MyTrainings /> },
      { path: 'training/:id', element: <TrainingSession /> },
      { path: 'my-calls', element: <MyCalls /> },
      { path: 'my-calls/:id', element: <CallDetail /> },
      { path: 'my-scores', element: <MyScores /> },
      {
        path: 'team',
        element: <RopRoute><TeamDashboard /></RopRoute>,
      },
      {
        path: 'team/operators',
        element: <RopRoute><OperatorsManagement /></RopRoute>,
      },
      {
        path: 'team/assign-training',
        element: <RopRoute><TrainingAssignment /></RopRoute>,
      },
      {
        path: 'team/progress',
        element: <RopRoute><TeamProgress /></RopRoute>,
      },
      {
        path: 'team/recommendations',
        element: <RopRoute><Recommendations /></RopRoute>,
      },
    ],
  },
]);
