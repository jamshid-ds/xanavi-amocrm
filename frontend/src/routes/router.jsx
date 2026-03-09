import { Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import AuthLayout from '@/layouts/AuthLayout';
import OperatorLayout from '@/layouts/OperatorLayout';
import { appRoutes, authRoutes, operatorRoutes } from '@/routes/index';
import { useAuthContext } from '@/context/useAuthContext';

const AppRouter = props => {
  const { isAuthenticated, isOperator } = useAuthContext();

  return (
    <Routes>
      {/* Auth routes - accessible to everyone */}
      {(authRoutes || []).map((route, idx) => (
        <Route
          key={idx + route.name}
          path={route.path}
          element={<AuthLayout {...props}>{route.element}</AuthLayout>}
        />
      ))}

      {/* Operator routes - only for operators */}
      {(operatorRoutes || []).map((route, idx) => (
        <Route
          key={idx + route.name}
          path={route.path}
          element={
            isAuthenticated ? (
              isOperator() ? (
                <OperatorLayout {...props}>{route.element}</OperatorLayout>
              ) : (
                <Navigate to="/dashboards" />
              )
            ) : (
              <Navigate to={{ pathname: '/auth/sign-in', search: 'redirectTo=' + route.path }} />
            )
          }
        />
      ))}

      {/* Admin routes - only for admin users */}
      {(appRoutes || []).map((route, idx) => (
        <Route
          key={idx + route.name}
          path={route.path}
          element={
            isAuthenticated ? (
              isOperator() ? (
                <Navigate to="/operator/training" />
              ) : (
                <AdminLayout {...props}>{route.element}</AdminLayout>
              )
            ) : (
              <Navigate to={{ pathname: '/auth/sign-in', search: 'redirectTo=' + route.path }} />
            )
          }
        />
      ))}
    </Routes>
  );
};

export default AppRouter;