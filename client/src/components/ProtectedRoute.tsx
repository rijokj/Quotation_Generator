import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading Phoenix Aura workspace...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  if (user?.role !== 'admin') {
    return (
      <div className="bg-white border border-amber-200 rounded-xl p-6 max-w-lg">
        <h2 className="text-base font-bold text-slate-900">Administrator Access Required</h2>
        <p className="text-sm text-slate-600 mt-1">
          Only Phoenix Aura administrators can view or modify company templates, branding assets,
          sender profiles, and user settings.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
