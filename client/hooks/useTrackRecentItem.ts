import { useEffect, useRef } from 'react';
import { api } from '../services/api';

export function useTrackRecentItem(
  entityType: string | undefined,
  entityId: string | undefined,
  title: string | undefined,
  url: string | undefined,
) {
  const tracked = useRef<string | null>(null);

  useEffect(() => {
    if (!entityType || !entityId) return;
    const key = `${entityType}:${entityId}`;
    if (tracked.current === key) return;
    tracked.current = key;
    api.trackRecentItem({ entityType, entityId, title: title || '', url: url || window.location.pathname }).catch(() => {});
  }, [entityType, entityId, title, url]);
}
