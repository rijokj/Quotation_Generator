import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LayoutShell } from './components/LayoutShell';
import { AdminRoute, ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { AllQuotationsPage } from './pages/AllQuotationsPage';
import { BulkImportPage } from './pages/BulkImportPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { QuotationEditorPage } from './pages/QuotationEditorPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplatesPage } from './pages/TemplatesPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <LayoutShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="quotations/new" element={<QuotationEditorPage />} />
            <Route path="quotations/:id/edit" element={<QuotationEditorPage />} />
            <Route path="quotations" element={<AllQuotationsPage />} />
            <Route path="quotations/import" element={<BulkImportPage />} />
            <Route path="clients" element={<ClientsPage />} />
            <Route path="properties" element={<PropertiesPage />} />
            <Route
              path="templates"
              element={
                <AdminRoute>
                  <TemplatesPage />
                </AdminRoute>
              }
            />
            <Route
              path="settings"
              element={
                <AdminRoute>
                  <SettingsPage />
                </AdminRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
