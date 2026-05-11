import React, { useCallback, useEffect, useState } from 'react';
import { Code, Database, Globe, Loader2, MousePointerClick, Navigation, Share2, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import type { CliMemoryCacheEntry, MemberSimpleDirectoryMember } from '../../types';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import MemberMultiSelect, { type Member } from '../uicontrols/MemberMultiSelect';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';

const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : '-');

const cacheTypeLabel = (cacheType: string) => {
  const map: Record<string, string> = {
    'navigation-route-cache': 'Navigator Route',
    'extraction-script-cache': 'Extractor Script',
    'code-agent-memory': 'Code Agent Memory',
    'memory-skill': 'Skill Hint'
  };
  return map[cacheType] || cacheType;
};

const cacheTypeBadgeClass = (cacheType: string) => {
  const map: Record<string, string> = {
    'navigation-route-cache': 'bg-blue-50 text-blue-800 border-blue-200',
    'extraction-script-cache': 'bg-purple-50 text-purple-800 border-purple-200',
    'code-agent-memory': 'bg-amber-50 text-amber-800 border-amber-200',
    'memory-skill': 'bg-green-50 text-green-800 border-green-200'
  };
  return map[cacheType] || 'bg-gray-50 text-gray-700 border-gray-200';
};

const ACTION_ICON_MAP: Record<string, React.ReactNode> = {
  click: <MousePointerClick size={14} className="text-blue-600" />,
  click_xy: <MousePointerClick size={14} className="text-blue-600" />,
  type: <Code size={14} className="text-purple-600" />,
  press: <Code size={14} className="text-purple-600" />,
  goto: <Globe size={14} className="text-green-600" />,
  navigate: <Globe size={14} className="text-green-600" />,
  scroll: <Navigation size={14} className="text-amber-600" />,
  wait: <Loader2 size={14} className="text-gray-400" />
};

const ACTION_COLOR_MAP: Record<string, string> = {
  click: 'bg-blue-600 border-blue-700',
  click_xy: 'bg-blue-600 border-blue-700',
  type: 'bg-purple-600 border-purple-700',
  press: 'bg-purple-600 border-purple-700',
  goto: 'bg-green-600 border-green-700',
  navigate: 'bg-green-600 border-green-700',
  scroll: 'bg-amber-500 border-amber-600',
  wait: 'bg-gray-400 border-gray-500'
};

const renderRouteTimeline = (route: Record<string, unknown>[]) => (
  <div className="space-y-0">
    {route.map((step, idx) => {
      const action = (step.action ?? {}) as Record<string, unknown>;
      const actionType = String(action.type || 'unknown');
      const isLast = idx === route.length - 1;
      const dotColor = ACTION_COLOR_MAP[actionType] || 'bg-gray-500 border-gray-600';

      return (
        <div key={idx} className="flex gap-4 pb-6 last:pb-0">
          <div className="flex flex-col items-center w-6 shrink-0">
            <div className={`w-3 h-3 rounded-full ${dotColor} ring-4 ring-gray-50 border mt-1.5`} aria-hidden />
            {!isLast ? <div className="w-px flex-1 bg-gray-200 min-h-[16px] mt-1" aria-hidden /> : null}
          </div>
          <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl p-3 shadow-sm space-y-2">
            <div className="flex items-center gap-2">
              {ACTION_ICON_MAP[actionType] || <Code size={14} className="text-gray-500" />}
              <span className="text-xs font-semibold text-gray-700 uppercase tracking-wide">{actionType}</span>
              <span className="text-xs text-gray-400 ml-auto">#{idx + 1}</span>
            </div>
            {action.selector ? (
              <div className="text-xs font-mono text-gray-600 bg-gray-50 rounded px-2 py-1 break-all">{String(action.selector)}</div>
            ) : null}
            {action.url ? (
              <div className="text-xs text-blue-600 break-all">{String(action.url)}</div>
            ) : null}
            {action.key ? (
              <div className="text-xs text-gray-600"><span className="font-medium">Key:</span> {String(action.key)}</div>
            ) : null}
            {action.x != null && action.y != null ? (
              <div className="text-xs text-gray-600 tabular-nums">({String(action.x)}, {String(action.y)})</div>
            ) : null}
            {action.direction ? (
              <div className="text-xs text-gray-600"><span className="font-medium">Direction:</span> {String(action.direction)} {action.amount ? `(${action.amount}px)` : ''}</div>
            ) : null}
            {step.expectedOutcome ? (
              <div className="text-xs text-gray-500 italic break-words">{String(step.expectedOutcome)}</div>
            ) : null}
            {step.resultUrl ? (
              <div className="text-xs text-gray-500 break-all">{String(step.resultUrl)}</div>
            ) : null}
          </div>
        </div>
      );
    })}
  </div>
);

const TagList: React.FC<{ items: string[]; color?: string }> = ({ items, color = 'bg-gray-100 text-gray-700' }) => (
  <div className="flex flex-wrap gap-1.5">
    {items.map((item, i) => (
      <span key={i} className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${color}`}>{item}</span>
    ))}
  </div>
);

const PayloadSection: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <div className="text-xs font-medium text-gray-500 mb-2">{label}</div>
    {children}
  </div>
);

const renderNavigationRoutePayload = (payload: Record<string, unknown>) => {
  const route = Array.isArray(payload.route) ? payload.route as Record<string, unknown>[] : [];
  return (
    <div className="space-y-5">
      {payload.startUrl || payload.target ? (
        <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3 space-y-1.5">
          {payload.startUrl ? (
            <div className="text-xs"><span className="font-medium text-gray-600">Start URL:</span> <span className="text-blue-700 break-all">{String(payload.startUrl)}</span></div>
          ) : null}
          {payload.target ? (
            <div className="text-xs break-words"><span className="font-medium text-gray-600">Target:</span> <span className="text-gray-700">{String(payload.target)}</span></div>
          ) : null}
          {payload.finalUrl ? (
            <div className="text-xs"><span className="font-medium text-gray-600">Final URL:</span> <span className="text-blue-700 break-all">{String(payload.finalUrl)}</span></div>
          ) : null}
        </div>
      ) : null}
      {route.length > 0 ? renderRouteTimeline(route) : (
        <div className="text-sm text-gray-400 italic">No route steps recorded.</div>
      )}
    </div>
  );
};

const renderExtractionScriptPayload = (payload: Record<string, unknown>) => {
  const columns = Array.isArray(payload.columns) ? payload.columns.map(String) : [];
  const tokens = Array.isArray(payload.markdownSigTokens) ? payload.markdownSigTokens.map(String) : [];
  return (
    <div className="space-y-5">
      {payload.urlPatternKey ? (
        <PayloadSection label="URL Pattern">
          <div className="text-sm font-mono text-gray-700 bg-gray-50 rounded px-2 py-1 break-all">{String(payload.urlPatternKey)}</div>
        </PayloadSection>
      ) : null}
      {columns.length > 0 ? (
        <PayloadSection label="Columns">
          <TagList items={columns} color="bg-purple-50 text-purple-700" />
        </PayloadSection>
      ) : null}
      {tokens.length > 0 && tokens[0] !== '_no_headings_' ? (
        <PayloadSection label="Markdown Signature Tokens">
          <TagList items={tokens} />
        </PayloadSection>
      ) : null}
      {payload.script ? (
        <PayloadSection label="Extraction Script">
          <pre className="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-3 overflow-y-auto max-h-[350px] whitespace-pre-wrap break-words">
            {String(payload.script)}
          </pre>
        </PayloadSection>
      ) : null}
    </div>
  );
};

const renderCodeAgentPayload = (payload: Record<string, unknown>) => {
  const selectorHints = Array.isArray(payload.selectorHints) ? payload.selectorHints.map(String) : [];
  const sampleColumns = Array.isArray(payload.sampleColumns) ? payload.sampleColumns.map(String) : [];
  const requiredFields = Array.isArray(payload.requiredFields) ? payload.requiredFields.map(String) : [];
  return (
    <div className="space-y-5">
      {payload.host || payload.pathPrefix ? (
        <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3 space-y-1.5">
          {payload.host ? (
            <div className="text-xs break-words"><span className="font-medium text-gray-600">Host:</span> <span className="text-gray-700">{String(payload.host)}</span></div>
          ) : null}
          {payload.pathPrefix ? (
            <div className="text-xs"><span className="font-medium text-gray-600">Path Prefix:</span> <span className="text-gray-700 break-all">{String(payload.pathPrefix)}</span></div>
          ) : null}
        </div>
      ) : null}
      {requiredFields.length > 0 ? (
        <PayloadSection label="Required Fields">
          <TagList items={requiredFields} color="bg-amber-50 text-amber-700" />
        </PayloadSection>
      ) : null}
      {sampleColumns.length > 0 ? (
        <PayloadSection label="Sample Columns">
          <TagList items={sampleColumns} color="bg-blue-50 text-blue-700" />
        </PayloadSection>
      ) : null}
      {selectorHints.length > 0 ? (
        <PayloadSection label="Selector Hints">
          <div className="space-y-1">
            {selectorHints.map((s, i) => (
              <div key={i} className="text-xs font-mono text-gray-600 bg-gray-50 rounded px-2 py-1 break-all">{s}</div>
            ))}
          </div>
        </PayloadSection>
      ) : null}
      {payload.scriptExcerpt ? (
        <PayloadSection label="Script Excerpt">
          <pre className="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-3 overflow-y-auto max-h-[300px] whitespace-pre-wrap break-words">
            {String(payload.scriptExcerpt)}
          </pre>
        </PayloadSection>
      ) : null}
    </div>
  );
};

const renderSkillHintPayload = (payload: Record<string, unknown>) => (
  <div className="space-y-5">
    {payload.taskKind ? (
      <PayloadSection label="Task Kind">
        <span className="inline-flex items-center rounded-md bg-green-50 text-green-700 px-2 py-0.5 text-xs font-medium">{String(payload.taskKind)}</span>
      </PayloadSection>
    ) : null}
    {payload.goal ? (
      <PayloadSection label="Goal">
        <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{String(payload.goal)}</p>
      </PayloadSection>
    ) : null}
    {payload.hint ? (
      <PayloadSection label="Hint">
        <div className="bg-green-50/50 border border-green-100 rounded-lg p-3">
          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{String(payload.hint)}</p>
        </div>
      </PayloadSection>
    ) : null}
  </div>
);

const renderPayload = (cacheType: string, payload: Record<string, unknown>) => {
  switch (cacheType) {
    case 'navigation-route-cache':
      return renderNavigationRoutePayload(payload);
    case 'extraction-script-cache':
      return renderExtractionScriptPayload(payload);
    case 'code-agent-memory':
      return renderCodeAgentPayload(payload);
    case 'memory-skill':
      return renderSkillHintPayload(payload);
    default:
      return (
        <pre className="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-4 overflow-y-auto max-h-[400px] whitespace-pre-wrap break-words">
          {JSON.stringify(payload, null, 2)}
        </pre>
      );
  }
};

const toMemberOptions = (list: MemberSimpleDirectoryMember[]): Member[] =>
  list.map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl ?? undefined }));

interface SharedUserInfo {
  userId: number;
  userName: string | null;
  avatarUrl?: string | null;
}

interface AutomationMemoryListProps {
  members: MemberSimpleDirectoryMember[];
  memberMap: Map<string, MemberSimpleDirectoryMember>;
}

const AutomationMemoryList: React.FC<AutomationMemoryListProps> = ({ members, memberMap }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<CliMemoryCacheEntry[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<CliMemoryCacheEntry | null>(null);

  const [detailTarget, setDetailTarget] = useState<CliMemoryCacheEntry | null>(null);
  const [drawerTab, setDrawerTab] = useState<'detail' | 'share'>('detail');
  const [shareSelectedIds, setShareSelectedIds] = useState<(number | string)[]>([]);
  const [shareMemberOptions, setShareMemberOptions] = useState<Member[]>([]);
  const [shareLoading, setShareLoading] = useState(false);
  const [sharedUsers, setSharedUsers] = useState<SharedUserInfo[]>([]);
  const [sharedUsersLoading, setSharedUsersLoading] = useState(false);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.listCliMemoryCachePaged({
        page,
        pageSize,
        ...(user?.id != null ? { userId: String(user.id) } : {})
      });
      setRows(Array.isArray(result?.data) ? result.data : []);
      setTotal(Number(result?.pagination?.total || 0));
    } catch (error) {
      console.error('Failed to load memory cache:', error);
      showNotification(
        (error as Error)?.message || t('technical.memoryCacheTab.loadFailed') || 'Failed to load memory cache.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, showNotification, t, user?.id]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteCliMemoryCacheEntry(deleteTarget.id, user?.id != null ? String(user.id) : undefined);
      showNotification(t('technical.memoryCacheTab.deleted') || 'Deleted.', 'success');
      await loadList();
    } catch (error) {
      showNotification(
        (error as Error)?.message || t('technical.memoryCacheTab.deleteFailed') || 'Delete failed.',
        'error'
      );
    } finally {
      setDeleteTarget(null);
    }
  };

  const loadShareData = async (entry: CliMemoryCacheEntry) => {
    if (shareMemberOptions.length === 0) {
      try {
        const allMembers = members.length > 0 ? members : await api.getMemberSimpleDirectory();
        const filtered = (allMembers || []).filter((m) => String(m.id) !== String(user?.id));
        setShareMemberOptions(toMemberOptions(filtered));
      } catch {
        showNotification(t('technical.memoryCacheTab.share.loadMembersFailed') || 'Failed to load members.', 'error');
      }
    }
    setSharedUsersLoading(true);
    try {
      const users = await api.getCliMemoryCacheSharedUsers(entry.id);
      setSharedUsers(Array.isArray(users) ? users : []);
    } catch {
      setSharedUsers([]);
    } finally {
      setSharedUsersLoading(false);
    }
  };

  const openDrawer = (entry: CliMemoryCacheEntry, tab: 'detail' | 'share' = 'detail') => {
    setDetailTarget(entry);
    setDrawerTab(tab);
    setShareSelectedIds([]);
    setSharedUsers([]);
    if (tab === 'share') {
      void loadShareData(entry);
    }
  };

  const switchToShareTab = () => {
    setDrawerTab('share');
    if (detailTarget) void loadShareData(detailTarget);
  };

  const closeDrawer = () => {
    setDetailTarget(null);
    setDrawerTab('detail');
    setShareSelectedIds([]);
    setSharedUsers([]);
  };

  const handleShare = async () => {
    if (!detailTarget || shareSelectedIds.length === 0) return;
    try {
      setShareLoading(true);
      const result = await api.shareCliMemoryCacheEntry(detailTarget.id, shareSelectedIds);
      showNotification(
        `${t('technical.memoryCacheTab.share.success') || 'Shared to'} ${result.shared} ${t('technical.memoryCacheTab.share.members') || 'member(s)'}`,
        'success'
      );
      const refreshedUsers = await api.getCliMemoryCacheSharedUsers(detailTarget.id).catch(() => []);
      setSharedUsers(Array.isArray(refreshedUsers) ? refreshedUsers : []);
      setShareSelectedIds([]);
    } catch (error) {
      showNotification(
        (error as Error)?.message || t('technical.memoryCacheTab.share.failed') || 'Share failed.',
        'error'
      );
    } finally {
      setShareLoading(false);
    }
  };

  const renderUserAvatar = (userId?: number | string | null, fallbackName?: string | null) => {
    const member = userId != null ? memberMap.get(String(userId)) : undefined;
    const name = member?.name || fallbackName || '';
    const avatarUrl = getPrivateAvatarProxyUrl(member?.avatarUrl ?? undefined);
    const initial = (name || '?').charAt(0).toUpperCase();
    return (
      <div className="flex items-center gap-2">
        {avatarUrl && avatarUrl.length > 10 ? (
          <img src={avatarUrl} alt={name} className="w-6 h-6 rounded-full object-cover border border-gray-100 shrink-0" />
        ) : (
          <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
            {initial}
          </div>
        )}
        <span className="text-gray-600 text-sm truncate">{name || '—'}</span>
      </div>
    );
  };

  const renderSharedUserAvatar = (su: SharedUserInfo) => {
    const member = memberMap.get(String(su.userId));
    const avatarUrl = getPrivateAvatarProxyUrl(member?.avatarUrl ?? su.avatarUrl ?? undefined);
    const name = member?.name || su.userName || '';
    const initial = (name || '?').charAt(0).toUpperCase();
    return (
      <div key={su.userId} className="flex items-center gap-2 py-1.5">
        {avatarUrl && avatarUrl.length > 10 ? (
          <img src={avatarUrl} alt={name} className="w-7 h-7 rounded-full object-cover border border-gray-100 shrink-0" />
        ) : (
          <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
            {initial}
          </div>
        )}
        <span className="text-sm text-gray-700">{name || '—'}</span>
      </div>
    );
  };

  return (
    <>
      <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
          <thead>
            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[14%]`}>
                {t('technical.memoryCacheTab.col.cacheType') || 'Cache Type'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[18%]`}>
                {t('technical.memoryCacheTab.col.cacheKey') || 'Cache Key'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[16%]`}>
                {t('technical.memoryCacheTab.col.targetLabel') || 'Target'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[14%]`}>
                {t('technical.memoryCacheTab.col.sourceUrl') || 'Source URL'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[10%]`}>
                {t('technical.memoryCacheTab.col.stats') || 'Success / Fail'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[10%]`}>
                {t('technical.memoryCacheTab.col.user') || 'User'}
              </th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[18%]`}>
                {t('technical.memoryCacheTab.col.updatedAt') || 'Updated At'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" />
                    {t('common.loading') || 'Loading...'}
                  </span>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                  {t('technical.memoryCacheTab.empty') || 'No memory cache entries synced yet.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className={`${STANDARD_CARD_LIST_STYLES.listRow} group relative`}
                  onClick={() => openDrawer(row, 'detail')}
                >
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell}`}>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cacheTypeBadgeClass(row.cacheType)}`}
                    >
                      {cacheTypeLabel(row.cacheType)}
                    </span>
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 font-mono truncate max-w-[180px]`}>
                    {row.cacheKey}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-800 truncate max-w-[200px]`}>
                    {row.targetLabel || '—'}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-500 truncate max-w-[180px]`}>
                    {row.sourceUrl || '—'}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 tabular-nums`}>
                    <span className="text-green-700">{row.successCount}</span>
                    {' / '}
                    <span className="text-red-600">{row.failCount}</span>
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell}`}>
                    {renderUserAvatar(row.userId, row.userName)}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600 whitespace-nowrap relative`}>
                    {formatDateTime(row.updatedAt)}

                    <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12">
                      {row.successCount > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openDrawer(row, 'share'); }}
                          className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 shadow-sm`}
                          title={t('technical.memoryCacheTab.share.button') || 'Share'}
                        >
                          <Share2 size={14} /> {t('technical.memoryCacheTab.share.button') || 'Share'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setDeleteTarget(row); }}
                        className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-red-600 bg-red-50 border border-red-200 hover:bg-red-100 shadow-sm`}
                        title={t('common.delete') || 'Delete'}
                      >
                        <Trash2 size={14} /> {t('common.delete') || 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="px-6 border-t border-gray-100">
        <CardListFooterPager
          className="border-t-0 p-0 py-3 flex items-center justify-between bg-white"
          totalItems={total}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          labels={{
            showing: t('technical.pagination.showing') || 'Showing',
            to: t('technical.pagination.to') || 'to',
            of: t('technical.pagination.of') || 'of',
            results: t('technical.pagination.results') || 'results',
            page: t('common.page') || 'Page',
            go: t('technical.pagination.go') || 'Go',
          }}
        />
      </div>

      <ConfirmDialog
        isOpen={deleteTarget != null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title={t('technical.memoryCacheTab.deleteTitle') || 'Delete Cache Entry'}
        message={`${t('technical.memoryCacheTab.deleteConfirm') || 'Delete cache entry'} "${deleteTarget?.cacheKey || ''}"?`}
        variant="danger"
      />

      <StandardDrawer
        isOpen={detailTarget != null}
        onClose={closeDrawer}
        title={detailTarget ? cacheTypeLabel(detailTarget.cacheType) : (t('technical.memoryCacheTab.detail.title') || 'Memory Entry')}
        subtitle={detailTarget?.cacheKey}
        headerIcon={<Database size={18} />}
        widthClass="MiddleDrawerWidth"
        headerTabItems={[
          {
            id: 'detail',
            label: t('technical.memoryCacheTab.detail.title') || 'Detail',
            icon: <Database size={15} />,
            isActive: drawerTab === 'detail',
            onClick: () => setDrawerTab('detail')
          },
          {
            id: 'share',
            label: t('technical.memoryCacheTab.share.title') || 'Share',
            icon: <Share2 size={15} />,
            badge: sharedUsers.length > 0 ? String(sharedUsers.length) : undefined,
            isActive: drawerTab === 'share',
            onClick: switchToShareTab,
            disabled: !detailTarget || detailTarget.successCount <= 0
          }
        ]}
        footerDeleteAction={{
          id: 'detail-delete',
          label: t('common.delete') || 'Delete',
          icon: <Trash2 size={16} />,
          onClick: () => {
            if (detailTarget) {
              setDeleteTarget(detailTarget);
              closeDrawer();
            }
          }
        }}
        footerRightActions={drawerTab === 'share' ? [
          {
            id: 'share-confirm',
            label: shareLoading ? (t('common.loading') || 'Loading...') : (t('technical.memoryCacheTab.share.confirm') || 'Share'),
            icon: shareLoading ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />,
            onClick: () => void handleShare(),
            variant: 'primary' as const,
            disabled: shareLoading || shareSelectedIds.length === 0
          }
        ] : []}
      >
        {detailTarget ? (
          drawerTab === 'share' ? (
            <div className="space-y-6">
              <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cacheTypeBadgeClass(detailTarget.cacheType)}`}>
                    {cacheTypeLabel(detailTarget.cacheType)}
                  </span>
                </div>
                <div className="text-sm font-mono text-gray-600 break-all">{detailTarget.cacheKey}</div>
                {detailTarget.targetLabel ? (
                  <div className="text-sm text-gray-700 break-words">{detailTarget.targetLabel}</div>
                ) : null}
              </div>

              <div>
                <MemberMultiSelect
                  members={shareMemberOptions}
                  selectedIds={shareSelectedIds}
                  onChange={setShareSelectedIds}
                  placeholder={t('technical.memoryCacheTab.share.selectMembers') || 'Select members to share with...'}
                  label={t('technical.memoryCacheTab.share.membersLabel') || 'Members'}
                />
              </div>

              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Users size={16} className="text-gray-500" />
                  <span className="text-sm font-medium text-gray-700">
                    {t('technical.memoryCacheTab.share.sharedWith') || 'Shared With'}
                  </span>
                </div>
                {sharedUsersLoading ? (
                  <div className="flex items-center gap-2 text-sm text-gray-500 py-2">
                    <Loader2 size={14} className="animate-spin" />
                    {t('common.loading') || 'Loading...'}
                  </div>
                ) : sharedUsers.length === 0 ? (
                  <div className="text-sm text-gray-400 py-2">
                    {t('technical.memoryCacheTab.share.noSharedYet') || 'Not shared with anyone yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {sharedUsers.map(renderSharedUserAvatar)}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.cacheType') || 'Cache Type'}</div>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cacheTypeBadgeClass(detailTarget.cacheType)}`}>
                    {cacheTypeLabel(detailTarget.cacheType)}
                  </span>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.user') || 'User'}</div>
                  {renderUserAvatar(detailTarget.userId, detailTarget.userName)}
                </div>
                <div className="col-span-2">
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.cacheKey') || 'Cache Key'}</div>
                  <div className="text-sm font-mono text-gray-700 break-all">{detailTarget.cacheKey}</div>
                </div>
                {detailTarget.targetLabel ? (
                  <div className="col-span-2">
                    <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.targetLabel') || 'Target'}</div>
                    <div className="text-sm text-gray-700 break-all">{detailTarget.targetLabel}</div>
                  </div>
                ) : null}
                {detailTarget.sourceUrl ? (
                  <div className="col-span-2">
                    <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.sourceUrl') || 'Source URL'}</div>
                    <a href={detailTarget.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 hover:underline break-all">
                      {detailTarget.sourceUrl}
                    </a>
                  </div>
                ) : null}
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.stats') || 'Success / Fail'}</div>
                  <div className="text-sm tabular-nums">
                    <span className="text-green-700 font-medium">{detailTarget.successCount}</span>
                    <span className="text-gray-400 mx-1">/</span>
                    <span className="text-red-600 font-medium">{detailTarget.failCount}</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.detail.version') || 'Version'}</div>
                  <div className="text-sm text-gray-700 tabular-nums">{detailTarget.version}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.detail.createdAt') || 'Created At'}</div>
                  <div className="text-sm text-gray-600">{formatDateTime(detailTarget.createdAt)}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-gray-500 mb-1">{t('technical.memoryCacheTab.col.updatedAt') || 'Updated At'}</div>
                  <div className="text-sm text-gray-600">{formatDateTime(detailTarget.updatedAt)}</div>
                </div>
              </div>

              <div className="min-w-0 overflow-hidden">
                <div className="text-xs font-medium text-gray-500 mb-2">{t('technical.memoryCacheTab.detail.payload') || 'Payload'}</div>
                {renderPayload(detailTarget.cacheType, detailTarget.payloadJson)}
              </div>
            </div>
          )
        ) : null}
      </StandardDrawer>
    </>
  );
};

export default AutomationMemoryList;
