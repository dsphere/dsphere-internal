import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Eye, Loader2, MonitorPlay } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { BrowserWorkflowRecordingDetail, BrowserWorkflowRecordingSummary, MemberSimpleDirectoryMember } from '../../types';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import { resolvePrivateOssPreviewUrl } from '../uicontrols/PrivateOssFilePreview';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import StandardDrawer from '../uicontrols/StandardDrawer';
import TechnicalMemberAvatar from './TechnicalMemberAvatar';

const formatDateTime = (value?: string) => (value ? new Date(value).toLocaleString() : '-');

const TechnicalAutomationBrowserRecordingPanel: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<BrowserWorkflowRecordingSummary[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<BrowserWorkflowRecordingDetail | null>(null);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [imagePreviewAlt, setImagePreviewAlt] = useState('');
  const [memberDirectory, setMemberDirectory] = useState<MemberSimpleDirectoryMember[]>([]);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.listBrowserWorkflowRecordingsPaged({
        page,
        pageSize,
        ...(user?.id != null ? { userId: String(user.id) } : {})
      });
      setRows(Array.isArray(result?.data) ? result.data : []);
      setTotal(Number(result?.pagination?.total || 0));
    } catch (error) {
      console.error('Failed to load browser recordings:', error);
      showNotification((error as Error)?.message || t('technical.browser.recording.loadFailed') || 'Failed to load recordings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, showNotification, t, user?.id]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const members = await api.getMemberSimpleDirectory();
        if (active) setMemberDirectory(Array.isArray(members) ? members : []);
      } catch {
        if (active) setMemberDirectory([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const openRow = async (id: string) => {
    setDrawerOpen(true);
    setDetail(null);
    try {
      setDetailLoading(true);
      const row = await api.getBrowserWorkflowRecordingById(id);
      setDetail(row);
    } catch (error) {
      showNotification((error as Error)?.message || t('technical.browser.recording.detailFailed') || 'Failed to load recording detail.', 'error');
      setDrawerOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const screenshotSrc = (ossKey: string | null | undefined) => {
    if (!ossKey) return '';
    return resolvePrivateOssPreviewUrl({ filePath: ossKey }, String(user?.id || ''));
  };

  const memberMapByName = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    memberDirectory.forEach((member) => {
      const key = String(member.name || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, member);
      }
    });
    return map;
  }, [memberDirectory]);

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

  return (
    <>
      <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
          <thead>
            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[30%]`}>{t('technical.browser.recording.col.task') || 'Task Description'}</th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[28%]`}>{t('technical.browser.recording.col.websiteUrl') || 'Website URL'}</th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[18%]`}>{t('technical.browser.recording.col.createdAt') || 'Created Time'}</th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[24%]`}>{t('technical.browser.recording.col.createdBy') || 'Created By'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" />
                    {t('common.loading') || 'Loading...'}
                  </span>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  {t('technical.browser.recording.empty') || 'No browser workflow recordings yet.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className={STANDARD_CARD_LIST_STYLES.listRow}
                  onClick={() => void openRow(row.id)}
                >
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} align-top`}>
                    <div className="text-sm font-medium text-gray-800 line-clamp-2">{row.taskDescription || '-'}</div>
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} align-top min-w-0 text-sm`}>
                    {row.websiteUrl ? (
                      <a
                        href={row.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-700 break-all line-clamp-2 inline-flex items-start gap-1 max-w-full"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ExternalLink size={14} className="shrink-0 mt-0.5" aria-hidden />
                        <span className="min-w-0">{row.websiteUrl}</span>
                      </a>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600 whitespace-nowrap`}>
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className={`${STANDARD_CARD_LIST_STYLES.listCell}`}>
                    <TechnicalMemberAvatar
                      name={row.createdByName || '-'}
                      avatarUrl={memberMapByName.get(String(row.createdByName || '').trim().toLowerCase())?.avatarUrl}
                      textClassName="text-sm text-gray-700"
                    />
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

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={() => {
          closeImagePreview();
          setDrawerOpen(false);
          setDetail(null);
        }}
        title={detail?.taskDescription || t('technical.browser.recording.drawerTitle') || 'Workflow Recording'}
        subtitle={detail ? `${t('technical.browser.recording.steps') || 'Steps'}: ${detail.steps?.length ?? 0}` : undefined}
        widthClass="WideDrawerWidth"
        headerIcon={<MonitorPlay size={20} />}
        readOnly
        readOnlyLabel={t('technical.browser.recording.readOnly') || 'View Only'}
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-16 text-gray-500 gap-2">
            <Loader2 size={18} className="animate-spin" />
            {t('common.loading') || 'Loading...'}
          </div>
        ) : !detail ? (
          <div className="text-sm text-gray-500 py-8">{t('technical.browser.recording.noDetail') || 'No data.'}</div>
        ) : (
          <div className="space-y-0">
            {detail.steps.map((step, index) => {
              const src = screenshotSrc(step.screenshotOssKey);
              const isLast = index === detail.steps.length - 1;
              return (
                <div key={`${step.id}-${index}`} className="flex gap-4 pb-8 last:pb-0">
                  <div className="flex flex-col items-center w-6 shrink-0">
                    <div className="w-3 h-3 rounded-full bg-blue-600 ring-4 ring-gray-50 border border-blue-700 mt-1.5" aria-hidden />
                    {!isLast ? <div className="w-px flex-1 bg-gray-200 min-h-[24px] mt-1" aria-hidden /> : null}
                  </div>
                  <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      {t('technical.browser.recording.stepLabel') || 'Step'} {index + 1}
                      {step.recordedAt ? (
                        <span className="ml-2 font-normal normal-case text-gray-400">
                          {formatDateTime(step.recordedAt)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-gray-800 leading-relaxed">{step.stepDescription}</p>
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                          {t('technical.browser.recording.pageUrl') || 'Page URL'}
                        </div>
                        <a
                          href={step.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-blue-600 hover:text-blue-700 break-all inline-flex items-start gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink size={14} className="shrink-0 mt-0.5" />
                          {step.pageUrl}
                        </a>
                      </div>
                      <div className="shrink-0 w-full sm:w-64">
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                          {t('technical.browser.recording.screenshot') || 'Screenshot'}
                        </div>
                        {src ? (
                          <div className="space-y-2">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                openImagePreview(
                                  src,
                                  `${t('technical.browser.recording.screenshot') || 'Screenshot'} ${index + 1}`
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openImagePreview(
                                    src,
                                    `${t('technical.browser.recording.screenshot') || 'Screenshot'} ${index + 1}`
                                  );
                                }
                              }}
                              className="group relative block w-full rounded-lg border border-gray-200 overflow-hidden bg-gray-50 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                              title={t('technical.browser.recording.previewScreenshot') || 'Preview Screenshot'}
                            >
                              <img
                                src={src}
                                alt={`${t('technical.browser.recording.screenshot') || 'Screenshot'} ${index + 1}`}
                                className="w-full h-auto object-cover max-h-48 pointer-events-none"
                                loading="lazy"
                              />
                              <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-colors pointer-events-none">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-gray-800 shadow opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                  <Eye size={14} className="text-blue-600" aria-hidden />
                                  {t('technical.browser.recording.previewScreenshot') || 'Preview Screenshot'}
                                </span>
                              </span>
                            </div>
                            <a
                              href={src}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <ExternalLink size={12} className="shrink-0" aria-hidden />
                              {t('technical.browser.recording.openScreenshotInNewTab') || 'Open In New Tab'}
                            </a>
                          </div>
                        ) : (
                          <div className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg p-4 text-center">
                            {t('technical.browser.recording.noScreenshot') || 'No screenshot captured.'}
                          </div>
                        )}
                      </div>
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
        imageAlt={imagePreviewAlt || t('technical.browser.recording.screenshot') || 'Screenshot'}
        onClose={closeImagePreview}
      />
    </>
  );
};

export default TechnicalAutomationBrowserRecordingPanel;
