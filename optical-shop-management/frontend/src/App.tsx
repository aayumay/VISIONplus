import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useMatch } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import {
  InstallAppPrompt,
  PwaInstallProvider,
} from '@/components/InstallAppPrompt';
import { AppLayout } from '@/components/layout/AppLayout';
import { ToastProvider } from '@/components/ui/toast';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import {
  DEFAULT_DOCUMENT_TITLE,
  useShopBranding,
} from '@/hooks/useShopBranding';
import { CounterPage } from '@/pages/CounterPage';
import { CreateInvoicePage } from '@/pages/CreateInvoicePage';
import { CustomerFormPage } from '@/pages/CustomerFormPage';
import { CustomerProfilePage } from '@/pages/CustomerProfilePage';
import { CustomersListPage } from '@/pages/CustomersListPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { InvoiceDetailPage } from '@/pages/InvoiceDetailPage';
import { InvoicesListPage } from '@/pages/InvoicesListPage';
import { LoginPage } from '@/pages/LoginPage';
import { NameMasterPage } from '@/pages/NameMasterPage';
import { RegisterShopPage } from '@/pages/RegisterShopPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { StaffPage } from '@/pages/StaffPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function DocumentTitleSync() {
  const { isAuthenticated } = useAuth();
  const isInvoiceRoute = useMatch('/invoices/:id');
  const brandingQuery = useShopBranding();
  const shopName = brandingQuery.data?.shopName?.trim();

  useEffect(() => {
    if (isInvoiceRoute) {
      return;
    }

    document.title =
      isAuthenticated && shopName ? shopName : DEFAULT_DOCUMENT_TITLE;
  }, [isAuthenticated, isInvoiceRoute, shopName]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PwaInstallProvider>
        <ToastProvider>
          <AuthProvider>
          <BrowserRouter>
            <DocumentTitleSync />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<Navigate to="/login" replace />} />
              <Route path="/register-shop" element={<RegisterShopPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/counter" element={<CounterPage />} />
                  <Route path="/customers" element={<CustomersListPage />} />
                  <Route path="/invoices" element={<InvoicesListPage />} />
                  <Route path="/masters" element={<NameMasterPage />} />
                  <Route path="/customers/new" element={<CustomerFormPage />} />
                  <Route
                    path="/customers/:id"
                    element={<CustomerProfilePage />}
                  />
                  <Route
                    path="/customers/:id/edit"
                    element={<CustomerFormPage />}
                  />
                  <Route
                    path="/customers/:id/invoices/new"
                    element={<CreateInvoicePage />}
                  />
                  <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
                  <Route element={<ProtectedRoute allowedRoles={['OWNER']} />}>
                    <Route path="/staff" element={<StaffPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <InstallAppPrompt />
          </BrowserRouter>
        </AuthProvider>
        </ToastProvider>
      </PwaInstallProvider>
    </QueryClientProvider>
  );
}

export default App;
