import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Database, Eye, ListTodo, Loader2, MonitorPlay } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import type { CliAutomationRunDetail, CliAutomationRunStep, CliAutomationRunSummary, MemberSimpleDirectoryMember } from '../../types';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import { resolvePrivateOssPreviewUrl } from '../uicontrols/PrivateOssFilePreview';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import AutomationMemoryList from './AutomationMemoryList';
import TechnicalAutomationBrowserRecordingPanel from './TechnicalAutomationBrowserRecordingPanel';

const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : '-');

const taskTypeLabel = (t: (k: string) => string, commandName?: string | null) => {
  const c = String(commandName || '').trim().toLowerCase();
  const keys: Record<string, string> = {
    browser: 'technical.automation.taskType.browser',
    computer: 'technical.automation.taskType.computer',
    file: 'technical.automation.taskType.file',
    terminal: 'technical.automation.taskType.terminal',
    navigate: 'technical.automation.taskType.navigate',
    extractor: 'technical.automation.taskType.extractor',
    crawl: 'technical.automation.taskType.crawl',
    'crawl-html': 'technical.automation.taskType.crawlHtml',
    'coding-agent': 'technical.automation.taskType.codingAgent',
    'code-plan': 'technical.automation.taskType.codePlan'
  };
  const key = keys[c];
  if (key) {
    const tr = t(key);
    return tr && tr !== key ? tr : commandName || '-';
  }
  return commandName || '-';
};

const statusLabel = (t: (k: string) => string, status: string) => {
  const s = String(status || '').toLowerCase();
  const key = `technical.automation.status.${s}`;
  const tr = t(key);
  return tr && tr !== key ? tr : status || '-';
};

const statusBadgeClass = (status: string) => {
  const s = String(status || '').toLowerCase();
  if (s === 'succeeded') return 'bg-green-50 text-green-800 border-green-200';
  if (s === 'failed') return 'bg-red-50 text-red-800 border-red-200';
  if (s === 'partial') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-gray-50 text-gray-700 border-gray-200';
};

const TechnicalAutomationTasksTab: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const [innerTab, setInnerTab] = useState('tasks');
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<CliAutomationRunSummary[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<CliAutomationRunDetail | null>(null);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [imagePreviewAlt, setImagePreviewAlt] = useState('');
  const [members, setMembers] = useState<MemberSimpleDirectoryMember[]>([]);

  useEffect(() => {
    api.getMemberSimpleDirectory().then((list) => setMembers(Array.isArray(list) ? list : [])).catch(() => null);
  }, []);

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    for (const m of members) {
      map.set(String(m.id), m);
    }
    return map;
  }, [members]);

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

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.listCliAutomationRunsPaged({
        page,
        pageSize,
        ...(user?.id != null ? { userId: String(user.id) } : {})
      });
      setRows(Array.isArray(result?.data) ? result.data : []);
      setTotal(Number(result?.pagination?.total || 0));
    } catch (error) {
      console.error('Failed to load automation runs:', error);
      showNotification((error as Error)?.message || t('technical.automation.loadFailed') || 'Failed to load runs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, showNotification, t, user?.id]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openRow = async (sessionId: string) => {
    setDrawerOpen(true);
    setDetail(null);
    try {
      setDetailLoading(true);
      const row = await api.getCliAutomationRunDetail(sessionId);
      setDetail(row);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.automation.detailFailed') || 'Failed to load detail.', 'error');
      setDrawerOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const screenshotSrc = (step: CliAutomationRunStep) => {
    const path = String(step.screenshotFilePath || '').trim();
    const url = String(step.screenshotFileUrl || '').trim();
    if (path) {
      return resolvePrivateOssPreviewUrl({ filePath: path, fileUrl: url || undefined }, String(user?.id || ''));
    }
    if (url) return url;
    return '';
  };

  const closeImagePreview = useCallback(() => {
    setImagePreviewOpen(false);
    setImagePreviewUrl('');
    setImagePreviewAlt('');
  }, []);

  const openImagePreview = useCallback((url: string, alt: string) => {
    if (!url) return;
    setImagePreviewUrl(url);
    setImagePreviewAlt(alt);
    setImagePreviewOpen(true);
  }, []);

  const automationTabs = useMemo(() => [
    { id: 'tasks', label: t('technical.automation.title') || 'Automation Tasks', icon: <ListTodo size={15} /> },
    { id: 'recordings', label: t('technical.browser.recording.title') || 'Browser Recording', icon: <MonitorPlay size={15} /> },
    { id: 'memory', label: t('technical.memoryCacheTab.title') || 'Memory', icon: <Database size={15} /> }
  ], [t]);

  return (
    <>
      <StandardCardList
        title={t('technical.automation.title') || 'Automation Tasks'}
        subtitle={t('technical.automation.subtitle') || 'CLI automation runs from dsphere-cli.'}
        titleIcon={<ListTodo className="text-indigo-600" size={20} />}
        tabs={automationTabs}
        activeTab={innerTab}
        onTabChange={setInnerTab}
      >
        {innerTab === 'memory' ? (
          <AutomationMemoryList members={members} memberMap={memberMap} />
        ) : innerTab === 'recordings' ? (
          <TechnicalAutomationBrowserRecordingPanel />
        ) : (
          <>
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
              <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                <thead>
                  <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[16%]`}>{t('technical.automation.col.startedAt') || 'Started At'}</th>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[12%]`}>{t('technical.automation.col.taskType') || 'Task Type'}</th>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[28%] text-center`}>{t('technical.automation.col.goal') || 'Goal'}</th>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[10%]`}>{t('technical.automation.col.steps') || 'Steps'}</th>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[12%]`}>{t('technical.automation.col.user') || 'User'}</th>
                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[22%]`}>{t('technical.automation.col.status') || 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                        <span className="inline-flex items-center gap-2">
                          <Loader2 size={16} className="animate-spin" />
                          {t('common.loading') || 'Loading...'}
                        </span>
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                        {t('technical.automation.empty') || 'No automation runs yet.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr
                        key={row.sessionId}
                        className={STANDARD_CARD_LIST_STYLES.listRow}
                        onClick={() => void openRow(row.sessionId)}
                      >
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600 whitespace-nowrap`}>
                          {formatDateTime(row.startedAt)}
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-800`}>
                          {taskTypeLabel(t, row.commandName)}
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} align-middle text-center`}>
                          <div className="text-sm text-gray-800 line-clamp-2 break-words text-center">{row.goalKey || '—'}</div>
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700 tabular-nums`}>
                          {row.eventCount}
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell}`}>
                          {renderUserAvatar(row.userId, row.userName)}
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell}`}>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(row.status)}`}
                          >
                            {statusLabel(t, row.status)}
                          </span>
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
          </>
        )}
      </StandardCardList>

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={() => {
          closeImagePreview();
          setDrawerOpen(false);
          setDetail(null);
        }}
        title={detail ? taskTypeLabel(t, detail.commandName) : t('technical.automation.drawerTitle') || 'Automation Run'}
        subtitle={
          detail
            ? `${detail.goalKey || detail.sessionId} · ${t('technical.automation.col.steps') || 'Steps'}: ${detail.steps?.length ?? 0}`
            : undefined
        }
        widthClass="WideDrawerWidth"
        headerIcon={<ListTodo size={20} />}
        readOnly
        readOnlyLabel={t('technical.automation.readOnly') || 'View Only'}
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-16 text-gray-500 gap-2">
            <Loader2 size={18} className="animate-spin" />
            {t('common.loading') || 'Loading...'}
          </div>
        ) : !detail ? (
          <div className="text-sm text-gray-500 py-8">{t('technical.automation.noDetail') || 'No data.'}</div>
        ) : (
          <div className="space-y-0">
            {detail.steps.map((step, index) => {
              const src = screenshotSrc(step);
              const isLast = index === detail.steps.length - 1;
              const stepTitle =
                step.step != null && String(step.step).trim() !== ''
                  ? `${t('technical.automation.stepLabel') || 'Step'} ${step.step}`
                  : `${t('technical.automation.stepLabel') || 'Step'} ${index + 1}`;
              return (
                <div key={`${step.interactionId}-${index}`} className="flex gap-4 pb-8 last:pb-0">
                  <div className="flex flex-col items-center w-6 shrink-0">
                    <div className="w-3 h-3 rounded-full bg-blue-600 ring-4 ring-gray-50 border border-blue-700 mt-1.5" aria-hidden />
                    {!isLast ? <div className="w-px flex-1 bg-gray-200 min-h-[24px] mt-1" aria-hidden /> : null}
                  </div>
                  <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      {stepTitle}
                      <span className="ml-2 font-normal normal-case text-gray-400">
                        {step.createdAt ? formatDateTime(step.createdAt) : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-gray-600">
                      <span className="inline-flex rounded-md bg-gray-100 px-2 py-0.5">
                        {t('technical.automation.eventType') || 'Event'}: {step.eventType}
                      </span>
                      {step.modelLabel ? (
                        <span className="inline-flex rounded-md bg-indigo-50 text-indigo-800 px-2 py-0.5">
                          {t('technical.automation.model') || 'AI Model'}: {step.modelLabel}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap break-words">{step.summary}</p>
                    <div className="shrink-0 w-full max-w-md">
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                        {t('technical.automation.screenshot') || 'Screenshot'}
                      </div>
                      {src ? (
                        <div
                          role="button"
                          tabIndex={0}
                          className="group block w-full text-left rounded-lg border border-gray-200 overflow-hidden hover:border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          onClick={() =>
                            openImagePreview(
                              src,
                              `${t('technical.automation.previewScreenshot') || 'Screenshot'} ${index + 1}`
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openImagePreview(
                                src,
                                `${t('technical.automation.previewScreenshot') || 'Screenshot'} ${index + 1}`
                              );
                            }
                          }}
                        >
                          <img src={src} alt="" className="w-full h-36 object-cover bg-gray-50" />
                          <div className="flex items-center gap-1 px-2 py-1.5 text-xs text-blue-700 bg-blue-50/80">
                            <Eye size={14} aria-hidden />
                            {t('technical.automation.previewScreenshot') || 'Preview'}
                          </div>
                        </div>
                      ) : step.screenshotPath ? (
                        <p className="text-xs text-gray-500">{step.screenshotPath}</p>
                      ) : (
                        <p className="text-xs text-gray-400">{t('technical.automation.noScreenshot') || 'No screenshot.'}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </StandardDrawer>

      <ImagePreviewOverlay
        isOpen={imagePreviewOpen}
        imageUrl={imagePreviewUrl}
        imageAlt={imagePreviewAlt || t('technical.automation.screenshot') || 'Screenshot'}
        onClose={closeImagePreview}
      />
    </>
  );
};

export default TechnicalAutomationTasksTab;
