import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import Navbar from './components/Navbar';
import TravelLoader from './components/TravelLoader';
import LoginPage from './pages/LoginPage';
import AdminLoginPage from './pages/AdminLoginPage';
import AdminPage from './pages/AdminPage';
import BookingPage from './pages/BookingPage';
import TicketsPage from './pages/TicketsPage';
import PartnerPage from './pages/PartnerPage';
import SimulatorPage from './pages/SimulatorPage';
import AuditLogPage from './pages/AuditLogPage';

function ProtectedLayout({ children, adminOnly = false }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <TravelLoader mode="TRAIN" label="Connecting to SeatSync Real-Time Engine..." />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={adminOnly ? '/admin/login' : '/login'} replace />;
  }

  if (adminOnly && user.role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{children}</main>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedLayout adminOnly>
                  <AdminPage />
                </ProtectedLayout>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedLayout>
                  <BookingPage />
                </ProtectedLayout>
              }
            />
            <Route
              path="/tickets"
              element={
                <ProtectedLayout>
                  <TicketsPage />
                </ProtectedLayout>
              }
            />
            <Route
              path="/partner"
              element={
                <ProtectedLayout>
                  <PartnerPage />
                </ProtectedLayout>
              }
            />
            <Route
              path="/simulator"
              element={
                <ProtectedLayout>
                  <SimulatorPage />
                </ProtectedLayout>
              }
            />
            <Route
              path="/audit"
              element={
                <ProtectedLayout>
                  <AuditLogPage />
                </ProtectedLayout>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
