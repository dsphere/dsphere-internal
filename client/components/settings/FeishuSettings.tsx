
import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Key, Lock, FileText, CheckCircle, XCircle, RefreshCw, Plus, Edit2, Trash2, ToggleLeft, ToggleRight, Bell, MessageCircle, Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { api } from '../../services/api';
import { hasApiPermission } from '../../utils/accessControl';
import FeishuAutomationSettings from '../feishu/FeishuAutomationSettings';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface FeishuSettingsProps {
    settings: Record<string, string>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onSaveSuccess?: () => void | Promise<void>;
    activeTab?: FeishuSettingsTabId;
    onRegisterDrawerActions?: (actions: { save: () => void; saving: boolean; canSave: boolean } | null) => void;
}

interface ReplyRule {
    id: number;
    name: string;
    description?: string;
    keywords: string[];
    match_type: 'exact' | 'contains' | 'regex';
    reply_type: 'text' | 'card' | 'template';
    reply_content?: string;
    template_id?: string;
    template_vars?: Record<string, string>;
    enabled: boolean;
    priority: number;
}

const FEISHU_PAYLOAD_KEYS = [
    'feishu_app_id', 'feishu_app_secret', 'feishu_encrypt_key', 'feishu_verification_token',
    'feishu_card_template_id', 'feishu_progress_template_id', 'feishu_bot_enabled',
    'feishu_qr_login_enabled', 'feishu_use_long_connection', 'feishu_bot_user_id',
    'feishu_reminder_enabled', 'feishu_reminder_times', 'feishu_reminder_text', 'feishu_reminder_active_hours',
    'feishu_reply_no_ticket_missing_chat_id', 'feishu_reply_no_ticket_group_not_linked',
    'feishu_reply_assign_owner_success', 'feishu_reply_assign_owner_no_target',
    'feishu_reply_add_watchers_success', 'feishu_reply_add_watchers_no_target',
    'feishu_reply_followup_success', 'feishu_reply_followup_no_content',
    'feishu_sales_group_chat_ids', 'feishu_iteration_group_reply', 'feishu_sales_group_reply', 'feishu_unknown_group_reply'
];

const FEISHU_SECTION_STYLES = {
    container: 'bg-white rounded-2xl border border-slate-200/90 shadow-sm p-7 md:p-8',
    header: 'space-y-2',
    titleRow: 'flex items-center gap-2.5',
    title: 'text-sm font-semibold text-gray-500 uppercase tracking-wider',
    subtitle: 'text-xs leading-5 text-gray-500',
} as const;

export type FeishuSettingsTabId = 'basic' | 'message' | 'automation' | 'rules';

const FeishuSettings: React.FC<FeishuSettingsProps> = ({
    settings,
    handleChange,
    onSaveSuccess,
    activeTab = 'basic',
    onRegisterDrawerActions
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const canEditFeishuOps = hasApiPermission(user, 'FEISHU', 'EDIT');
    const canEditTicketReminders = hasApiPermission(user, 'FEISHU_TICKET_REMINDER', 'EDIT');

    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const [testingReminder, setTestingReminder] = useState(false);
    const [reminderTestResult, setReminderTestResult] = useState<string | null>(null);
    const [showAppSecret, setShowAppSecret] = useState(false);
    const [showEncryptKey, setShowEncryptKey] = useState(false);
    const [showVerificationToken, setShowVerificationToken] = useState(false);

    const [rules, setRules] = useState<ReplyRule[]>([]);
    const [loadingRules, setLoadingRules] = useState(false);
    const [editingRule, setEditingRule] = useState<ReplyRule | null>(null);
    const [showRuleEditor, setShowRuleEditor] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [pendingDeleteRuleId, setPendingDeleteRuleId] = useState<number | null>(null);
    const [automationActions, setAutomationActions] = useState<{ save: () => void; saving: boolean; loading: boolean } | null>(null);
    /** Always read the latest automationActions to avoid stale closure in the effect below. */
    const automationActionsRef = useRef(automationActions);
    automationActionsRef.current = automationActions;

    /** Drawer footer keeps the `save` fn from the last effect run; read latest form state here to avoid stale closures. */
    const settingsRef = useRef(settings);
    settingsRef.current = settings;

    const tt = (key: string, fallback: string) => t(key) || fallback;

    useEffect(() => {
        loadRules();
    }, []);

    const loadRules = async () => {
        setLoadingRules(true);
        try {
            const response = await api.getFeishuReplyRules();
            setRules(response.data || []);
        } catch (error) {
            console.error('Failed to load reply rules:', error);
        } finally {
            setLoadingRules(false);
        }
    };

    const handleTestConnection = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const result = await api.testFeishuConnection();
            setTestResult(result);
        } catch (error: any) {
            setTestResult({ success: false, message: error.message || tt('settings.feishu.testConnection.failed', 'Connection failed') });
        } finally {
            setTesting(false);
        }
    };

    const handleToggleRule = async (ruleId: number, enabled: boolean) => {
        try {
            await api.toggleFeishuReplyRule(ruleId, enabled);
            setRules(prev => prev.map(r => r.id === ruleId ? { ...r, enabled } : r));
            showNotification(enabled ? tt('settings.feishu.rules.enabled', 'Rule enabled') : tt('settings.feishu.rules.disabled', 'Rule disabled'), 'success');
        } catch { showNotification(tt('settings.feishu.common.operationFailed', 'Operation failed'), 'error'); }
    };

    const handleDeleteRule = async (ruleId: number) => {
        setPendingDeleteRuleId(ruleId);
        setDeleteConfirmOpen(true);
    };

    const confirmDeleteRule = async () => {
        if (pendingDeleteRuleId == null) return;
        try {
            await api.deleteFeishuReplyRule(pendingDeleteRuleId);
            setRules(prev => prev.filter(r => r.id !== pendingDeleteRuleId));
            showNotification(tt('settings.feishu.rules.deleted', 'Rule deleted'), 'success');
        } catch { showNotification(tt('settings.feishu.rules.deleteFailed', 'Delete failed'), 'error'); }
        finally {
            setDeleteConfirmOpen(false);
            setPendingDeleteRuleId(null);
        }
    };

    const handleSaveSettings = async () => {
        setSaving(true);
        try {
            const payload: Record<string, string> = {};
            const snap = settingsRef.current;
            FEISHU_PAYLOAD_KEYS.forEach(k => { payload[k] = (snap[k] ?? '').toString().trim(); });
            const result = await api.updateFeishuSettings(payload);
            showNotification(tt('settings.feishu.saved', 'Feishu settings saved'), 'success');
            const ignoredFields = Array.isArray(result?.ignored_fields) ? result.ignored_fields : [];
            if (ignoredFields.includes('feishu_app_id')) {
                showNotification(
                    tt(
                        'settings.feishu.appIdIgnoredWarning',
                        'App ID was empty and ignored to prevent accidental clearing. Use explicit clear to remove it.'
                    ),
                    'warning'
                );
            }
            await onSaveSuccess?.();
        } catch { showNotification(tt('settings.feishu.saveFailed', 'Save failed'), 'error'); }
        finally { setSaving(false); }
    };

    useEffect(() => {
        if (!onRegisterDrawerActions) return;
        if (activeTab === 'rules') {
            onRegisterDrawerActions(null);
            return () => onRegisterDrawerActions(null);
        }
        if (activeTab === 'automation') {
            if (!automationActionsRef.current) return;
            const computedCanSave = canEditFeishuOps && !automationActionsRef.current.loading && !automationActionsRef.current.saving;
            onRegisterDrawerActions({
                save: automationActionsRef.current.save,
                saving: automationActionsRef.current.saving,
                canSave: computedCanSave,
            });
            return () => onRegisterDrawerActions(null);
        }
        onRegisterDrawerActions({
            save: handleSaveSettings,
            saving,
            canSave: canEditFeishuOps
        });
        return () => onRegisterDrawerActions(null);
    }, [onRegisterDrawerActions, activeTab, automationActions]);

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Basic */}
            {activeTab === 'basic' && (
                <div className="space-y-6">
                    {/* Tab Annotation */}
                    <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                        <h3 className="text-sm font-semibold text-slate-700 mb-1">
                            {t('settings.feishu.tab.basic.annotation.title') || 'What is Basic Configuration?'}
                        </h3>
                        <p className="text-sm text-slate-600">
                            {t('settings.feishu.tab.basic.annotation.desc') || 'Configure Feishu bot credentials, ticket card templates, and connection settings for basic functionality.'}
                        </p>
                    </div>
                    <div className={FEISHU_SECTION_STYLES.container}>
                        <div className={FEISHU_SECTION_STYLES.header}>
                            <div className={FEISHU_SECTION_STYLES.titleRow}>
                                <MessageSquare className="text-gray-500" size={20} />
                                <h3 className={FEISHU_SECTION_STYLES.title}>{tt('settings.feishu.section.botConfig.title', 'Ticket Bot Configuration')}</h3>
                            </div>
                            <p className={FEISHU_SECTION_STYLES.subtitle}>{tt('settings.feishu.section.botConfig.subtitle', 'Used for ticket cards, group invites, and follow-up workflows')}</p>
                        </div>

                        <div className="space-y-7">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <Key size={14} className="inline mr-1" />App ID
                                    </label>
                                    <input type="text" name="feishu_app_id" value={settings.feishu_app_id || ''} onChange={handleChange}
                                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" placeholder="cli_xxxxxxxxxxxx" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <Lock size={14} className="inline mr-1" />App Secret
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showAppSecret ? 'text' : 'password'}
                                            name="feishu_app_secret"
                                            value={settings.feishu_app_secret || ''}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                            placeholder="••••••••"
                                        />
                                        <button
                                            type="button"
                                            aria-label={showAppSecret ? 'Hide App Secret' : 'Show App Secret'}
                                            onClick={() => setShowAppSecret((prev) => !prev)}
                                            className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-700"
                                        >
                                            {showAppSecret ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <Lock size={14} className="inline mr-1" />Encrypt Key
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showEncryptKey ? 'text' : 'password'}
                                            name="feishu_encrypt_key"
                                            value={settings.feishu_encrypt_key || ''}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                            placeholder="••••••••"
                                        />
                                        <button
                                            type="button"
                                            aria-label={showEncryptKey ? 'Hide Encrypt Key' : 'Show Encrypt Key'}
                                            onClick={() => setShowEncryptKey((prev) => !prev)}
                                            className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-700"
                                        >
                                            {showEncryptKey ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <Key size={14} className="inline mr-1" />Verification Token
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showVerificationToken ? 'text' : 'password'}
                                            name="feishu_verification_token"
                                            value={settings.feishu_verification_token || ''}
                                            onChange={handleChange}
                                            className="w-full px-3 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
                                            placeholder="••••••••"
                                        />
                                        <button
                                            type="button"
                                            aria-label={showVerificationToken ? 'Hide Verification Token' : 'Show Verification Token'}
                                            onClick={() => setShowVerificationToken((prev) => !prev)}
                                            className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-700"
                                        >
                                            {showVerificationToken ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="border-t border-gray-100 pt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <FileText size={14} className="inline mr-1" />{tt('settings.feishu.cardTemplateId', 'Ticket Card Template ID')}
                                    </label>
                                    <input type="text" name="feishu_card_template_id" value={settings.feishu_card_template_id || ''} onChange={handleChange}
                                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" placeholder="AAqKu8YkKDUMy" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <FileText size={14} className="inline mr-1" />{tt('settings.feishu.progressTemplateId', 'Progress Update Template ID')}
                                    </label>
                                    <input type="text" name="feishu_progress_template_id" value={settings.feishu_progress_template_id || ''} onChange={handleChange}
                                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" placeholder="AAqK695BCBtMo" />
                                </div>
                            </div>

                            <div className="border-t border-gray-100 pt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="flex items-center gap-3">
                                    <input type="checkbox" id="feishu_bot_enabled" name="feishu_bot_enabled"
                                        checked={settings.feishu_bot_enabled === 'true'} onChange={handleChange}
                                        className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500" />
                                    <label htmlFor="feishu_bot_enabled" className="text-sm text-gray-700">{tt('settings.feishu.botEnabled', 'Enable Feishu Bot')}</label>
                                </div>
                                <div className="flex items-center gap-3">
                                    <input type="checkbox" id="feishu_use_long_connection" name="feishu_use_long_connection"
                                        checked={(settings.feishu_use_long_connection ?? 'true') === 'true'} onChange={handleChange}
                                        className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500" />
                                    <label htmlFor="feishu_use_long_connection" className="text-sm text-gray-700">{tt('settings.feishu.longConnection', 'Use Long Connection for Events')}</label>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.botUserId', 'Bot User ID (open_id)')}</label>
                                    <input type="text" name="feishu_bot_user_id" value={settings.feishu_bot_user_id ?? ''} onChange={handleChange}
                                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" placeholder={tt('settings.feishu.botUserIdPlaceholder', 'Used for @bot detection')} />
                                </div>
                            </div>

                            <div className="border-t border-gray-100 pt-6 space-y-3">
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        id="feishu_qr_login_enabled"
                                        name="feishu_qr_login_enabled"
                                        checked={settings.feishu_qr_login_enabled === 'true'}
                                        onChange={handleChange}
                                        className="w-4 h-4 mt-0.5 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                                    />
                                    <div>
                                        <label htmlFor="feishu_qr_login_enabled" className="text-sm font-medium text-gray-800">
                                            {t('settings.feishu.qrLoginEnabled')}
                                        </label>
                                        <p className="text-xs text-gray-500 mt-1">{t('settings.feishu.qrLoginEnabledHint')}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="border-t border-gray-100 pt-6 flex items-center gap-4">
                                <button type="button" onClick={handleTestConnection} disabled={testing}
                                    className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-slate-50 rounded-lg hover:bg-slate-900 disabled:opacity-50 transition-colors text-sm font-medium">
                                    {testing ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                                    {testing ? tt('settings.feishu.testConnection.testing', 'Testing...') : tt('settings.feishu.testConnection.button', 'Test Connection')}
                                </button>
                                {testResult && (
                                    <span className={`text-sm ${testResult.success ? 'text-green-600' : 'text-red-600'}`}>
                                        {testResult.success ? <CheckCircle size={14} className="inline mr-1" /> : <XCircle size={14} className="inline mr-1" />}
                                        {testResult.message}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                </div>
            )}

            {/* Message & Reply */}
            {activeTab === 'message' && (
                <div className="space-y-6">
                    {/* Tab Annotation */}
                    <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                        <h3 className="text-sm font-semibold text-slate-700 mb-1">
                            {t('settings.feishu.tab.message.annotation.title') || 'What is Message and Reply?'}
                        </h3>
                        <p className="text-sm text-slate-600">
                            {t('settings.feishu.tab.message.annotation.desc') || 'Configure ticket reminder schedules and automated replies based on group type and keywords.'}
                        </p>
                    </div>
                    <div className={FEISHU_SECTION_STYLES.container}>
                        <div className={FEISHU_SECTION_STYLES.header}>
                            <div className={FEISHU_SECTION_STYLES.titleRow}>
                                <Bell className="text-gray-500" size={18} />
                                <h3 className="font-semibold text-gray-800 text-sm">{tt('settings.feishu.message.reminder.title', 'Ticket Reminder')}</h3>
                            </div>
                        </div>
                        <div className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                                <div className="flex items-center gap-3">
                                    <input type="checkbox" id="feishu_reminder_enabled" name="feishu_reminder_enabled"
                                        checked={(settings.feishu_reminder_enabled ?? 'false') === 'true'}
                                        onChange={handleChange} disabled={!canEditTicketReminders}
                                        className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500 disabled:opacity-60" />
                                    <label htmlFor="feishu_reminder_enabled" className="text-sm font-medium text-gray-700">{tt('common.enabled', 'Enabled')}</label>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">{tt('settings.feishu.message.reminder.content', 'Reminder Content')}</label>
                                    <input type="text" name="feishu_reminder_text" value={settings.feishu_reminder_text ?? '怎么样啦？'}
                                        onChange={handleChange} disabled={!canEditTicketReminders} placeholder={tt('settings.feishu.message.reminder.contentPlaceholder', 'How is it going?')}
                                        className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm disabled:opacity-60 disabled:bg-gray-50" />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">{tt('settings.feishu.message.reminder.times', 'Reminder Times (comma separated)')}</label>
                                    <input type="text" name="feishu_reminder_times" value={settings.feishu_reminder_times ?? '11:00,17:00'}
                                        onChange={handleChange} disabled={!canEditTicketReminders} placeholder={tt('settings.feishu.message.reminder.timesPlaceholder', '11:00,17:00')}
                                        className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm disabled:opacity-60 disabled:bg-gray-50" />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">{tt('settings.feishu.message.reminder.activeHours', 'Active Quiet Hours')}</label>
                                    <input type="number" min={1} max={168} name="feishu_reminder_active_hours"
                                        value={settings.feishu_reminder_active_hours ?? '24'}
                                        onChange={handleChange} disabled={!canEditTicketReminders} placeholder={tt('settings.feishu.message.reminder.activeHoursPlaceholder', '24')}
                                        className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm disabled:opacity-60 disabled:bg-gray-50" />
                                </div>
                            </div>
                            <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
                                <button type="button" disabled={!canEditTicketReminders || testingReminder}
                                    onClick={async () => {
                                        if (!canEditTicketReminders) return;
                                        setTestingReminder(true); setReminderTestResult(null);
                                        try {
                                            const result = await api.testFeishuReminder();
                                            if (result?.success === false && result?.error) { setReminderTestResult(result.error); return; }
                                            setReminderTestResult(result?.message ?? (result?.sent !== undefined ? tt('settings.feishu.message.reminder.testSent', `Test reminder sent to ${result.sent} groups`) : result?.error ?? tt('settings.feishu.message.reminder.requestDone', 'Request completed')));
                                        } catch (e: any) {
                                            setReminderTestResult(e?.response?.data?.error ?? e?.data?.error ?? (e?.message || tt('settings.feishu.message.reminder.testFailed', 'Reminder test failed')));
                                        } finally { setTestingReminder(false); }
                                    }}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-slate-50 rounded-lg hover:bg-slate-900 disabled:opacity-50 transition-colors text-xs font-medium">
                                    {testingReminder ? <RefreshCw size={12} className="animate-spin" /> : <Bell size={12} />}
                                    {testingReminder ? tt('settings.feishu.message.reminder.testing', 'Testing...') : tt('settings.feishu.message.reminder.testButton', 'Send Test')}
                                </button>
                                {reminderTestResult && <span className="text-xs text-gray-600">{reminderTestResult}</span>}
                            </div>
                        </div>
                    </div>

                    <div className={FEISHU_SECTION_STYLES.container}>
                        <div className={FEISHU_SECTION_STYLES.header}>
                            <div className={FEISHU_SECTION_STYLES.titleRow}>
                                <MessageCircle className="text-gray-500" size={18} />
                                <h3 className="font-semibold text-gray-800 text-sm">{tt('settings.feishu.message.extendedReply.title', 'Extended Command Replies')}</h3>
                            </div>
                        </div>
                        <div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {[
                                    { name: 'feishu_reply_no_ticket_missing_chat_id', label: tt('settings.feishu.message.extendedReply.noTicketMissingChatId', 'No ticket bound (chat not recognized)'), placeholder: tt('settings.feishu.message.extendedReply.noTicketMissingChatIdPlaceholder', 'Current chat is not bound to a ticket.') },
                                    { name: 'feishu_reply_no_ticket_group_not_linked', label: tt('settings.feishu.message.extendedReply.noTicketGroupNotLinked', 'No ticket bound (group not linked)'), placeholder: tt('settings.feishu.message.extendedReply.noTicketGroupNotLinkedPlaceholder', 'Current group is not linked to a ticket.') },
                                    { name: 'feishu_reply_assign_owner_success', label: tt('settings.feishu.message.extendedReply.assignOwnerSuccess', 'Owner changed successfully ({name})'), placeholder: tt('settings.feishu.message.extendedReply.assignOwnerSuccessPlaceholder', 'Owner changed to {name}.') },
                                    { name: 'feishu_reply_assign_owner_no_target', label: tt('settings.feishu.message.extendedReply.assignOwnerNoTarget', 'No @owner hint'), placeholder: tt('settings.feishu.message.extendedReply.assignOwnerNoTargetPlaceholder', 'Please @ the owner to assign') },
                                    { name: 'feishu_reply_add_watchers_success', label: tt('settings.feishu.message.extendedReply.addWatchersSuccess', 'Watchers added ({names})'), placeholder: tt('settings.feishu.message.extendedReply.addWatchersSuccessPlaceholder', 'Added watchers: {names}.') },
                                    { name: 'feishu_reply_add_watchers_no_target', label: tt('settings.feishu.message.extendedReply.addWatchersNoTarget', 'No @watchers hint'), placeholder: tt('settings.feishu.message.extendedReply.addWatchersNoTargetPlaceholder', 'Please @ watchers to add') },
                                    { name: 'feishu_reply_followup_success', label: tt('settings.feishu.message.extendedReply.followupSuccess', 'Follow-up recorded'), placeholder: tt('settings.feishu.message.extendedReply.followupSuccessPlaceholder', 'Follow-up has been recorded.') },
                                    { name: 'feishu_reply_followup_no_content', label: tt('settings.feishu.message.extendedReply.followupNoContent', 'No follow-up content hint'), placeholder: tt('settings.feishu.message.extendedReply.followupNoContentPlaceholder', 'Please input follow-up content.') },
                                ].map(({ name, label, placeholder }) => (
                                    <div key={name}>
                                        <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
                                        <input type="text" name={name} value={settings[name] ?? ''} onChange={handleChange} placeholder={placeholder}
                                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className={FEISHU_SECTION_STYLES.container}>
                        <div className={FEISHU_SECTION_STYLES.header}>
                            <div className={FEISHU_SECTION_STYLES.titleRow}>
                                <MessageSquare className="text-gray-500" size={18} />
                                <h3 className="font-semibold text-gray-800 text-sm">{tt('settings.feishu.message.groupRouting.title', 'Group Type Routing Replies')}</h3>
                            </div>
                        </div>
                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">{tt('settings.feishu.message.groupRouting.salesChatIds', 'Sales Group Chat IDs')}</label>
                                <textarea name="feishu_sales_group_chat_ids" value={settings.feishu_sales_group_chat_ids ?? ''}
                                    onChange={(e) => handleChange(e as unknown as React.ChangeEvent<HTMLInputElement>)}
                                    rows={2} placeholder={tt('settings.feishu.message.groupRouting.salesChatIdsPlaceholder', 'oc_xxx, oc_yyy or newline-separated')}
                                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {[
                                    { name: 'feishu_iteration_group_reply', label: tt('settings.feishu.message.groupRouting.iterationReply', 'Iteration Group Default Reply'), placeholder: tt('settings.feishu.message.groupRouting.iterationReplyPlaceholder', 'This is an iteration group. Send "/progress" to view updates.') },
                                    { name: 'feishu_sales_group_reply', label: tt('settings.feishu.message.groupRouting.salesReply', 'Sales Group Default Reply'), placeholder: tt('settings.feishu.message.groupRouting.salesReplyPlaceholder', 'This is a sales group.') },
                                    { name: 'feishu_unknown_group_reply', label: tt('settings.feishu.message.groupRouting.unknownReply', 'Unknown Group Default Reply'), placeholder: tt('settings.feishu.message.groupRouting.unknownReplyPlaceholder', 'This group is not identified yet.') },
                                ].map(({ name, label, placeholder }) => (
                                    <div key={name}>
                                        <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
                                        <input type="text" name={name} value={settings[name] ?? ''} onChange={handleChange} placeholder={placeholder}
                                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                </div>
            )}

            {/* Automation */}
            {activeTab === 'automation' && (
                <FeishuAutomationSettings onRegisterActions={setAutomationActions} />
            )}

            {/* Auto Reply Rules */}
            {activeTab === 'rules' && (
                <>
                    {/* Tab Annotation */}
                    <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                        <h3 className="text-sm font-semibold text-slate-700 mb-1">
                            {t('settings.feishu.tab.rules.annotation.title') || 'What are Auto Reply Rules?'}
                        </h3>
                        <p className="text-sm text-slate-600">
                            {t('settings.feishu.tab.rules.annotation.desc') || 'Define keyword-triggered auto replies in Feishu groups. Keywords can match exactly, contain, or use regex patterns.'}
                        </p>
                    </div>
                    <div className={FEISHU_SECTION_STYLES.container}>
                    <div className={`${FEISHU_SECTION_STYLES.header} flex justify-between items-start gap-3`}>
                        <div>
                            <div className={FEISHU_SECTION_STYLES.titleRow}>
                                <MessageSquare className="text-gray-500" size={20} />
                                <h3 className={FEISHU_SECTION_STYLES.title}>{tt('settings.feishu.rules.title', 'Auto Reply Rules')}</h3>
                            </div>
                            <p className={FEISHU_SECTION_STYLES.subtitle}>{tt('settings.feishu.rules.subtitle', 'Configure keyword-triggered auto replies')}</p>
                        </div>
                        <button type="button" onClick={() => { setEditingRule(null); setShowRuleEditor(true); }}
                            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 text-slate-50 rounded-lg hover:bg-slate-900 text-sm transition-colors">
                            <Plus size={16} />{tt('settings.feishu.rules.addRule', 'Add Rule')}
                        </button>
                    </div>

                    <div>
                        {loadingRules ? (
                            <div className="text-center py-8 text-gray-500">
                                <RefreshCw size={24} className="animate-spin mx-auto mb-2" />{tt('common.loading', 'Loading...')}
                            </div>
                        ) : rules.length === 0 ? (
                            <div className="text-center py-8 text-gray-500">{tt('settings.feishu.rules.empty', 'No rules yet. Click "Add Rule" to create one')}</div>
                        ) : (
                            <div className="space-y-3">
                                {rules.map(rule => (
                                    <div key={rule.id}
                                        className={`border rounded-xl p-4 transition-colors ${rule.enabled ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-200 bg-slate-50'}`}>
                                        <div className="flex items-start justify-between">
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className={`font-medium ${rule.enabled ? 'text-gray-800' : 'text-gray-400'}`}>{rule.name}</span>
                                                    <span className={`text-xs px-2 py-0.5 rounded-full ${rule.enabled ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-400'}`}>
                                                        {rule.match_type === 'exact' ? tt('settings.feishu.rules.match.exact', 'Exact') : rule.match_type === 'contains' ? tt('settings.feishu.rules.match.contains', 'Contains') : tt('settings.feishu.rules.match.regex', 'Regex')}
                                                    </span>
                                                    <span className={`text-xs px-2 py-0.5 rounded-full ${rule.enabled ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'}`}>
                                                        {rule.reply_type === 'text' ? tt('settings.feishu.rules.reply.text', 'Text') : rule.reply_type === 'card' ? tt('settings.feishu.rules.reply.card', 'Card') : tt('settings.feishu.rules.reply.template', 'Template')}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-1 mt-2">
                                                    {rule.keywords.map((kw, idx) => (
                                                        <span key={idx} className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">{kw}</span>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button type="button" onClick={() => handleToggleRule(rule.id, !rule.enabled)}
                                                    className={`p-1.5 rounded transition-colors ${rule.enabled ? 'text-green-600 hover:bg-green-50' : 'text-gray-400 hover:bg-gray-100'}`}>
                                                    {rule.enabled ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                                                </button>
                                                <button type="button" onClick={() => { setEditingRule(rule); setShowRuleEditor(true); }}
                                                    className="p-1.5 text-gray-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"><Edit2 size={16} /></button>
                                                <button type="button" onClick={() => handleDeleteRule(rule.id)}
                                                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"><Trash2 size={16} /></button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                </>
            )}

            {showRuleEditor && (
                <RuleEditorModal
                    rule={editingRule}
                    onClose={() => { setShowRuleEditor(false); setEditingRule(null); }}
                    onSave={async (ruleData) => {
                        try {
                            if (editingRule) { await api.updateFeishuReplyRule(editingRule.id, ruleData); }
                            else { await api.createFeishuReplyRule(ruleData); }
                            loadRules(); setShowRuleEditor(false); setEditingRule(null);
                            showNotification(editingRule ? tt('settings.feishu.rules.updated', 'Rule updated') : tt('settings.feishu.rules.created', 'Rule created'), 'success');
                        } catch { showNotification(tt('settings.feishu.common.operationFailed', 'Operation failed'), 'error'); }
                    }}
                />
            )}
            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('dialog.confirmDelete.title')}
                message={tt('settings.feishu.rules.deleteConfirm', 'Are you sure you want to delete this rule?')}
                onConfirm={() => { void confirmDeleteRule(); }}
                onCancel={() => {
                    setDeleteConfirmOpen(false);
                    setPendingDeleteRuleId(null);
                }}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

const TemplateVarsEditor: React.FC<{
    vars: Record<string, string>;
    onChange: (vars: Record<string, string>) => void;
}> = ({ vars, onChange }) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => t(key) || fallback;
    const [newKey, setNewKey] = useState('');
    const [newValue, setNewValue] = useState('');

    return (
        <div className="space-y-2">
            {Object.entries(vars).map(([key, value]) => (
                <div key={key} className="flex items-center gap-2">
                    <input type="text" value={key} disabled className="flex-1 px-2 py-1 border border-gray-300 rounded bg-gray-50 text-gray-600 text-sm" />
                    <input type="text" value={value} onChange={e => onChange({ ...vars, [key]: e.target.value })}
                        className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm" placeholder={tt('settings.feishu.rules.templateVarValue', 'Variable value')} />
                    <button type="button" onClick={() => { const n = { ...vars }; delete n[key]; onChange(n); }} className="p-1 text-red-500 hover:bg-red-50 rounded">×</button>
                </div>
            ))}
            <div className="flex items-center gap-2">
                <input type="text" value={newKey} onChange={e => setNewKey(e.target.value)} placeholder={tt('settings.feishu.rules.templateVarName', 'Variable name')} className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm" />
                <input type="text" value={newValue} onChange={e => setNewValue(e.target.value)} placeholder={tt('settings.feishu.rules.templateVarValue', 'Variable value')} className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm" />
                <button type="button" onClick={() => { if (newKey.trim()) { onChange({ ...vars, [newKey.trim()]: newValue }); setNewKey(''); setNewValue(''); } }}
                    className="px-2 py-1 bg-slate-100 text-slate-700 rounded text-sm hover:bg-slate-200">{tt('common.add', 'Add')}</button>
            </div>
        </div>
    );
};

const RuleEditorModal: React.FC<{
    rule: ReplyRule | null;
    onClose: () => void;
    onSave: (data: Partial<ReplyRule>) => void;
}> = ({ rule, onClose, onSave }) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => t(key) || fallback;
    const [formData, setFormData] = useState<Partial<ReplyRule>>({
        name: rule?.name || '', description: rule?.description || '',
        keywords: rule?.keywords || [], match_type: rule?.match_type || 'contains',
        reply_type: rule?.reply_type || 'text', reply_content: rule?.reply_content || '',
        template_id: rule?.template_id || '', enabled: rule?.enabled ?? true, priority: rule?.priority || 100
    });
    const [keywordInput, setKeywordInput] = useState('');

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl shadow-xl max-w-lg w-full mx-4 max-h-[90vh] overflow-y-auto">
                <div className="px-6 py-4 border-b border-gray-200">
                    <h3 className="font-semibold text-gray-800">{rule ? tt('settings.feishu.rules.editRule', 'Edit Rule') : tt('settings.feishu.rules.newRule', 'New Rule')}</h3>
                </div>
                <div className="p-6 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.ruleNameRequired', 'Rule Name *')}</label>
                        <input type="text" value={formData.name || ''} onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('settings.feishu.rules.ruleNamePlaceholder', 'e.g. Help Reply')} />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.keywordsRequired', 'Trigger Keywords *')}</label>
                        <div className="flex gap-2 mb-2">
                            <input type="text" value={keywordInput} onChange={e => setKeywordInput(e.target.value)}
                                onKeyPress={e => { if (e.key === 'Enter' && keywordInput.trim()) { setFormData(prev => ({ ...prev, keywords: [...(prev.keywords || []), keywordInput.trim()] })); setKeywordInput(''); } }}
                                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={tt('settings.feishu.rules.keywordInputPlaceholder', 'Type a keyword and press Enter')} />
                            <button type="button" onClick={() => { if (keywordInput.trim()) { setFormData(prev => ({ ...prev, keywords: [...(prev.keywords || []), keywordInput.trim()] })); setKeywordInput(''); } }}
                                className="px-3 py-2 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200">{tt('common.add', 'Add')}</button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {formData.keywords?.map((kw, idx) => (
                                <span key={idx} className="flex items-center gap-1 px-2 py-1 bg-slate-100 text-slate-700 rounded text-sm">
                                    {kw}
                                    <button onClick={() => setFormData(prev => ({ ...prev, keywords: prev.keywords?.filter((_, i) => i !== idx) }))} className="hover:text-slate-900">×</button>
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.matchType', 'Match Type')}</label>
                            <select value={formData.match_type || 'contains'} onChange={e => setFormData(prev => ({ ...prev, match_type: e.target.value as any }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none">
                                <option value="exact">{tt('settings.feishu.rules.match.exact', 'Exact')}</option>
                                <option value="contains">{tt('settings.feishu.rules.match.contains', 'Contains')}</option>
                                <option value="regex">{tt('settings.feishu.rules.match.regex', 'Regex')}</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.replyType', 'Reply Type')}</label>
                            <select value={formData.reply_type || 'text'} onChange={e => setFormData(prev => ({ ...prev, reply_type: e.target.value as any }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none">
                                <option value="text">{tt('settings.feishu.rules.reply.text', 'Text')}</option>
                                <option value="card">{tt('settings.feishu.rules.reply.card', 'Card')}</option>
                                <option value="template">{tt('settings.feishu.rules.reply.template', 'Template')}</option>
                            </select>
                        </div>
                    </div>
                    {formData.reply_type === 'text' && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.replyContent', 'Reply Content')}</label>
                            <textarea value={formData.reply_content || ''} onChange={e => setFormData(prev => ({ ...prev, reply_content: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none min-h-[80px]" placeholder={tt('settings.feishu.rules.replyContentPlaceholder', 'Enter reply text...')} />
                        </div>
                    )}
                    {formData.reply_type === 'template' && (
                        <div className="space-y-3">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.templateIdRequired', 'Template ID *')}</label>
                                <input type="text" value={formData.template_id || ''} onChange={e => setFormData(prev => ({ ...prev, template_id: e.target.value }))}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="AAqK695BCBtMo" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.templateVars', 'Template Variables')}</label>
                                <TemplateVarsEditor vars={formData.template_vars || {}} onChange={(vars) => setFormData(prev => ({ ...prev, template_vars: vars }))} />
                            </div>
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-4 items-center">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tt('settings.feishu.rules.priority', 'Priority')}</label>
                            <input type="number" value={formData.priority || 100} onChange={e => setFormData(prev => ({ ...prev, priority: parseInt(e.target.value) || 100 }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                        </div>
                        <div className="flex items-center gap-2 pt-5">
                            <input type="checkbox" id="rule_enabled" checked={formData.enabled ?? true}
                                onChange={e => setFormData(prev => ({ ...prev, enabled: e.target.checked }))}
                                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500" />
                            <label htmlFor="rule_enabled" className="text-sm text-gray-700">{tt('settings.feishu.rules.enableRule', 'Enable this rule')}</label>
                        </div>
                    </div>
                </div>
                <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
                    <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">{tt('common.cancel', 'Cancel')}</button>
                    <button type="button" onClick={() => onSave(formData)} className="px-4 py-2 bg-slate-800 text-slate-50 rounded-lg hover:bg-slate-900 transition-colors">{tt('settings.save', 'Save')}</button>
                </div>
            </div>
        </div>
    );
};

export default FeishuSettings;
