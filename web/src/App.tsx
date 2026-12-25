import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/Layout/AppLayout';
import { HomePage } from './pages/HomePage';
import { ChatbotSimulatorPage } from './pages/ChatbotSimulatorPage';
import { TenantContractPage } from './pages/TenantContractPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { apiClient } from './services/apiClient';

const RequireAdminAuth: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const session = apiClient.getAdminSession();
  if (!session) {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
};

export const App: React.FC = () => {
  return (
    <HashRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/simulator" element={<ChatbotSimulatorPage />} />
          <Route path="/contract/:token" element={<TenantContractPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route
            path="/admin"
            element={
              <RequireAdminAuth>
                <AdminDashboardPage />
              </RequireAdminAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </HashRouter>
  );
};

export default App;
