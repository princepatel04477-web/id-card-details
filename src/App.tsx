/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { LoginScreen } from './components/auth/LoginScreen';
import { ToastContainer, ToastMessage } from './components/Toast';

const AdminPortal = lazy(() =>
  import('./portals/admin/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const TeacherPortal = lazy(() =>
  import('./portals/teacher/TeacherPortal').then((m) => ({ default: m.TeacherPortal }))
);
const PrinterPortal = lazy(() =>
  import('./portals/printer/PrinterPortal').then((m) => ({ default: m.PrinterPortal }))
);

function PortalRouter() {
  const { user, loading } = useAuth();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (message: string, type: 'success' | 'warning' | 'error' | 'info' = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-sm font-semibold text-slate-600">Loading Bal Bhavan ID Card System...</div>
      </div>
    );
  }

  return (
    <>
      {!user ? (
        <LoginScreen />
      ) : (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-600">
              Loading portal...
            </div>
          }
        >
          {user.role === 'admin' && <AdminPortal onToast={addToast} />}
          {user.role === 'teacher' && <TeacherPortal onToast={addToast} />}
          {user.role === 'printer' && <PrinterPortal onToast={addToast} />}
        </Suspense>
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <PortalRouter />
    </AuthProvider>
  );
}
