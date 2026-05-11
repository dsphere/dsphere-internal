import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Paperclip, Send, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { SalesMember } from '../../types';
import { useDialog } from '../../hooks/useDialog';
import { useNotification } from '../../contexts/useNotification';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../uicontrols/ConfirmDialog';
import PlainTextInput from '../uicontrols/PlainTextInput';
import RichTextEditor from '../uicontrols/RichTextEditor';
import UiButton from '../uicontrols/UiButton';

interface EmailComposeProps {
  onClose: () => void;
  onSent?: () => void;
  replyTo?: { mode?: 'new' | 'reply' | 'forward'; to: string; subject: string; body?: string };
}

interface RecipientToken {
  email: string;
  displayName?: string;
}

interface DraftAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  content: string;
}

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const parseRecipients = (raw: string) => raw.split(',').map((s) => s.trim()).filter(Boolean);
const extractEmailAddress = (raw: string) => (raw.match(/<([^>]+)>/)?.[1] || raw).trim();

const htmlToPlainText = (html: string) => {
  if (!html) return '';
  if (typeof window === 'undefined') return html.replace(/<[^>]+>/g, ' ').trim();
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || tmp.innerText || '').trim();
};

const normalizeSubject = (mode: 'new' | 'reply' | 'forward', raw: string) => {
  const subject = String(raw || '').trim();
  if (!subject) return '';
  if (mode === 'reply' && !/^re:/i.test(subject)) return `Re: ${subject}`;
  if (mode === 'forward' && !/^fwd:/i.test(subject)) return `Fwd: ${subject}`;
  return subject;
};

const readFileAsBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || '');
      const comma = data.indexOf(',');
      if (comma < 0) return reject(new Error(`Failed to encode attachment: ${file.name}`));
      resolve(data.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.readAsDataURL(file);
  });

const EmailCompose: React.FC<EmailComposeProps> = ({ onClose, onSent, replyTo }) => {
  const { t } = useLanguage();
  const mode = replyTo?.mode || 'new';
  const [members, setMembers] = useState<Array<{ email: string; name: string }>>([]);
  const [toTokens, setToTokens] = useState<RecipientToken[]>(parseRecipients(replyTo?.to || '').map((it) => ({ email: extractEmailAddress(it).toLowerCase() })));
  const [ccTokens, setCcTokens] = useState<RecipientToken[]>([]);
  const [bccTokens, setBccTokens] = useState<RecipientToken[]>([]);
  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [subject, setSubject] = useState(normalizeSubject(mode, replyTo?.subject || ''));
  const [body, setBody] = useState(replyTo?.body || '');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [encodingAttachments, setEncodingAttachments] = useState(false);
  const [sending, setSending] = useState(false);
  const [inlineStatus, setInlineStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' });

  const toInputRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { showNotification } = useNotification();
  const { dialogConfig, showError, showWarning, showDialog, closeDialog } = useDialog();

  useEffect(() => {
    void (async () => {
      try {
        const rows = await api.getMembers() as SalesMember[];
        setMembers((Array.isArray(rows) ? rows : []).filter((r) => Boolean(r?.email)).map((r) => ({
          email: String(r.email).toLowerCase(),
          name: r.name || String(r.email)
        })));
      } catch {
        showWarning(t('email.compose.memberLoadFailed'), t('email.compose.memberLoadFailedTitle'));
      }
    })();
  }, [showWarning]);

  useEffect(() => {
    toInputRef.current?.focus();
  }, []);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.email, m.name])), [members]);
  const hydrate = (email: string): RecipientToken => ({ email, displayName: memberMap.get(email) });

  const unique = (tokens: RecipientToken[]) => {
    const map = new Map<string, RecipientToken>();
    tokens.forEach((t) => { if (!map.has(t.email)) map.set(t.email, t); });
    return Array.from(map.values());
  };

  const commitInput = (
    label: 'To' | 'Cc' | 'Bcc',
    value: string,
    setValue: (v: string) => void,
    setTokens: React.Dispatch<React.SetStateAction<RecipientToken[]>>
  ) => {
    const parsed = parseRecipients(value).map(extractEmailAddress).map((v) => v.toLowerCase());
    if (!parsed.length) return;
    const invalid = parsed.find((v) => !isValidEmail(v));
    if (invalid) return showWarning(t('email.compose.invalidEmailFormat', { label, email: invalid }), t('email.compose.invalidEmailTitle'));
    setTokens((prev) => unique([...prev, ...parsed.map(hydrate)]));
    setValue('');
  };

  const plainBody = useMemo(() => htmlToPlainText(body), [body]);
  const canSend = toTokens.length > 0 && Boolean(subject.trim()) && Boolean(plainBody) && !encodingAttachments;
  const hasDraft = Boolean(toTokens.length || ccTokens.length || bccTokens.length || toInput || ccInput || bccInput || subject || plainBody || attachments.length);

  const requestClose = () => {
    if (!hasDraft || sending || encodingAttachments) return onClose();
    showDialog(t('email.compose.discardTitle'), t('email.compose.discardMessage'), 'warning', () => { closeDialog(); onClose(); }, t('email.compose.discard'));
  };

  const onPickAttachment = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setEncodingAttachments(true);
    try {
      const next: DraftAttachment[] = [];
      for (const file of files) {
        if (file.size <= 0) continue;
        if (file.size > 20 * 1024 * 1024) {
          showWarning(t('email.compose.attachmentSkipped', { fileName: file.name }), t('email.compose.attachmentSkippedTitle'));
          continue;
        }
        next.push({
          id: `${file.name}-${file.size}-${file.lastModified}`,
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          content: await readFileAsBase64(file)
        });
      }
      setAttachments((prev) => {
        const merged = [...prev];
        const seen = new Set(prev.map((p) => p.id));
        next.forEach((n) => { if (!seen.has(n.id)) merged.push(n); });
        return merged;
      });
    } catch (error: any) {
      showError(t('email.compose.attachmentReadFailed'), t('email.compose.attachmentReadFailedTitle'));
    } finally {
      setEncodingAttachments(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const send = async () => {
    if (!canSend) return setInlineStatus({ type: 'error', message: t('email.compose.incompleteForm') });
    const to = toTokens.map((t) => t.email);
    const cc = ccTokens.map((t) => t.email);
    const bcc = bccTokens.map((t) => t.email);
    const invalid = [...to, ...cc, ...bcc].find((v) => !isValidEmail(v));
    if (invalid) return setInlineStatus({ type: 'error', message: `Invalid email: ${invalid}` });
    setSending(true);
    setInlineStatus({ type: null, message: '' });
    try {
      await api.sendEmail({
        to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        subject,
        body,
        isHtml: true,
        attachments: attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content, encoding: 'base64' }))
      });
      showNotification('Email sent successfully.', 'success', 4200);
      onSent?.();
      onClose();
    } catch (error: any) {
      const message = error?.error || error?.message || 'Unknown error';
      setInlineStatus({ type: 'error', message: `Failed to send email: ${message}` });
      showError(`Failed to send email: ${message}`, 'Send Failed');
    } finally {
      setSending(false);
    }
  };

  const onComposerKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void send();
    }
  };

  const recipientRow = (
    label: 'To' | 'Cc' | 'Bcc',
    tokens: RecipientToken[],
    setTokens: React.Dispatch<React.SetStateAction<RecipientToken[]>>,
    value: string,
    setValue: (value: string) => void,
    inputRef?: React.RefObject<HTMLInputElement | null>
  ) => (
    <div className="flex items-start border-b border-gray-200 px-4 py-2 gap-3">
      <div className="w-10 pt-2 text-sm text-gray-500">{label}</div>
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 min-h-[36px]">
        {tokens.map((token) => (
          <span key={`${label}-${token.email}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-50 text-blue-700 text-xs">
            <span className="max-w-[240px] truncate">{token.displayName ? `${token.displayName} <${token.email}>` : token.email}</span>
            <button type="button" className="text-blue-600 hover:text-blue-800" onClick={() => setTokens((prev) => prev.filter((t) => t.email !== token.email))}>
              <X size={12} />
            </button>
          </span>
        ))}
        <PlainTextInput
          ref={inputRef}
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => commitInput(label, value, setValue, setTokens)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',' || event.key === 'Tab') {
              event.preventDefault();
              commitInput(label, value, setValue, setTokens);
            } else if (event.key === 'Backspace' && !value.trim() && tokens.length) {
              event.preventDefault();
              setTokens((prev) => prev.slice(0, -1));
            }
          }}
          placeholder={`Enter ${label} recipients`}
          className="min-w-[180px] flex-1 border-0 px-0 py-2 text-sm bg-transparent focus:outline-none focus:ring-0"
        />
      </div>
    </div>
  );

  const title = mode === 'reply' ? 'Reply' : mode === 'forward' ? 'Forward' : 'New Mail';

  return (
    <>
      <div className="fixed inset-0 z-[90] pointer-events-none">
        <div className="absolute inset-0 bg-black/10 pointer-events-auto" onClick={requestClose} />
        <section className="absolute bottom-4 right-5 w-[820px] max-w-[calc(100vw-24px)] h-[78vh] min-h-[520px] bg-white rounded-t-xl shadow-2xl border border-gray-200 pointer-events-auto flex flex-col overflow-hidden" onKeyDownCapture={onComposerKeyDown}>
          <header className="h-11 px-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
            <div className="text-sm font-medium text-gray-700">{title}</div>
            <UiButton type="button" onClick={requestClose} className="p-1.5 rounded text-gray-500 hover:bg-gray-200" title="Close">
              <X size={16} />
            </UiButton>
          </header>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {recipientRow(t('email.compose.to'), toTokens, setToTokens, toInput, setToInput, toInputRef)}
            {showCc ? recipientRow(t('email.compose.cc'), ccTokens, setCcTokens, ccInput, setCcInput) : null}
            {showBcc ? recipientRow(t('email.compose.bcc'), bccTokens, setBccTokens, bccInput, setBccInput) : null}
            <div className="flex items-center border-b border-gray-200 px-4 py-2 gap-3">
              <div className="w-10 text-sm text-gray-500">Cc/Bcc</div>
              <div className="flex items-center gap-2">
                <UiButton type="button" onClick={() => setShowCc((p) => !p)} className={`px-2 py-1 text-xs rounded border ${showCc ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>{t('email.compose.cc')}</UiButton>
                <UiButton type="button" onClick={() => setShowBcc((p) => !p)} className={`px-2 py-1 text-xs rounded border ${showBcc ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>{t('email.compose.bcc')}</UiButton>
              </div>
            </div>
            <div className="flex items-center border-b border-gray-200 px-4 py-2 gap-3">
              <div className="w-10 text-sm text-gray-500">{t('email.compose.subject')}</div>
              <PlainTextInput type="text" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder={t('email.compose.subjectPlaceholder')} className="flex-1 border-0 px-0 py-2 text-sm bg-transparent focus:outline-none focus:ring-0" />
            </div>
            {inlineStatus.message ? (
              <div className={`mx-4 mt-3 rounded-md border px-3 py-2 text-xs flex items-center gap-2 ${inlineStatus.type === 'success' ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
                {inlineStatus.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{inlineStatus.message}</span>
              </div>
            ) : null}
            <div className="px-4 py-3">
              <RichTextEditor value={body} onChange={setBody} placeholder={t('email.compose.bodyPlaceholder')} className="min-h-[280px]" />
            </div>
          </div>
          <footer className="shrink-0 border-t border-gray-200 px-4 py-2 bg-white">
            {attachments.length > 0 ? (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map((item) => (
                  <span key={item.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 text-xs">
                    <Paperclip size={12} />
                    <span className="max-w-[240px] truncate">{item.filename}</span>
                    <button type="button" className="text-gray-500 hover:text-gray-700" onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== item.id))}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UiButton type="button" onClick={() => fileRef.current?.click()} disabled={sending || encodingAttachments} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                  {encodingAttachments ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />}
                  {t('email.compose.attach')}
                </UiButton>
                <input ref={fileRef} type="file" multiple className="hidden" onChange={onPickAttachment} />
              </div>
              <div className="flex items-center gap-2">
                <UiButton type="button" onClick={requestClose} disabled={sending || encodingAttachments} className="px-3 py-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50 text-sm">{t('email.compose.cancel')}</UiButton>
                <UiButton type="button" onClick={() => { void send(); }} disabled={sending || encodingAttachments || !canSend} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm">
                  {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  {sending ? t('email.compose.sending') : t('email.compose.send')}
                </UiButton>
              </div>
            </div>
          </footer>
        </section>
      </div>
      <ConfirmDialog
        {...dialogConfig}
        onCancel={closeDialog}
        overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
      />
    </>
  );
};

export default EmailCompose;
