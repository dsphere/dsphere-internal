import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import PlatformAdminPage from '../pages/PlatformAdminPage';
import { authService } from '../services/authService';
import { LanguageProvider } from '../i18n/LanguageContext';
import type { AdminTab } from '../types';

export type MountOpAdminInput = {
  activeTab: AdminTab;
  tenantPage?: { tenantId: string; initialTab: 'details' | 'members' } | null;
};

export async function mountOpAdminApp(opts: MountOpAdminInput) {
  const el = document.getElementById('root');
  if (!el) return;
  let user: Awaited<ReturnType<typeof authService.me>> | null = null;
  try {
    user = await authService.me();
  } catch {
    user = null;
  }
  if (!user) {
    window.location.replace(new URL('/index.html', window.location.origin).toString());
    return;
  }
  const root = createRoot(el);
  root.render(
    <LanguageProvider>
      <PlatformAdminPage
        currentUser={user}
        onLogout={async () => {
          try {
            await authService.logout();
          } catch {
            /* ignore */
          }
          window.location.replace(new URL('/index.html', window.location.origin).toString());
        }}
        activeTab={opts.activeTab}
        tenantPage={opts.tenantPage}
      />
    </LanguageProvider>
  );
}
