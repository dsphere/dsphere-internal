import React, { useEffect, useState } from 'react';
import { Routes, Route, useParams, useLocation } from 'react-router-dom';
import { authService } from './services/authService';
import type { OpUser } from './services/authService';
import type { AdminTab } from './types';
import { parseAdminTenantPath } from './opAdminPaths';
import LoginPage from './pages/LoginPage';
import PlatformAdminPage from './pages/PlatformAdminPage';
import SetupPage from './pages/SetupPage';
import { LanguageProvider } from './i18n/LanguageContext';

let authBootstrapPromise: Promise<OpUser | null> | null = null;
const OP_AUTH_SESSION_HINT_KEY = 'op_platform_auth_session_hint';

function readOpAuthSessionHint(): boolean {
  try {
    return window.sessionStorage.getItem(OP_AUTH_SESSION_HINT_KEY) === '1';
  } catch {
    // If storage is unavailable, keep prior behavior and allow /me check.
    return true;
  }
}

function writeOpAuthSessionHint(hasSession: boolean): void {
  try {
    if (hasSession) {
      window.sessionStorage.setItem(OP_AUTH_SESSION_HINT_KEY, '1');
    } else {
      window.sessionStorage.removeItem(OP_AUTH_SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

function getBootstrappedAdminUser(): Promise<OpUser | null> {
  if (!authBootstrapPromise) {
    authBootstrapPromise = authService
      .me()
      .then((me) => me)
      .catch(() => null);
  }
  return authBootstrapPromise;
}

export default function AdminApp() {
  const { '*': splat } = useParams();
  const location = useLocation();
  const [user, setUser] = useState<OpUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Parse active tab from path
  const getActiveTab = (): AdminTab => {
    if (!splat) return 'overview';

    const firstSegmentRaw = splat.split('/')[0];
    const firstSegment = firstSegmentRaw.replace(/\.html$/i, '');
    switch (firstSegment) {
      case 'overview':
        return 'overview';
      case 'tenants':
        return 'tenants';
      case 'plans':
        return 'plans';
      case 'storage':
        return 'storage';
      case 'notification-mail':
        return 'notification-mail';
      case 'alipay':
        return 'alipay';
      case 'wallet-consumption':
        return 'wallet-consumption';
      case 'ai-models':
        return 'ai-models';
      case 'invoice-requests':
        return 'invoice-requests';
      case 'admin-users':
      case 'users':
        return 'admin-users';
      case 'audit':
        return 'audit';
      case 'system':
        return 'system';
      case 'tenant':
        // This case handled by tenantPage parsing below
        return 'tenants';
      default:
        return 'overview';
    }
  };

  // Parse tenant page info from path if present
  const getTenantPage = () => {
    const parsed = parseAdminTenantPath(location.pathname);
    if (parsed) {
      return {
        tenantId: parsed.tenantId,
        initialTab: parsed.tab,
      };
    }
    // Check for /admin/tenants/:id pattern
    const match = location.pathname.match(/^\/admin\/tenants\/([^\/]+)(?:\/([^\/]+))?$/);
    if (match) {
      return {
        tenantId: match[1],
        initialTab: (match[2] as 'details' | 'members') || 'details',
      };
    }
    return null;
  };

  const activeTab = getActiveTab();
  const tenantPage = getTenantPage();

  useEffect(() => {
    let cancelled = false;
    async function checkAuth() {
      if (!readOpAuthSessionHint()) {
        if (cancelled) return;
        setUser(null);
        setLoading(false);
        return;
      }

      const me = await getBootstrappedAdminUser();
      if (cancelled) return;
      writeOpAuthSessionHint(Boolean(me));
      setUser(me);
      setLoading(false);
    }
    void checkAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // ignore
    }
    authBootstrapPromise = null;
    writeOpAuthSessionHint(false);
    setUser(null);
  };

  return (
    <LanguageProvider>
      <Routes>
        <Route path="setup" element={<SetupPage />} />
        <Route path="login" element={
          !user ? (
            <LoginPage
              onLogin={(loggedInUser) => {
                authBootstrapPromise = Promise.resolve(loggedInUser);
                writeOpAuthSessionHint(true);
                setUser(loggedInUser);
              }}
            />
          ) : (
            <PlatformAdminPage
              currentUser={user}
              onLogout={handleLogout}
              activeTab={activeTab}
              tenantPage={tenantPage}
            />
          )
        } />
        <Route path="/*" element={
          loading ? (
            <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f5f5f5] text-gray-600">
              <div className="h-10 w-10 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin" aria-hidden />
              <p className="text-sm">Loading...</p>
            </div>
          ) : user ? (
            <PlatformAdminPage
              currentUser={user}
              onLogout={handleLogout}
              activeTab={activeTab}
              tenantPage={tenantPage}
            />
          ) : (
            <LoginPage
              onLogin={(loggedInUser) => {
                authBootstrapPromise = Promise.resolve(loggedInUser);
                writeOpAuthSessionHint(true);
                setUser(loggedInUser);
              }}
            />
          )
        } />
      </Routes>
    </LanguageProvider>
  );
}
