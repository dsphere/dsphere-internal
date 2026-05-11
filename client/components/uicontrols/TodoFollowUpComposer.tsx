import React, { useRef, useState, useEffect, useCallback, useMemo, useLayoutEffect, useImperativeHandle, forwardRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Quote,
  Smile,
  AtSign,
  Send,
  X,
  Save as SaveIcon
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { memberMatchesQuery } from '../../utils/memberSearch';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import type { Member } from './MemberSingleSelect';

export type TodoFollowUpComposerMode = 'simple' | 'rich';

export interface TodoFollowUpComposerProps {
  valueHtml: string;
  onChangeHtml: (html: string) => void;
  mode: TodoFollowUpComposerMode;
  onModeChange: (mode: TodoFollowUpComposerMode) => void;
  /** Members for @ mention matching (current project / directory users). */
  mentionMembers?: Member[];
  placeholder?: string;
  disabled?: boolean;
  saving?: boolean;
  variant?: 'new' | 'edit';
  onSubmit?: () => void;
  onCancel?: () => void;
  className?: string;
}

export type TodoFollowUpComposerHandle = {
  /** Focus the simple input or rich editor (current mode). */
  focus: () => void;
};

const EMOJI_CHOICES = ['😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😉', '👍', '👎', '👏', '🔥', '❤️', '✨', '🎉', '✅', '❌', '💡', '🙏', '🤝', '💪', '📝', '⏰', '🎯'];

function escapeHtmlPlain(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function plainTextToFollowUpHtml(text: string): string {
  return `<p>${escapeHtmlPlain(text).replace(/\n/g, '<br/>')}</p>`;
}

function htmlToPlainText(html: string): string {
  if (typeof html !== 'string' || !html.trim()) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    // Do not trim end — trailing space after @mention must survive sync from valueHtml (e.g. `@Name `).
    .trimStart();
}

function isEffectivelyEmpty(html: string): boolean {
  const text = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return !text;
}

/** `@query` before caret; query excludes `@` */
function getMentionQueryFromText(text: string, caret: number): { query: string; atIndex: number } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1) return null;
  const afterAt = before.slice(at + 1);
  if (/\s/.test(afterAt)) return null;
  return { query: afterAt, atIndex: at };
}

function memberSubtitle(m: Member): string | undefined {
  const ext = m as Member & { roleTitle?: string };
  return ext.title || ext.roleTitle || undefined;
}

function getCaretOffsetInRoot(root: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return root.innerText.length;
  const range = sel.getRangeAt(0);
  const pre = range.cloneRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.endContainer, range.endOffset);
  return pre.toString().length;
}

/** Map innerText offsets to a DOM Range (text nodes; BR counts as one char like innerText). */
function createRangeFromOffsets(root: HTMLElement, start: number, end: number): Range | null {
  if (start > end || start < 0) return null;
  const range = document.createRange();
  let charCount = 0;
  let foundStart = false;

  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      const len = text.length;
      const nodeStart = charCount;
      const nodeEnd = charCount + len;
      if (!foundStart && nodeEnd > start) {
        range.setStart(node, Math.max(0, start - nodeStart));
        foundStart = true;
      }
      if (foundStart && nodeEnd >= end) {
        range.setEnd(node, Math.min(len, end - nodeStart));
        return true;
      }
      charCount = nodeEnd;
      return false;
    }
    if (node.nodeName === 'BR') {
      if (!foundStart && charCount === start) {
        range.setStartBefore(node);
        foundStart = true;
      }
      if (foundStart && charCount + 1 >= end) {
        range.setEndBefore(node);
        return true;
      }
      charCount += 1;
      return false;
    }
    for (let i = 0; i < node.childNodes.length; i++) {
      if (walk(node.childNodes[i])) return true;
    }
    return false;
  };

  walk(root);
  return foundStart ? range : null;
}

/**
 * Follow-up composer: content on top, fixed bottom bar `[format…][Aa][Smile][@][|][send]`.
 */
const TodoFollowUpComposer = forwardRef<TodoFollowUpComposerHandle, TodoFollowUpComposerProps>(function TodoFollowUpComposer(
  {
    valueHtml,
    onChangeHtml,
    mode,
    onModeChange,
    mentionMembers = [],
    placeholder,
    disabled = false,
    saving = false,
    variant = 'new',
    onSubmit,
    onCancel,
    className = ''
  },
  ref
) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const simpleInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const smileBtnRef = useRef<HTMLButtonElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const [emojiPopupStyle, setEmojiPopupStyle] = useState<React.CSSProperties | null>(null);
  const [simpleLine, setSimpleLine] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionHighlight, setMentionHighlight] = useState(0);
  const [mentionMeta, setMentionMeta] = useState<{ atIndex: number; caret: number } | null>(null);
  const [mentionQuery, setMentionQuery] = useState('');

  const filteredMentions = useMemo(
    () => (mentionOpen ? mentionMembers.filter((m) => memberMatchesQuery(m, mentionQuery)).slice(0, 8) : []),
    [mentionOpen, mentionMembers, mentionQuery]
  );

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (disabled || saving) return;
        if (mode === 'simple') {
          simpleInputRef.current?.focus();
        } else {
          editorRef.current?.focus();
        }
      }
    }),
    [mode, disabled, saving]
  );

  const syncSimpleFromHtml = useCallback(() => {
    setSimpleLine(htmlToPlainText(valueHtml));
  }, [valueHtml]);

  useEffect(() => {
    if (mode === 'simple') {
      syncSimpleFromHtml();
    }
  }, [mode, valueHtml, syncSimpleFromHtml]);

  useEffect(() => {
    if (mode !== 'rich' || !editorRef.current) return;
    const currentHTML = editorRef.current.innerHTML;
    const valueEmpty = valueHtml === '' || valueHtml === '<br>';
    if (valueHtml !== currentHTML) {
      if (valueEmpty) {
        if (!isUploading) editorRef.current.innerHTML = '';
      } else if (currentHTML === '' && valueHtml) {
        editorRef.current.innerHTML = valueHtml;
      }
    }
  }, [valueHtml, mode, isUploading]);

  useLayoutEffect(() => {
    if (!showEmojiPicker || !smileBtnRef.current) {
      setEmojiPopupStyle(null);
      return;
    }
    const update = () => {
      const btn = smileBtnRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      const w = 220;
      const gap = 6;
      const H = window.innerHeight;
      let left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
      // Anchor bottom of panel just above the smile button so the grid stays visible (drawer footer).
      const bottom = H - r.top + gap;
      setEmojiPopupStyle({
        position: 'fixed',
        left,
        bottom,
        width: w,
        maxHeight: 'min(280px, 70vh)',
        zIndex: 99999
      });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [showEmojiPicker]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (composerRef.current?.contains(t) || emojiPickerRef.current?.contains(t)) return;
      setShowEmojiPicker(false);
      setMentionOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const emitRichChange = () => {
    if (editorRef.current) {
      onChangeHtml(editorRef.current.innerHTML);
    }
  };

  const execCommand = (command: string, valueArg: string | undefined = undefined) => {
    document.execCommand(command, false, valueArg);
    editorRef.current?.focus();
    emitRichChange();
  };

  const ensureSelectionInEditor = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const insertHtmlWithFallback = (html: string, options?: { atCursor?: boolean }) => {
    if (!options?.atCursor) ensureSelectionInEditor();
    document.execCommand('insertHTML', false, html);
    const placeholderIdMatch = html.match(/id="([^"]+)"/);
    const placeholderId = placeholderIdMatch?.[1];
    if (placeholderId && document.getElementById(placeholderId)) {
      emitRichChange();
      return;
    }
    if (editorRef.current) {
      editorRef.current.insertAdjacentHTML('beforeend', html);
    }
    emitRichChange();
  };

  const buildUploadingPlaceholderDataUrl = () => {
    const label = t('editor.placeholder.uploading') || 'Uploading...';
    const safeLabel = String(label)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="96" viewBox="0 0 150 96"><rect width="150" height="96" rx="8" fill="#f3f4f6"/><rect x="1" y="1" width="148" height="94" rx="7" fill="none" stroke="#d1d5db"/><circle cx="75" cy="36" r="10" fill="#cbd5e1"/><text x="75" y="72" text-anchor="middle" font-size="12" fill="#6b7280" font-family="Arial, sans-serif">${safeLabel}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  };

  const removePlaceholder = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.remove();
  };

  const handleImageUpload = async (file: File, options?: { fromPaste?: boolean }) => {
    const fromPaste = options?.fromPaste ?? false;
    const placeholderId = `fu-img-${Date.now()}`;
    setIsUploading(true);
    const placeholderHtml = `<img id="${placeholderId}" src="${buildUploadingPlaceholderDataUrl()}" class="opacity-50 inline-block m-2 rounded border" />&nbsp;`;
    if (fromPaste) {
      insertHtmlWithFallback(placeholderHtml, { atCursor: true });
    } else {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          insertHtmlWithFallback(placeholderHtml);
          resolve();
        });
      });
    }

    try {
      const response = await Promise.race([
        api.uploadFile(file, 'activity-images'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(t('editor.error.uploadTimeout') || 'Upload timeout')), 60000)
        )
      ]);

      const url = response?.filePath
        ? `/api/oss/proxy?key=${encodeURIComponent(response.filePath)}`
        : response?.url;

      if (!url || typeof url !== 'string') {
        removePlaceholder(placeholderId);
        showNotification(t('editor.error.uploadFailed') || 'Upload failed', 'error');
        return;
      }

      const img = document.getElementById(placeholderId);
      if (img && editorRef.current) {
        const currentHtml = editorRef.current.innerHTML;
        const newImgTag = `<img src="${url.replace(/"/g, '&quot;')}" class="inline-block m-2 rounded border" />`;
        const finalHtml = currentHtml.replace(
          new RegExp(`<img[^>]*id="${placeholderId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`, 'g'),
          newImgTag
        );
        onChangeHtml(finalHtml);
        editorRef.current.innerHTML = finalHtml;
      } else if (editorRef.current) {
        editorRef.current.insertAdjacentHTML('beforeend', `<img src="${url}" class="inline-block m-2 rounded border" />&nbsp;`);
        onChangeHtml(editorRef.current.innerHTML);
      }
    } catch (e) {
      console.error('[TodoFollowUpComposer] upload failed', e);
      removePlaceholder(placeholderId);
      showNotification(t('editor.error.uploadFailed') || 'Upload failed', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleImageUpload(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const toggleMode = () => {
    if (disabled) return;
    const next: TodoFollowUpComposerMode = mode === 'simple' ? 'rich' : 'simple';
    if (next === 'simple') {
      onChangeHtml(plainTextToFollowUpHtml(htmlToPlainText(valueHtml)));
    }
    setMentionOpen(false);
    setShowEmojiPicker(false);
    onModeChange(next);
  };

  const onSimpleChange = (line: string) => {
    setSimpleLine(line);
    onChangeHtml(plainTextToFollowUpHtml(line));
  };

  const syncMentionSimple = () => {
    const el = simpleInputRef.current;
    if (!el || !mentionMembers.length) {
      setMentionOpen(false);
      setMentionMeta(null);
      setMentionQuery('');
      return;
    }
    const text = el.value;
    const caret = el.selectionStart ?? text.length;
    const mq = getMentionQueryFromText(text, caret);
    if (mq) {
      setMentionQuery(mq.query);
      setMentionMeta({ atIndex: mq.atIndex, caret });
      setMentionOpen(true);
      setMentionHighlight(0);
    } else {
      setMentionOpen(false);
      setMentionMeta(null);
      setMentionQuery('');
    }
  };

  const syncMentionRich = () => {
    const el = editorRef.current;
    if (!el || !mentionMembers.length) {
      setMentionOpen(false);
      setMentionMeta(null);
      setMentionQuery('');
      return;
    }
    const text = el.innerText;
    const caret = getCaretOffsetInRoot(el);
    const mq = getMentionQueryFromText(text, caret);
    if (mq) {
      setMentionQuery(mq.query);
      setMentionMeta({ atIndex: mq.atIndex, caret });
      setMentionOpen(true);
      setMentionHighlight(0);
    } else {
      setMentionOpen(false);
      setMentionMeta(null);
      setMentionQuery('');
    }
  };

  const applyMentionMember = (member: Member) => {
    if (!mentionMeta) return;
    if (mode === 'simple') {
      const line = simpleInputRef.current?.value ?? simpleLine;
      const { atIndex, caret } = mentionMeta;
      const insert = `@${member.name} `;
      const next = line.slice(0, atIndex) + insert + line.slice(caret);
      onSimpleChange(next);
      setMentionOpen(false);
      setMentionMeta(null);
      setMentionQuery('');
      requestAnimationFrame(() => {
        const el = simpleInputRef.current;
        if (!el) return;
        const pos = atIndex + insert.length;
        el.focus();
        el.setSelectionRange(pos, pos);
      });
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    const { atIndex, caret } = mentionMeta;
    const range = createRangeFromOffsets(el, atIndex, caret);
    const spanHtml = `<span class="fu-mention" data-member-id="${String(member.id)}">@${escapeHtmlPlain(member.name)}</span>&nbsp;`;
    if (range) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      range.deleteContents();
      document.execCommand('insertHTML', false, spanHtml);
    } else {
      document.execCommand('insertHTML', false, spanHtml);
    }
    el.focus();
    emitRichChange();
    setMentionOpen(false);
    setMentionMeta(null);
    setMentionQuery('');
  };

  const insertAtSimpleCursor = (chunk: string) => {
    const el = simpleInputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? simpleLine.length;
    const end = el.selectionEnd ?? start;
    const next = simpleLine.slice(0, start) + chunk + simpleLine.slice(end);
    onSimpleChange(next);
    requestAnimationFrame(() => {
      const pos = start + chunk.length;
      el.focus();
      el.setSelectionRange(pos, pos);
      syncMentionSimple();
    });
  };

  const insertEmojiRich = (emoji: string) => {
    editorRef.current?.focus();
    document.execCommand('insertText', false, emoji);
    emitRichChange();
    setShowEmojiPicker(false);
  };

  const insertEmojiSimple = (emoji: string) => {
    insertAtSimpleCursor(emoji);
    setShowEmojiPicker(false);
  };

  const insertAtTrigger = () => {
    if (mode === 'simple') {
      insertAtSimpleCursor('@');
      return;
    }
    editorRef.current?.focus();
    document.execCommand('insertText', false, '@');
    emitRichChange();
    requestAnimationFrame(syncMentionRich);
  };

  const canSubmit = !disabled && !saving && !isEffectivelyEmpty(valueHtml);
  const phSimple =
    placeholder || t('project.tasks.followupInput.simplePlaceholder') || t('rdtask.drawer.followup.placeholder') || '';
  const phRich =
    t('project.tasks.followupInput.commentPlaceholder') || placeholder || t('rdtask.drawer.followup.placeholder') || '';

  const iconBtn =
    'p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0';

  const aaToggleClass =
    'h-9 w-9 inline-flex items-center justify-center rounded-md text-xs font-semibold tracking-tight shrink-0 transition-colors disabled:opacity-40 border border-transparent';

  const submitIconBtn =
    'p-2 rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shrink-0 inline-flex items-center justify-center shadow-sm';

  const secondaryIconBtn =
    'p-2 rounded-lg text-gray-600 border border-gray-200 bg-white hover:bg-gray-50 shrink-0 inline-flex items-center justify-center';

  const renderActionButtons = () =>
    variant === 'edit' ? (
      <>
        <button type="button" onClick={() => onCancel?.()} className={secondaryIconBtn} title={t('common.cancel')}>
          <X size={18} />
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => onSubmit?.()}
          className={submitIconBtn}
          title={t('common.save')}
        >
          {saving ? <Loader2 size={18} className="animate-spin" /> : <SaveIcon size={18} />}
        </button>
      </>
    ) : (
      <button
        type="button"
        disabled={!canSubmit}
        onClick={() => onSubmit?.()}
        className={submitIconBtn}
        title={t('rdtask.page.addFollowUp')}
      >
        {saving ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
      </button>
    );

  /** Fixed order: Aa → Smile → @ → | → actions (same in both modes). */
  const renderRightToolStrip = () => (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={toggleMode}
        className={`${aaToggleClass} ${
          mode === 'rich' ? 'border-blue-200 bg-blue-50/70 text-blue-700' : 'text-gray-600 hover:bg-gray-100'
        }`}
        title={t('project.tasks.followupInput.toggleModeAa')}
        aria-pressed={mode === 'rich'}
      >
        Aa
      </button>
      <div className="relative">
        <button
          ref={smileBtnRef}
          type="button"
          disabled={disabled}
          className={iconBtn}
          title={t('project.tasks.followupInput.emoji')}
          onClick={() => {
            setShowEmojiPicker((v) => !v);
            setMentionOpen(false);
          }}
        >
          <Smile size={18} />
        </button>
      </div>
      <button
        type="button"
        disabled={disabled || !mentionMembers.length}
        className={iconBtn}
        title={t('project.tasks.followupInput.mention')}
        onClick={insertAtTrigger}
      >
        <AtSign size={18} />
      </button>
      <span className="h-6 w-px bg-gray-200 shrink-0 mx-0.5" aria-hidden />
      <div className="flex items-center gap-0.5 shrink-0">{renderActionButtons()}</div>
    </>
  );

  const renderMentionDropdown = () => {
    if (!mentionOpen || filteredMentions.length === 0) return null;
    return (
      <div className="absolute left-2 right-2 bottom-full z-[60] mb-1 max-h-48 overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
        {filteredMentions.map((m, i) => {
          const av = getPrivateAvatarProxyUrl(m.avatarUrl);
          const sub = memberSubtitle(m);
          const initials = String(m.name || '?')
            .trim()
            .slice(0, 2)
            .toUpperCase();
          return (
            <button
              key={String(m.id)}
              type="button"
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${
                i === mentionHighlight ? 'bg-blue-50 text-blue-900' : 'text-gray-800 hover:bg-gray-50'
              }`}
              onMouseDown={(ev) => {
                ev.preventDefault();
                applyMentionMember(m);
              }}
            >
              {av ? (
                <img src={av} alt="" className="h-8 w-8 shrink-0 rounded-full border border-gray-100 object-cover" />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                  {initials}
                </div>
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
              {sub ? <span className="max-w-[40%] shrink-0 truncate text-xs text-gray-500">{sub}</span> : null}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <div ref={composerRef} className={`relative flex flex-col rounded-xl border border-gray-200 bg-white ${className}`}>
        {mode === 'simple' ? (
          <div className="relative flex min-h-[44px] items-center gap-1 rounded-xl bg-gray-50 px-1.5 py-1">
            <div className="relative min-w-0 flex-1">
              <input
                ref={simpleInputRef}
                type="text"
                value={simpleLine}
                onChange={(e) => {
                  onSimpleChange(e.target.value);
                  requestAnimationFrame(() => syncMentionSimple());
                }}
                onKeyDown={(e) => {
                  if (mentionOpen && filteredMentions.length) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionHighlight((h) => Math.min(h + 1, filteredMentions.length - 1));
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionHighlight((h) => Math.max(h - 1, 0));
                      return;
                    }
                    if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      const pick = filteredMentions[mentionHighlight];
                      if (pick) applyMentionMember(pick);
                      return;
                    }
                    if (e.key === 'Escape') {
                      setMentionOpen(false);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (canSubmit) onSubmit?.();
                  }
                }}
                onSelect={() => requestAnimationFrame(() => syncMentionSimple())}
                placeholder={phSimple}
                disabled={disabled || saving}
                className="w-full min-w-0 border-0 bg-transparent px-2 py-2 text-sm text-gray-900 outline-none focus:ring-0 placeholder:text-gray-400"
              />
              {renderMentionDropdown()}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">{renderRightToolStrip()}</div>
          </div>
        ) : (
          <>
            <div className="relative border-b border-gray-100">
              <div
                ref={editorRef}
                contentEditable={!disabled}
                onInput={() => {
                  emitRichChange();
                  requestAnimationFrame(() => syncMentionRich());
                }}
                onKeyDown={(e) => {
                  if (mentionOpen && filteredMentions.length) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionHighlight((h) => Math.min(h + 1, filteredMentions.length - 1));
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionHighlight((h) => Math.max(h - 1, 0));
                      return;
                    }
                    if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      const pick = filteredMentions[mentionHighlight];
                      if (pick) applyMentionMember(pick);
                      return;
                    }
                    if (e.key === 'Escape') {
                      setMentionOpen(false);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    document.execCommand('insertLineBreak');
                    emitRichChange();
                    return;
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (canSubmit) onSubmit?.();
                  }
                }}
                onPaste={(e) => {
                  const items = e.clipboardData?.items;
                  if (items) {
                    for (let i = 0; i < items.length; i++) {
                      if (items[i].type.indexOf('image') !== -1) {
                        e.preventDefault();
                        const file = items[i].getAsFile();
                        if (file) void handleImageUpload(file, { fromPaste: true });
                        return;
                      }
                    }
                  }
                  setTimeout(() => {
                    emitRichChange();
                    syncMentionRich();
                  }, 0);
                }}
                className="fu-rich-editor min-h-[100px] max-h-[240px] overflow-y-auto px-3 py-2 text-sm text-gray-800 outline-none"
                data-placeholder={phRich}
                suppressContentEditableWarning
              />
              {renderMentionDropdown()}
            </div>

            <div className="flex min-h-[42px] items-center gap-1 border-t border-gray-100 bg-gray-50 px-1.5 py-1">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
                <button type="button" disabled={disabled} onClick={() => execCommand('bold')} className={iconBtn} title={t('editor.toolbar.bold')}>
                  <Bold size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('strikeThrough')} className={iconBtn} title={t('editor.toolbar.strikethrough')}>
                  <Strikethrough size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('italic')} className={iconBtn} title={t('editor.toolbar.italic')}>
                  <Italic size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('underline')} className={iconBtn} title={t('editor.toolbar.underline')}>
                  <Underline size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('insertOrderedList')} className={iconBtn} title={t('editor.toolbar.numberList')}>
                  <ListOrdered size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('insertUnorderedList')} className={iconBtn} title={t('editor.toolbar.bulletList')}>
                  <List size={16} />
                </button>
                <button type="button" disabled={disabled} onClick={() => execCommand('formatBlock', 'BLOCKQUOTE')} className={iconBtn} title={t('editor.toolbar.quote')}>
                  <Quote size={16} />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setUrlInput('');
                    setShowUrlDialog(true);
                  }}
                  className={iconBtn}
                  title={t('editor.toolbar.link')}
                >
                  <LinkIcon size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`${iconBtn} ${isUploading ? 'text-blue-600' : ''}`}
                  disabled={disabled || isUploading}
                  title={t('editor.toolbar.uploadImage')}
                >
                  {isUploading ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />}
                </button>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={onFileSelect} />
              </div>
              <div className="flex shrink-0 items-center gap-0.5 border-l border-gray-200 pl-1.5">{renderRightToolStrip()}</div>
            </div>
          </>
        )}

        <style>{`
        .fu-rich-editor:empty:before { content: attr(data-placeholder); color: #9ca3af; }
        .fu-rich-editor ul { list-style-type: disc; padding-left: 1.25em; margin: 0.25em 0; }
        .fu-rich-editor ol { list-style-type: decimal; padding-left: 1.25em; margin: 0.25em 0; }
        .fu-rich-editor blockquote { border-left: 3px solid #e5e7eb; padding-left: 0.75em; margin: 0.25em 0; color: #6b7280; }
        .fu-rich-editor img { max-width: 100%; border-radius: 4px; }
        .fu-rich-editor a { color: #2563eb; text-decoration: underline; }
        .fu-mention { color: #2563eb; font-weight: 500; }
      `}</style>
      </div>

      {showEmojiPicker &&
        typeof document !== 'undefined' &&
        emojiPopupStyle &&
        createPortal(
          <div
            ref={emojiPickerRef}
            style={emojiPopupStyle}
            className="grid w-[220px] grid-cols-6 gap-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg"
          >
            {EMOJI_CHOICES.map((em) => (
              <button
                key={em}
                type="button"
                className="rounded p-1 text-lg hover:bg-gray-100"
                onClick={() => (mode === 'simple' ? insertEmojiSimple(em) : insertEmojiRich(em))}
              >
                {em}
              </button>
            ))}
          </div>,
          document.body
        )}

      {showUrlDialog && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowUrlDialog(false)} />
          <div className="relative bg-white rounded-xl shadow-2xl p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('editor.toolbar.link')}</h3>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && urlInput.trim()) {
                  editorRef.current?.focus();
                  execCommand('createLink', urlInput);
                  setShowUrlDialog(false);
                } else if (e.key === 'Escape') {
                  setShowUrlDialog(false);
                }
              }}
              placeholder="https://"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg mb-4"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowUrlDialog(false)} className="px-4 py-2 text-gray-600">
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (urlInput.trim()) {
                    editorRef.current?.focus();
                    execCommand('createLink', urlInput);
                    setShowUrlDialog(false);
                  }
                }}
                disabled={!urlInput.trim()}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg disabled:opacity-50"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});

TodoFollowUpComposer.displayName = 'TodoFollowUpComposer';

export default TodoFollowUpComposer;
