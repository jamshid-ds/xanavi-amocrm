import { Navigate, Route, Routes } from 'react-router-dom';
import { lazy } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import AuthLayout from '@/layouts/AuthLayout';
import OperatorLayout from '@/layouts/OperatorLayout';
import { appRoutes, authRoutes, operatorRoutes, onboardingRoutes } from '@/routes/index';
import { useAuthContext } from '@/context/useAuthContext';

const Error404 = lazy(() => import('@/app/(other)/error-pages/pages-404/page'));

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

      {/* Onboarding routes - full screen, auth-protected, no sidebar */}
      {(onboardingRoutes || []).map((route, idx) => (
        <Route
          key={'ob' + idx + route.name}
          path={route.path}
          element={
            isAuthenticated ? (
              <AuthLayout {...props}>{route.element}</AuthLayout>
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

      {/* 404 catch-all */}
      <Route path="*" element={<AuthLayout><Error404 /></AuthLayout>} />
    </Routes>
  );
};

export default AppRouter;