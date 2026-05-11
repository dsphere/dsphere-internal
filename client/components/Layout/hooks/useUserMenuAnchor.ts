import { useEffect, useRef, useState } from 'react';

export function useUserMenuAnchor() {
  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userMenuButtonRef = useRef<HTMLButtonElement>(null);
  const userMenuPanelRef = useRef<HTMLDivElement>(null);
  const [userMenuPosition, setUserMenuPosition] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedInsideButton = !!userMenuRef.current?.contains(target);
      const clickedInsidePanel = !!userMenuPanelRef.current?.contains(target);
      if (!clickedInsideButton && !clickedInsidePanel) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!showUserMenu) return;
    const updatePosition = () => {
      if (!userMenuButtonRef.current) return;
      const rect = userMenuButtonRef.current.getBoundingClientRect();
      setUserMenuPosition({
        top: rect.bottom + 8,
        left: rect.right - 224,
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [showUserMenu]);

  return {
    showUserMenu,
    setShowUserMenu,
    userMenuPosition,
    userMenuRef,
    userMenuButtonRef,
    userMenuPanelRef,
  };
}
