import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { closeAllInlinePanels, setSendMode, showChat } from '../../core/navigation.js';
import { addBubble } from '../chat/chat.js';
import { esc } from '../../core/helpers.js';
import { buildRecordingStopStatusHtml } from './recordingStopSummary.js';

export const updateRecordingState = async () => {
    try {
        const bridgeStatus = await send('bridge.status').catch(() => ({}));
        const rec = bridgeStatus?.workflowRecording;
        const active = Boolean(rec?.active);
        state.workflowRecordingActive = active;
        const runningActive = Boolean(bridgeStatus?.running?.active);
        state.bridgeTaskActive = runningActive || active || Boolean(bridgeStatus?.crawlHtml?.active);
        ui.chipRecord.classList.toggle('active', active || state.sendMode === 'record');
    } catch { /* ignore */ }
};

export const initRecording = () => {
    const getModeAfterPanelClose = () => {
        if (state.agentModeActive) return 'agent';
        if (state.internalModeActive) return 'internal';
        return 'assistant';
    };

    ui.chipRecord.addEventListener('click', async () => {
        closeAllInlinePanels();
        showChat();
        if (state.workflowRecordingActive) {
            try {
                const stopResult = await send('workflowRecorder.stop');
                await updateRecordingState();
                const html = buildRecordingStopStatusHtml(stopResult?.summary || {});
                const extraClass = String(stopResult?.summary?.status || '').trim() === 'failed' ? 'error' : '';
                addBubble('bot', html, extraClass);
            } catch (e) {
                addBubble('bot', `<span class="step-label">Error</span><span class="step-text">${esc(e?.message || 'Failed to stop recording.')}</span>`, 'error');
            }
            setSendMode(getModeAfterPanelClose());
            return;
        }
        setSendMode('record');
        addBubble('bot', '<span class="step-label">Record</span><span class="step-text">What workflow should I record? Send your goal in chat to start recording.</span>');
        ui.messageInput?.focus();
    });
};
