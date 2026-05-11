import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { UiButton } from '../uicontrols';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import { api } from '../../services/api';

/**
 * TaskChatInput — follow-up prompt composer for an active orchestrator task.
 *
 * Submits via api.dsphereOrchestrator.sendFollowUp which now hits the real
 * Task 8 SP1 server route POST /dsphere/orchestrator/tasks/:id/follow-up.
 * The server returns { ok: true, run_id }; we forward run_id to the parent
 * via onSubmit so cached detail data can be refreshed / the new active run
 * can be tracked (FU-T6-FOLLOWUP-01).
 */

interface TaskChatInputProps {
  taskId: string;
  /**
   * Current active run id on the parent panel. Not forwarded to the request
   * body today — the server derives the run from the task — but kept here so
   * the parent can diff old/new run ids if desired. Optional + nullable.
   */
  activeRunId?: string | null;
  /** Disable composer for terminal task states (archived/failed/cancelled). */
  disabled?: boolean;
  /** Status label echoed in the disabled placeholder; defaults to "completed". */
  statusLabel?: string;
  /**
   * Invoked after a successful follow-up submission. Receives the new run id
   * returned by the server so the parent can bubble it into `activeRunId`
   * state or optimistically invalidate caches.
   */
  onSubmit?: (runId: string | null) => void;
}

const MAX_CHARS = 4000;

const TaskChatInput: React.FC<TaskChatInputProps> = ({ taskId, activeRunId, disabled = false, statusLabel, onSubmit }) => {
  // activeRunId is not forwarded to the server (follow-up implicitly targets
  // the task's current run) but we reference it to silence unused-parameter
  // lints. Parents that do not diff runs can simply ignore it.
  void activeRunId;
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (disabled || submitting) return;
    const prompt = text.trim();
    if (!prompt) return;
    setSubmitting(true);
    try {
      const res = await api.dsphereOrchestrator.sendFollowUp(taskId, prompt);
      setText('');
      if (!res?.run_id) {
        // Server accepted but buffered the prompt (no concrete run yet).
        // Tell the user why chat may not update immediately.
        showNotification(t('dsphere.orchestrator.chatInput.followupQueued'), 'info');
      }
      // Server returns { ok: true, run_id }. Surface the new run id so the
      // parent can refresh its pickActiveRunId() derivation without waiting
      // for the next WS task.status_changed invalidate.
      onSubmit?.(res?.run_id ?? null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showNotification(
        interpolateLocale(t('dsphere.orchestrator.chatInput.followupFailed'), { message }),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const placeholder = disabled
    ? interpolateLocale(t('dsphere.orchestrator.chatInput.placeholderDisabled'), {
      status: statusLabel ?? t('dsphere.orchestrator.chatInput.statusCompleted'),
    })
    : t('dsphere.orchestrator.chatInput.placeholderActive');

  const remaining = MAX_CHARS - text.length;
  const sendDisabled = disabled || submitting || text.trim().length === 0;

  return (
    <div className="border-t border-gray-200 bg-white p-3">
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled || submitting}
          maxLength={MAX_CHARS}
          rows={3}
          className="flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
        />
        <UiButton
          onClick={() => { void handleSubmit(); }}
          disabled={sendDisabled}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Send size={14} />
          {submitting
            ? t('dsphere.orchestrator.chatInput.sending')
            : t('dsphere.orchestrator.chatInput.send')}
        </UiButton>
      </div>
      <div className="flex justify-end mt-1">
        <span className={`text-[11px] ${remaining < 200 ? 'text-orange-600' : 'text-gray-400'}`}>
          {remaining} / {MAX_CHARS}
        </span>
      </div>
    </div>
  );
};

export default TaskChatInput;
