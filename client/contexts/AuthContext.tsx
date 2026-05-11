import React, { createContext, useState, useEffect, ReactNode } from 'react';
import { User } from '../types';
import { api } from '../services/api';
import { TenantProvider } from './TenantContext';
import { PlanNavAccessProvider } from './PlanNavAccessContext';

interface AuthContextType {
  user: User | null;
  login: (user: User) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  isLoading: boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AUTH_BOOTSTRAP_TIMEOUT_MS = 8000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const isDesktopRunnerShell = typeof window !== 'undefined'
    && Boolean(window?.rdtaskJobs || window?.desktopRunner);
  const authStorageKey = isDesktopRunnerShell ? 'dsphere_runner_user' : 'dsphere_user';

  // Keep ref in sync to access current user in interval without re-running effect
  const userRef = React.useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    // Do not use a "run once" ref: React 18 Strict Mode (dev) mounts, runs effects,
    // cleans up, and runs effects again. Skipping the second run leaves isLoading true forever.
    let active = true;
    const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number): Promise<T | null> => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const timeoutPromise = new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), timeoutMs);
        });
        const result = await Promise.race([promise, timeoutPromise]);
        return result as T | null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    const bootstrap = async () => {
      const storedUserRaw = localStorage.getItem(authStorageKey)
        || (isDesktopRunnerShell ? localStorage.getItem('dsphere_user') : null);
      if (storedUserRaw) {
        try {
          if (active) setUser(JSON.parse(storedUserRaw));
        } catch {
          localStorage.removeItem(authStorageKey);
        }
      }

      // Runner shell: avoid cookie `/auth/me` churn; cached runner user is authoritative.
      if (isDesktopRunnerShell) {
        return;
      }

      // Always reconcile with the server when possible. Stale `dsphere_user` (e.g. empty
      // `pageAccess` after role/permission migrations) previously short-circuited here and hid
      // the whole sidebar until the 60s refresh tick.
      try {
        const fromCookieSession = await withTimeout(api.getCurrentUserOrNull(), AUTH_BOOTSTRAP_TIMEOUT_MS);
        if (!active) return;
        if (fromCookieSession) {
          setUser(fromCookieSession);
          localStorage.setItem(authStorageKey, JSON.stringify(fromCookieSession));
        } else {
          // Reconcile strictly with cookie-backed auth in normal web app mode.
          // If there is no active server session, clear any stale cached user immediately
          // to avoid rendering a "logged-in but unauthorized" blank/no-data shell.
          setUser(null);
          localStorage.removeItem(authStorageKey);
        }
      } catch {
        if (active) {
          setUser(null);
          localStorage.removeItem(authStorageKey);
        }
      }
    };
    bootstrap().finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [authStorageKey, isDesktopRunnerShell]);

  // Periodic user data refresh (every 60 seconds)
  useEffect(() => {
    if (!user || isDesktopRunnerShell) return;

    const refreshInterval = setInterval(async () => {
      try {
        const freshUserData = await api.getCurrentUserOrNull();
        if (freshUserData) {
          // Compare with current user state (via ref) to avoid unnecessary re-renders
          if (JSON.stringify(freshUserData) !== JSON.stringify(userRef.current)) {
            setUser(freshUserData);
            localStorage.setItem('dsphere_user', JSON.stringify(freshUserData));
          }
        } else {
          setUser(null);
          localStorage.removeItem('dsphere_user');
        }
      } catch (error) {
        console.error('Failed to refresh user data:', error);
        // Don't logout on refresh failure, just log the error
      }
    }, 60000); // Refresh every 60 seconds

    return () => clearInterval(refreshInterval);
  }, [!!user, isDesktopRunnerShell]); // Runner shell skips periodic refresh to avoid cross-window churn.

  const login = (userData: User) => {
    setUser(userData);
    localStorage.setItem(authStorageKey, JSON.stringify(userData));
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout transport errors; local cleanup still clears user state.
    }
    setUser(null);
    localStorage.removeItem(authStorageKey);
  };

  const refreshUser = async () => {
    try {
      const freshUserData = await api.getCurrentUser();
      if (freshUserData) {
        setUser(freshUserData);
        localStorage.setItem(authStorageKey, JSON.stringify(freshUserData));
      }
    } catch (error) {
      console.error('Failed to refresh user data:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, refreshUser, isLoading }}>
      <TenantProvider user={user}>
        <PlanNavAccessProvider>
          {children}
        </PlanNavAccessProvider>
      </TenantProvider>
    </AuthContext.Provider>
  );
}
