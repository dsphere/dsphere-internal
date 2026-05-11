import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import type { SavedView } from '../../services/api/apiClient/modules/mixinSearchRecentMywork';

interface SavedViewBarProps {
  pageKey: string;
  excludeParams?: string[];
}

const SavedViewBar: React.FC<SavedViewBarProps> = ({ pageKey, excludeParams = ['tab'] }) => {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [views, setViews] = useState<SavedView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [showInput, setShowInput] = useState(false);

  const loadViews = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getSavedViews(pageKey);
      setViews(Array.isArray(data) ? data : []);
    } catch {
      setViews([]);
    } finally {
      setLoading(false);
    }
  }, [pageKey]);

  useEffect(() => {
    loadViews();
  }, [loadViews]);

  const currentSnapshot = (): Record<string, string> => {
    const snap: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      if (!excludeParams.includes(key)) snap[key] = value;
    });
    return snap;
  };

  const areSnapshotsEqual = useCallback((a: Record<string, string>, b: Record<string, string>) => {
    const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const key of keys) {
      if ((a?.[key] || '') !== (b?.[key] || '')) return false;
    }
    return true;
  }, []);

  const activeSavedViewId = useMemo(() => {
    const current = currentSnapshot();
    const matched = views.find((view) => areSnapshotsEqual(view.filterSnapshot || {}, current));
    return matched?.id ? String(matched.id) : '';
  }, [views, searchParams, areSnapshotsEqual]);

  const applyView = (viewId: string) => {
    if (!viewId) return;
    const selectedView = views.find((view) => String(view.id) === viewId);
    if (!selectedView) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams();
      excludeParams.forEach((k) => {
        const v = prev.get(k);
        if (v) next.set(k, v);
      });
      Object.entries(selectedView.filterSnapshot || {}).forEach(([k, v]) => {
        next.set(k, v);
      });
      return next;
    }, { replace: true });
  };

  const saveCurrentView = async () => {
    const label = newLabel.trim();
    if (!label) return;
    setSaving(true);
    try {
      const snapshot = currentSnapshot();
      const updated = [
        ...views,
        { id: 0, pageKey, label, filterSnapshot: snapshot, isDefault: false, position: views.length },
      ];
      const result = await api.putSavedViews(pageKey, updated as SavedView[]);
      setViews(Array.isArray(result) ? result : updated);
      setNewLabel('');
      setShowInput(false);
    } catch (err) {
      console.error('Failed to save view:', err);
    } finally {
      setSaving(false);
    }
  };

  const removeView = async (viewId: number | string) => {
    const updated = views.filter((v) => v.id !== viewId);
    try {
      const result = await api.putSavedViews(pageKey, updated);
      setViews(Array.isArray(result) ? result : updated);
    } catch {
      setViews(updated);
    }
  };

  if (loading && views.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={activeSavedViewId}
        onChange={(e) => applyView(e.target.value)}
        className="px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-[180px]"
      >
        <option value="">{t('savedView.placeholder') || 'Saved Views'}</option>
        {views.map((view) => (
          <option key={view.id} value={String(view.id)}>{view.label}</option>
        ))}
      </select>
      {showInput ? (
        <div className="inline-flex items-center gap-2">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveCurrentView();
              if (e.key === 'Escape') { setShowInput(false); setNewLabel(''); }
            }}
            placeholder={t('savedView.viewNamePlaceholder')}
            className="w-36 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            autoFocus
          />
          <button
            onClick={saveCurrentView}
            disabled={saving || !newLabel.trim()}
            className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
          >
            {saving ? <Loader2 size={10} className="animate-spin" /> : t('savedView.save')}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowInput(false);
              setNewLabel('');
            }}
            className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
          >
            {t('common.cancel') || 'Cancel'}
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setShowInput(true)}
            className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            {t('savedView.saveCurrent') || t('savedView.saveView')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSavedViewId) void removeView(Number(activeSavedViewId));
            }}
            disabled={!activeSavedViewId}
            className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('savedView.delete') || 'Delete View'}
          </button>
        </>
      )}
    </div>
  );
};

export default SavedViewBar;
