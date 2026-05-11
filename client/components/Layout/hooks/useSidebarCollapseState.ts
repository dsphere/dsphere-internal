import { useEffect, useState } from 'react';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'dsphere_sidebar_collapsed';

export function useSidebarCollapseState() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(isSidebarCollapsed));
      window.dispatchEvent(new CustomEvent('dsphere:sidebar-collapsed-changed', {
        detail: { collapsed: isSidebarCollapsed }
      }));
    } catch (e) {
      console.error('Failed to save sidebar state:', e);
    }
  }, [isSidebarCollapsed]);

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => !prev);
  };

  const expandSidebar = () => {
    setIsSidebarCollapsed(false);
  };

  return {
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    toggleSidebar,
    expandSidebar,
  };
}
