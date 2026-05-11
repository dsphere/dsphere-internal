import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  AlertCircle,
  ArrowLeft,
  CheckSquare2,
  Forward,
  Image,
  Mail,
  MailCheck,
  MailOpen,
  Reply,
  Square,
  Star,
  Trash2
} from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatDistanceToNow } from 'date-fns';
import { api } from '../../services/api';
import UiButton from '../uicontrols/UiButton';
import EmailCompose from './EmailCompose.tsx';
import MailboxActionToast from './components/MailboxActionToast';

interface EmailLabel {
  id: number;
  displayName: string;
}

interface Email {
  id: number;
  uid: number;
  messageId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  body: string;
  snippet?: string;
  flags: string[];
  labels?: EmailLabel[];
  categoryKey?: string;
  threadId?: number | null;
  isRead: boolean;
  hasAttachments: boolean;
  folderPath?: string;
}

interface EmailFolderLite {
  path: string;
  type?: string;
  name?: string;
}

interface EmailInboxProps {
  folderPath?: string;
  availableFolders?: EmailFolderLite[];
  categoryKey?: string;
  labelId?: number | null;
  globalSearchKeyword?: string;
  refreshToken?: number;
}

interface EmailListPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface ComposeContext {
  mode: 'new' | 'reply' | 'forward';
  to: string;
  subject: string;
  body?: string;
}

interface ContextMenuState {
  x: number;
  y: number;
  emailId: number;
  showMoveMenu: boolean;
}

interface ActionToastState {
  type: 'success' | 'error';
  message: string;
}

type DensityMode = 'comfortable' | 'compact';

const DENSITY_STORAGE_KEY = 'mailbox.inbox.density';
const FLAG_STARRED = '\\Flagged';

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object') {
    const candidate = error as { error?: string; message?: string };
    if (candidate.error) return candidate.error;
    if (candidate.message) return candidate.message;
  }
  return fallback;
};

const parseEmailAddress = (emailStr: string) => {
  const match = emailStr.match(/^(.+?)\s*<(.+?)>$/);
  if (match) return { name: match[1].trim(), email: match[2].trim() };
  return { name: emailStr, email: emailStr };
};

const isHtmlContent = (text: string): boolean => /<[a-z][\s\S]*>/i.test(text);
const hasExternalImages = (html: string): boolean => /<img\s+[^>]*src\s*=\s*["']https?:\/\/[^"']*["']/i.test(html);

const sanitizeHtml = (html: string, allowExternalImages = false): string => {
  let sanitized = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/on\w+\s*=\s*[^\s>]*/gi, '')
    .replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"')
    .replace(/href\s*=\s*["']data:[^"']*["']/gi, 'href="#"')
    .replace(/<form\b[^>]*>/gi, '<div>')
    .replace(/<\/form>/gi, '</div>')
    .replace(/<(iframe|object|embed)\b[^>]*>.*?<\/\1>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '');

  if (!allowExternalImages) {
    sanitized = sanitized.replace(
      /<img\s+([^>]*)src\s*=\s*["'](https?:\/\/[^"']*)["']([^>]*)>/gi,
      '<div style="background: #f1f5f9; border: 2px dashed #cbd5e1; padding: 20px; margin: 10px 0; border-radius: 8px; text-align: center; color: #64748b;"><div style="font-size: 14px; font-weight: 500;">External image blocked</div><div style="font-size: 12px; margin-top: 4px;">Click Load Images to display</div></div>'
    );
  }

  return sanitized;
};

const stripHtmlTags = (html: string): string => {
  if (typeof document === 'undefined') return html;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp.textContent || tmp.innerText || '';
};

const EmailInbox: React.FC<EmailInboxProps> = ({
  folderPath = 'INBOX',
  availableFolders = [],
  categoryKey = 'all',
  labelId = null,
  globalSearchKeyword = '',
  refreshToken = 0
}) => {
  const { t } = useLanguage();
  const [emails, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const [selectedEmailIds, setSelectedEmailIds] = useState<number[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchMoveTargetFolder, setBatchMoveTargetFolder] = useState('');
  const [readerEmailId, setReaderEmailId] = useState<number | null>(null);
  const [showExternalImages, setShowExternalImages] = useState(false);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeContext, setComposeContext] = useState<ComposeContext>({
    mode: 'new',
    to: '',
    subject: '',
    body: ''
  });
  const [pagination, setPagination] = useState<EmailListPagination>({
    page: 1,
    pageSize: 30,
    total: 0,
    totalPages: 1
  });
  const [density, setDensity] = useState<DensityMode>(() => {
    if (typeof window === 'undefined') return 'comfortable';
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return saved === 'compact' ? 'compact' : 'comfortable';
  });
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const contextMoveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const contextMoveMenuRef = useRef<HTMLDivElement | null>(null);
  const actionToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveSearchKeyword = useMemo(() => String(globalSearchKeyword || '').trim(), [globalSearchKeyword]);
  const selectedIdSet = useMemo(() => new Set(selectedEmailIds), [selectedEmailIds]);
  const hasMore = pagination.page < pagination.totalPages;
  const readerEmail = useMemo(() => emails.find((email) => email.id === readerEmailId) || null, [emails, readerEmailId]);

  const closeContextMenu = () => setContextMenu(null);

  const clearActionToast = useCallback(() => {
    if (actionToastTimerRef.current) {
      clearTimeout(actionToastTimerRef.current);
      actionToastTimerRef.current = null;
    }
    setActionToast(null);
  }, []);

  const showActionToast = useCallback((type: ActionToastState['type'], message: string, durationMs = 2600) => {
    setActionToast({ type, message });
    if (actionToastTimerRef.current) {
      clearTimeout(actionToastTimerRef.current);
    }
    actionToastTimerRef.current = setTimeout(() => {
      setActionToast(null);
      actionToastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
  }, [density]);

  useEffect(() => {
    return () => {
      if (actionToastTimerRef.current) {
        clearTimeout(actionToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!Array.isArray(availableFolders) || availableFolders.length === 0) {
      setBatchMoveTargetFolder('');
      return;
    }
    setBatchMoveTargetFolder((prev) => {
      if (prev && availableFolders.some((folder) => folder.path === prev)) {
        return prev;
      }
      return availableFolders[0].path;
    });
  }, [availableFolders]);

  const loadEmails = async (targetPage = 1, append = false) => {
    const loadingSetter = append ? setLoadingMore : setLoading;
    try {
      loadingSetter(true);
      if (!append) {
        setError(null);
      }
      clearActionToast();
      const response = await api.getMailboxEmails({
        page: targetPage,
        pageSize: pagination.pageSize,
        q: effectiveSearchKeyword,
        folderPath,
        categoryKey: categoryKey === 'all' ? undefined : categoryKey,
        labelId: labelId || undefined
      });
      const incoming = Array.isArray(response?.emails) ? response.emails : [];
      const nextPagination = response?.pagination || {
        page: targetPage,
        pageSize: pagination.pageSize,
        total: incoming.length,
        totalPages: 1
      };

      setEmails((prev) => {
        if (!append) return incoming;
        const seen = new Set(prev.map((email) => email.id));
        const merged = [...prev];
        incoming.forEach((email) => {
          if (!seen.has(email.id)) merged.push(email);
        });
        return merged;
      });

      setPagination({
        page: nextPagination.page || targetPage,
        pageSize: nextPagination.pageSize || pagination.pageSize,
        total: nextPagination.total || 0,
        totalPages: nextPagination.totalPages || 1
      });

      if (!append) {
        setSelectedEmailIds([]);
        setReaderEmailId(null);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, t('email.status.loadEmailsFailed')));
    } finally {
      loadingSetter(false);
    }
  };

  useEffect(() => {
    setReaderEmailId(null);
    setSelectedEmailIds([]);
    setShowExternalImages(false);
    closeContextMenu();
    void loadEmails(1, false);
  }, [folderPath, categoryKey, labelId, effectiveSearchKeyword, refreshToken]);

  useEffect(() => {
    if (!readerEmail) {
      setShowExternalImages(false);
    }
  }, [readerEmail]);

  const removeEmailsFromState = (ids: number[]) => {
    if (ids.length === 0) return;
    const target = new Set(ids);
    setEmails((prev) => prev.filter((email) => !target.has(email.id)));
    setSelectedEmailIds((prev) => prev.filter((id) => !target.has(id)));
    setPagination((prev) => {
      const nextTotal = Math.max(0, prev.total - ids.length);
      const nextPages = Math.max(1, Math.ceil(nextTotal / Math.max(1, prev.pageSize)));
      const nextPage = Math.min(prev.page, nextPages);
      return {
        ...prev,
        total: nextTotal,
        totalPages: nextPages,
        page: nextPage
      };
    });
    if (readerEmailId && target.has(readerEmailId)) {
      setReaderEmailId(null);
    }
  };

  const updateEmailInState = (emailId: number, updater: (email: Email) => Email) => {
    setEmails((prev) => prev.map((email) => (email.id === emailId ? updater(email) : email)));
  };

  const resolveFolderPathByType = (folderType: string, fallbackPath: string) => {
    const target = availableFolders.find((folder) => String(folder.type || '').toLowerCase() === folderType.toLowerCase());
    return target?.path || fallbackPath;
  };

  const handleToggleRead = async (email: Email, nextRead?: boolean, options?: { silent?: boolean }) => {
    const isRead = typeof nextRead === 'boolean' ? nextRead : !email.isRead;
    try {
      clearActionToast();
      const result = await api.setEmailReadStatus(email.id, isRead);
      const resolvedRead = typeof result?.isRead === 'boolean' ? result.isRead : isRead;
      updateEmailInState(email.id, (row) => ({
        ...row,
        isRead: resolvedRead,
        flags: Array.isArray(result.flags) ? result.flags : row.flags
      }));
      if (!options?.silent) {
        showActionToast('success', resolvedRead ? t('email.inbox.markedRead') : t('email.inbox.markedUnread'));
      }
    } catch (err: unknown) {
      showActionToast('error', getErrorMessage(err, resolvedRead ? t('email.inbox.failedToMarkRead') : t('email.inbox.failedToMarkUnread')), 4200);
    }
  };

  const handleToggleStar = async (email: Email, nextStar?: boolean) => {
    const isStarred = email.flags.includes(FLAG_STARRED);
    const targetStar = typeof nextStar === 'boolean' ? nextStar : !isStarred;
    try {
      clearActionToast();
      const result = await api.setEmailStarStatus(email.id, targetStar);
      updateEmailInState(email.id, (row) => ({
        ...row,
        flags: Array.isArray(result.flags) ? result.flags : row.flags
      }));
      showActionToast('success', targetStar ? t('email.inbox.starred') : t('email.inbox.starRemoved'));
    } catch (err: unknown) {
      showActionToast('error', getErrorMessage(err, t('email.inbox.failedToUpdateStar')), 4200);
    }
  };

  const handleMoveToFolder = async (email: Email, targetFolderPath: string) => {
    try {
      clearActionToast();
      await api.moveEmailToFolder(email.id, targetFolderPath);
      if (String(email.folderPath || '').trim() !== String(targetFolderPath || '').trim()) {
        removeEmailsFromState([email.id]);
      }
      showActionToast('success', t('email.inbox.movedSuccess'));
    } catch (err: unknown) {
      showActionToast('error', getErrorMessage(err, t('email.inbox.failedToMove')), 4200);
    }
  };

  const handleMoveToArchive = async (email: Email) => {
    const archivePath = resolveFolderPathByType('archive', 'Archive');
    await handleMoveToFolder(email, archivePath);
  };

  const handleMoveToTrash = async (email: Email) => {
    try {
      clearActionToast();
      await api.moveEmailToTrash(email.id);
      removeEmailsFromState([email.id]);
      showActionToast('success', t('email.inbox.movedToTrash'));
    } catch (err: unknown) {
      showActionToast('error', getErrorMessage(err, t('email.inbox.failedToMoveToTrash')), 4200);
    }
  };

  const runBatchAction = async (
    action: 'mark_read' | 'mark_unread' | 'star' | 'unstar' | 'archive' | 'trash' | 'move',
    options: { targetFolderPath?: string } = {}
  ) => {
    if (selectedEmailIds.length === 0) return;
    if (action === 'move' && !String(options.targetFolderPath || '').trim()) {
      showActionToast('error', t('email.inbox.selectTargetFolder'), 4200);
      return;
    }
    setBatchLoading(true);
    try {
      clearActionToast();
      const result = await api.runBatchEmailAction({
        action,
        emailIds: selectedEmailIds,
        targetFolderPath: options.targetFolderPath
      });
      const failedIds = new Set<number>(
        Array.isArray(result?.results)
          ? result.results
              .filter((item: any) => item && item.success === false)
              .map((item: any) => Number(item.emailId))
              .filter((id: number) => Number.isFinite(id) && id > 0)
          : []
      );
      const succeededIds = selectedEmailIds.filter((id) => !failedIds.has(id));
      const succeededSet = new Set(succeededIds);

      if (action === 'archive' || action === 'trash' || action === 'move') {
        removeEmailsFromState(succeededIds);
      } else if (action === 'mark_read' || action === 'mark_unread') {
        const nextRead = action === 'mark_read';
        setEmails((prev) => prev.map((email) => (
          succeededSet.has(email.id) ? { ...email, isRead: nextRead } : email
        )));
      } else if (action === 'star' || action === 'unstar') {
        const targetFlagState = action === 'star';
        setEmails((prev) => prev.map((email) => {
          if (!succeededSet.has(email.id)) return email;
          const nextFlags = targetFlagState
            ? Array.from(new Set([...(email.flags || []), FLAG_STARRED]))
            : (email.flags || []).filter((flag) => flag !== FLAG_STARRED);
          return { ...email, flags: nextFlags };
        }));
      }
      setSelectedEmailIds(Array.from(failedIds));
      if (Number(result?.failed || 0) > 0) {
        const firstFailure = Array.isArray(result?.results) ? result.results.find((item: any) => item && item.success === false) : null;
        const failureMessage = firstFailure?.error ? ` (${firstFailure.error})` : '';
        showActionToast('error', t('email.inbox.batchActionsFailed', { failed: result.failed, total: result.total, reason: failureMessage }), 4200);
      } else {
        showActionToast('success', t('email.inbox.batchComplete'));
      }
    } catch (err: unknown) {
      showActionToast('error', getErrorMessage(err, t('email.inbox.failedToRunBatch')), 4200);
    } finally {
      setBatchLoading(false);
    }
  };

  const openReplyComposer = (email: Email) => {
    const sender = parseEmailAddress(email.from);
    setComposeContext({
      mode: 'reply',
      to: sender.email,
      subject: email.subject || '',
      body: `<p></p><hr/><p>${email.body || ''}</p>`
    });
    setIsComposeOpen(true);
  };

  const openForwardComposer = (email: Email) => {
    setComposeContext({
      mode: 'forward',
      to: '',
      subject: `Fwd: ${email.subject || '(No Subject)'}`,
      body: `<p></p><hr/><p>${email.body || ''}</p>`
    });
    setIsComposeOpen(true);
  };

  const openContextMenu = (event: React.MouseEvent<HTMLDivElement>, email: Email) => {
    event.preventDefault();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      emailId: email.id,
      showMoveMenu: false
    });
  };

  const openEmailReader = (email: Email) => {
    setReaderEmailId(email.id);
    closeContextMenu();
    if (!email.isRead) {
      void handleToggleRead(email, true, { silent: true });
    }
  };

  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeContextMenu();
    };
    const onPointerDown = (event: MouseEvent) => {
      if (!contextMenuRef.current) return;
      if (contextMenuRef.current.contains(event.target as Node)) return;
      closeContextMenu();
    };
    const onScroll = (event: Event) => {
      if (!contextMenuRef.current) {
        closeContextMenu();
        return;
      }
      if (contextMenuRef.current.contains(event.target as Node)) {
        return;
      }
      closeContextMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [contextMenu]);

  const onListScroll = () => {
    if (!listRef.current || loading || loadingMore || !hasMore) return;
    const { scrollTop, clientHeight, scrollHeight } = listRef.current;
    if (scrollHeight - (scrollTop + clientHeight) > 220) return;
    void loadEmails(pagination.page + 1, true);
  };

  const toggleRowSelection = (emailId: number) => {
    setSelectedEmailIds((prev) => {
      if (prev.includes(emailId)) return prev.filter((id) => id !== emailId);
      return [...prev, emailId];
    });
  };

  const toggleSelectCurrentList = () => {
    const currentIds = emails.map((email) => email.id);
    const allSelected = currentIds.length > 0 && currentIds.every((id) => selectedIdSet.has(id));
    if (allSelected) {
      setSelectedEmailIds((prev) => prev.filter((id) => !currentIds.includes(id)));
      return;
    }
    setSelectedEmailIds((prev) => Array.from(new Set([...prev, ...currentIds])));
  };

  const rowPaddingClass = density === 'compact' ? 'py-1.5' : 'py-2.5';
  const senderClass = density === 'compact' ? 'w-52' : 'w-64';
  const snippetLength = density === 'compact' ? 90 : 160;
  const contextEmail = contextMenu ? emails.find((email) => email.id === contextMenu.emailId) || null : null;
  const selectedIsStarred = Boolean(readerEmail?.flags?.includes(FLAG_STARRED));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full mx-auto mb-3" />
          <p className="text-sm text-gray-600">{t('email.inbox.loadingEmails')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-md">
          <div className="p-4 bg-red-50 rounded-full mb-4 inline-block">
            <AlertCircle size={42} className="text-red-500" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">{t('email.inbox.failedToLoad')}</h3>
          <p className="text-sm text-gray-600 mb-4">{error}</p>
          <UiButton
            type="button"
            onClick={() => void loadEmails(1, false)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t('email.inbox.tryAgain')}
          </UiButton>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-0 flex flex-col overflow-hidden bg-white">
      <div className="shrink-0 border-b border-gray-200 bg-gray-50/90 px-3 py-2 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <UiButton
              type="button"
              onClick={toggleSelectCurrentList}
              className="p-1 rounded text-gray-600 hover:bg-gray-200"
              title="Select current list"
            >
              {emails.length > 0 && emails.every((email) => selectedIdSet.has(email.id))
                ? <CheckSquare2 size={16} />
                : <Square size={16} />}
            </UiButton>
            <div className="text-xs text-gray-600">
              <span className="font-semibold">{pagination.total}</span> {t('email.inbox.emails')}
              {effectiveSearchKeyword ? <span className="ml-2 text-gray-500">{t('email.inbox.forKeyword', { keyword: effectiveSearchKeyword })}</span> : null}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <UiButton
              type="button"
              onClick={() => setDensity('comfortable')}
              className={`px-2 py-1 text-xs rounded border ${density === 'comfortable' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              {t('email.inbox.comfortable')}
            </UiButton>
            <UiButton
              type="button"
              onClick={() => setDensity('compact')}
              className={`px-2 py-1 text-xs rounded border ${density === 'compact' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              {t('email.inbox.compact')}
            </UiButton>
          </div>
        </div>

        {selectedEmailIds.length > 0 ? (
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-xs text-gray-600 mr-1">{t('email.inbox.selected', { n: selectedEmailIds.length })}</span>
            <UiButton type="button" onClick={() => void runBatchAction('mark_read')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.read')}</UiButton>
            <UiButton type="button" onClick={() => void runBatchAction('mark_unread')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.unread')}</UiButton>
            <UiButton type="button" onClick={() => void runBatchAction('star')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.star')}</UiButton>
            <UiButton type="button" onClick={() => void runBatchAction('unstar')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.unstar')}</UiButton>
            <UiButton type="button" onClick={() => void runBatchAction('archive')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.archive')}</UiButton>
            <UiButton type="button" onClick={() => void runBatchAction('trash')} disabled={batchLoading} className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t('email.inbox.trash')}</UiButton>
            <select
              value={batchMoveTargetFolder}
              onChange={(event) => setBatchMoveTargetFolder(event.target.value)}
              className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 bg-white"
              aria-label="Batch move target folder"
              disabled={batchLoading || availableFolders.length === 0}
            >
              {availableFolders.length === 0 ? <option value="">{t('email.inbox.noFolders')}</option> : null}
              {availableFolders.map((folder) => (
                <option key={folder.path} value={folder.path}>
                  {folder.name || folder.path}
                </option>
              ))}
            </select>
            <UiButton
              type="button"
              onClick={() => void runBatchAction('move', { targetFolderPath: batchMoveTargetFolder })}
              disabled={batchLoading || !batchMoveTargetFolder}
              className="px-2 py-1 text-xs rounded border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              {t('email.inbox.move')}
            </UiButton>
          </div>
        ) : null}
      </div>

      <div ref={listRef} onScroll={onListScroll} className="flex-1 min-h-0 overflow-y-auto bg-white">
        {emails.length === 0 ? (
          <div className="h-full flex items-center justify-center px-6">
            <div className="text-center max-w-sm">
              <div className="p-4 bg-gray-50 rounded-full mb-4 inline-block">
                <Mail size={36} className="text-gray-300" />
              </div>
              <h3 className="text-base font-semibold text-gray-800 mb-1">{t('email.inbox.noEmails')}</h3>
              <p className="text-sm text-gray-600">{t('email.inbox.noEmailsFound')}</p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {emails.map((email) => {
              const from = parseEmailAddress(email.from);
              const isStarred = email.flags.includes(FLAG_STARRED);
              const checked = selectedIdSet.has(email.id);
              return (
                <div
                  key={email.id}
                  onClick={() => openEmailReader(email)}
                  onContextMenu={(event) => openContextMenu(event, email)}
                  className={`group px-3 ${rowPaddingClass} cursor-pointer transition-colors ${!email.isRead ? 'bg-blue-50/30' : ''} hover:bg-gray-50`}
                >
                  <div className="flex items-center gap-2">
                    <UiButton
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleRowSelection(email.id);
                      }}
                      className="p-0.5 rounded text-gray-500 hover:bg-gray-200"
                      title="Select email"
                    >
                      {checked ? <CheckSquare2 size={14} /> : <Square size={14} />}
                    </UiButton>
                    <UiButton
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleToggleStar(email);
                      }}
                      className={`p-0.5 rounded ${isStarred ? 'text-amber-500' : 'text-gray-300 hover:text-amber-500'}`}
                      title={isStarred ? t('email.inbox.unstar') : t('email.inbox.star')}
                    >
                      <Star size={14} className={isStarred ? 'fill-amber-400' : ''} />
                    </UiButton>
                    <div className={`truncate text-sm ${senderClass} ${!email.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'}`}>
                      {from.name}
                    </div>
                    <div className={`min-w-0 flex-1 text-sm truncate ${!email.isRead ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                      {email.subject || t('email.inbox.noSubject')}
                      <span className="text-gray-500 font-normal ml-2">
                        - {(email.snippet || stripHtmlTags(email.body)).substring(0, snippetLength)}
                      </span>
                    </div>
                    <div className="relative shrink-0 w-[140px] h-6 flex items-center justify-end">
                      <span className="text-xs text-gray-500 whitespace-nowrap transition-opacity duration-100 group-hover:opacity-0">
                        {formatDistanceToNow(new Date(email.date), { addSuffix: true })}
                      </span>
                      <div className="absolute inset-y-0 right-0 flex items-center gap-0.5 opacity-0 pointer-events-none transition-opacity duration-100 group-hover:opacity-100 group-hover:pointer-events-auto">
                        <UiButton
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void handleToggleRead(email);
                          }}
                          className="p-1 rounded hover:bg-gray-200 text-gray-600"
                          title={email.isRead ? t('email.inbox.unread') : t('email.inbox.read')}
                        >
                          {email.isRead ? <MailOpen size={14} /> : <MailCheck size={14} />}
                        </UiButton>
                        <UiButton
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void handleMoveToArchive(email);
                          }}
                          className="p-1 rounded hover:bg-gray-200 text-gray-600"
                          title={t('email.inbox.archive')}
                        >
                          <Archive size={14} />
                        </UiButton>
                        <UiButton
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void handleMoveToTrash(email);
                          }}
                          className="p-1 rounded hover:bg-gray-200 text-gray-600"
                          title={t('email.inbox.moveToTrash')}
                        >
                          <Trash2 size={14} />
                        </UiButton>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {loadingMore ? (
              <div className="py-3 text-center text-sm text-gray-500">{t('email.inbox.loadingMore')}</div>
            ) : null}
          </div>
        )}
      </div>

      {readerEmail ? (
        <div className="absolute inset-0 z-20 bg-white flex flex-col">
          <div className="shrink-0 px-4 py-2 border-b border-gray-200 bg-gray-50/90 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <UiButton
                type="button"
                onClick={() => setReaderEmailId(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-gray-200 text-gray-700 hover:bg-gray-100"
              >
                <ArrowLeft size={14} />
                {t('email.inbox.back')}
              </UiButton>
              <UiButton
                type="button"
                onClick={() => void handleToggleRead(readerEmail)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                title={readerEmail.isRead ? 'Mark as unread' : 'Mark as read'}
              >
                {readerEmail.isRead ? <MailOpen size={15} /> : <MailCheck size={15} />}
              </UiButton>
              <UiButton
                type="button"
                onClick={() => void handleToggleStar(readerEmail)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                title={selectedIsStarred ? 'Remove star' : 'Star'}
              >
                <Star size={15} className={selectedIsStarred ? 'fill-amber-400 text-amber-500' : ''} />
              </UiButton>
              <UiButton
                type="button"
                onClick={() => void handleMoveToArchive(readerEmail)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                title="Archive"
              >
                <Archive size={15} />
              </UiButton>
              <UiButton
                type="button"
                onClick={() => void handleMoveToTrash(readerEmail)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-100"
                title="Move to trash"
              >
                <Trash2 size={15} />
              </UiButton>
            </div>
            <div className="flex items-center gap-2">
              <UiButton
                type="button"
                onClick={() => openReplyComposer(readerEmail)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-gray-200 text-gray-700 hover:bg-gray-100"
              >
                <Reply size={14} />
                {t('email.inbox.reply')}
              </UiButton>
              <UiButton
                type="button"
                onClick={() => openForwardComposer(readerEmail)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-gray-200 text-gray-700 hover:bg-gray-100"
              >
                <Forward size={14} />
                {t('email.inbox.forward')}
              </UiButton>
            </div>
          </div>

          <div className="shrink-0 px-5 py-3 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-900 mb-2">{readerEmail.subject || t('email.inbox.noSubject')}</h2>
            <div className="flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0 truncate text-gray-700">
                <span className="font-semibold text-gray-900">{parseEmailAddress(readerEmail.from).name}</span>
                <span className="mx-2 text-gray-400">|</span>
                <span>{parseEmailAddress(readerEmail.from).email}</span>
              </div>
              <span className="shrink-0 text-xs text-gray-500">{new Date(readerEmail.date).toLocaleString()}</span>
            </div>
          </div>

          {isHtmlContent(readerEmail.body) && hasExternalImages(readerEmail.body) && !showExternalImages ? (
            <div className="shrink-0 bg-amber-50 border-b border-amber-200 px-6 py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Image size={18} className="text-amber-600" />
                <div>
                  <div className="text-sm font-medium text-amber-900">{t('email.inbox.externalImagesBlocked')}</div>
                  <div className="text-xs text-amber-700">{t('email.inbox.imagesHidden')}</div>
                </div>
              </div>
              <UiButton
                type="button"
                onClick={() => setShowExternalImages(true)}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors text-sm font-medium"
              >
                {t('email.inbox.loadImages')}
              </UiButton>
            </div>
          ) : null}

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-6 bg-white">
            {isHtmlContent(readerEmail.body) ? (
              <div className="email-content">
                <style>{`
                  .email-content { font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #202124; max-width: 100%; overflow-x: auto; word-wrap: break-word; overflow-wrap: break-word; }
                  .email-content * { max-width: 100% !important; box-sizing: border-box !important; }
                  .email-content img { max-width: 100% !important; height: auto !important; display: block; }
                  .email-content table { border-collapse: collapse; max-width: 100% !important; table-layout: auto !important; width: auto !important; }
                  .email-content td, .email-content th { max-width: 100% !important; overflow-wrap: break-word; word-wrap: break-word; }
                  .email-content a { color: #1a73e8; text-decoration: none; word-break: break-all; }
                  .email-content a:hover { text-decoration: underline; }
                  .email-content blockquote { border-left: 3px solid #dadce0; margin: 0; padding-left: 12px; color: #5f6368; max-width: 100% !important; }
                  .email-content pre { background: #f8f9fa; padding: 12px; border-radius: 4px; overflow-x: auto; max-width: 100% !important; white-space: pre-wrap; word-wrap: break-word; }
                  .email-content code { background: #f8f9fa; padding: 2px 4px; border-radius: 3px; font-family: "Courier New", monospace; word-break: break-all; }
                `}</style>
                <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(readerEmail.body, showExternalImages) }} />
              </div>
            ) : (
              <div className="whitespace-pre-wrap font-sans text-sm text-gray-700 leading-6">{readerEmail.body}</div>
            )}
          </div>
        </div>
      ) : null}

      {contextMenu && contextEmail ? (
        <div
          ref={contextMenuRef}
          className="fixed z-[120] min-w-[220px] rounded-lg border border-gray-200 bg-white shadow-lg py-1 text-sm text-gray-700"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          role="menu"
          aria-label="Email actions"
        >
          <button
            type="button"
            className="w-full text-left px-3 py-2 hover:bg-gray-50"
            role="menuitem"
            onClick={() => {
              void handleMoveToTrash(contextEmail);
              closeContextMenu();
            }}
          >
            {t('email.inbox.delete')}
          </button>
          <button
            type="button"
            className="w-full text-left px-3 py-2 hover:bg-gray-50"
            role="menuitem"
            onClick={() => {
              openReplyComposer(contextEmail);
              closeContextMenu();
            }}
          >
            {t('email.inbox.reply')}
          </button>
          <button
            type="button"
            className="w-full text-left px-3 py-2 hover:bg-gray-50"
            role="menuitem"
            onClick={() => {
              openForwardComposer(contextEmail);
              closeContextMenu();
            }}
          >
            {t('email.inbox.forward')}
          </button>
          <div className="relative">
            <button
              ref={contextMoveTriggerRef}
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-gray-50 cursor-default flex items-center justify-between"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={contextMenu.showMoveMenu}
              onClick={() => {
                setContextMenu((prev) => (prev ? { ...prev, showMoveMenu: !prev.showMoveMenu } : prev));
              }}
              onMouseEnter={() => setContextMenu((prev) => (prev ? { ...prev, showMoveMenu: true } : prev))}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight') {
                  event.preventDefault();
                  setContextMenu((prev) => (prev ? { ...prev, showMoveMenu: true } : prev));
                  window.setTimeout(() => {
                    const first = contextMoveMenuRef.current?.querySelector('button');
                    if (first instanceof HTMLButtonElement) first.focus();
                  }, 0);
                }
              }}
            >
              <span>{t('email.inbox.moveTo')}</span>
              <span className="text-xs text-gray-400">▶</span>
            </button>
            {contextMenu.showMoveMenu ? (
              <div
                ref={contextMoveMenuRef}
                className="absolute left-full top-0 min-w-[220px] rounded-lg border border-gray-200 bg-white shadow-lg py-1 max-h-[280px] overflow-y-auto"
                role="menu"
                aria-label="Move email to folder"
                onMouseEnter={() => setContextMenu((prev) => (prev ? { ...prev, showMoveMenu: true } : prev))}
              >
                {availableFolders.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-gray-500">No Folders</div>
                ) : (
                  availableFolders.map((folder) => (
                    <button
                      key={folder.path}
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-50"
                      role="menuitem"
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowLeft') {
                          event.preventDefault();
                          setContextMenu((prev) => (prev ? { ...prev, showMoveMenu: false } : prev));
                          contextMoveTriggerRef.current?.focus();
                        }
                      }}
                      onClick={() => {
                        void handleMoveToFolder(contextEmail, folder.path);
                        closeContextMenu();
                      }}
                    >
                      {folder.name || folder.path}
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {isComposeOpen ? (
        <EmailCompose
          onClose={() => {
            setIsComposeOpen(false);
            setComposeContext({ mode: 'new', to: '', subject: '', body: '' });
          }}
          onSent={() => {
            void loadEmails(1, false);
          }}
          replyTo={composeContext}
        />
      ) : null}

      {actionToast ? (
        <MailboxActionToast
          type={actionToast.type}
          message={actionToast.message}
          onClose={clearActionToast}
        />
      ) : null}
    </div>
  );
};

export default EmailInbox;
