import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Save, UserCog, FileText, KeyRound } from 'lucide-react';
import { QAEnvironment, QAEnvironmentAccount } from '../../../types';
import { api } from '../../../services/api';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

interface QAAccountDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    editingAccountId: string | null;
    accountForm: Partial<QAEnvironmentAccount>;
    setAccountForm: React.Dispatch<React.SetStateAction<Partial<QAEnvironmentAccount>>>;
    isAccountPasswordVisible: boolean;
    setIsAccountPasswordVisible: React.Dispatch<React.SetStateAction<boolean>>;
    handleSaveAccount: () => void;
    savingAccount: boolean;
}

const QAAccountDrawer: React.FC<QAAccountDrawerProps> = ({
    isOpen,
    onClose,
    t,
    editingAccountId,
    accountForm,
    setAccountForm,
    isAccountPasswordVisible,
    setIsAccountPasswordVisible,
    handleSaveAccount,
    savingAccount
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const [environmentOptions, setEnvironmentOptions] = useState<QAEnvironment[]>([]);
    const [loadingEnvironments, setLoadingEnvironments] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setLoadingEnvironments(true);
        (async () => {
            try {
                const res = await api.getQAEnvironments();
                const list = Array.isArray(res) ? res : (res as { data?: QAEnvironment[] })?.data;
                if (!cancelled) setEnvironmentOptions(Array.isArray(list) ? list : []);
            } catch {
                if (!cancelled) setEnvironmentOptions([]);
            } finally {
                if (!cancelled) setLoadingEnvironments(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [isOpen]);
    const environmentSelectOptions = environmentOptions.map((env) => ({
        value: String(env.id),
        label: String(env.name || env.id),
    }));

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={editingAccountId ? t('qa.environment.accountDrawer.editTitle') : t('qa.environment.accountDrawer.createTitle')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><UserCog size={22} className="text-white" /></div>}
            footer={(
                <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleSaveAccount}
                        disabled={savingAccount}
                        className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50"
                    >
                        {savingAccount ? (
                            <>
                                <Loader2 className="animate-spin" size={16} />
                                {t('common.saving') || 'Saving...'}
                            </>
                        ) : (
                            <>
                                <Save size={16} />
                                {editingAccountId ? t('common.save') : t('qa.environment.addAccount')}
                            </>
                        )}
                    </button>
                </div>
            )}
        >
            <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
                    {/* Environment Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <UserCog size={14} />
                            </span>
                            <span>{tt('qa.environment.accountDrawer.section.environment', 'Environment')}</span>
                        </h3>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.accountTable.environment')}</label>
                        <StandardCombox
                            options={environmentSelectOptions}
                            value={accountForm.environmentId || ''}
                            onChange={(value) => setAccountForm((prev) => ({ ...prev, environmentId: String(value || '') }))}
                            disabled={loadingEnvironments}
                            placeholder={loadingEnvironments ? (tt('common.loadingGeneric', 'Loading...')) : tt('common.none', 'None')}
                            className="w-full"
                        />
                    </div>

                    {/* Account Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <KeyRound size={14} />
                            </span>
                            <span>{tt('qa.environment.accountDrawer.section.credentials', 'Credentials')}</span>
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.accountTable.account')}</label>
                                <input
                                    type="text"
                                    value={accountForm.accountName || ''}
                                    onChange={(e) => setAccountForm((prev) => ({ ...prev, accountName: e.target.value }))}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.accountTable.password')}</label>
                                <div className="relative">
                                    <input
                                        type={isAccountPasswordVisible ? 'text' : 'password'}
                                        value={accountForm.accountPassword || ''}
                                        onChange={(e) => setAccountForm((prev) => ({ ...prev, accountPassword: e.target.value }))}
                                        className="w-full px-4 py-2 pr-11 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setIsAccountPasswordVisible((prev) => !prev)}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-gray-500 hover:text-gray-700 rounded"
                                        aria-label={isAccountPasswordVisible ? 'Hide password' : 'Show password'}
                                    >
                                        {isAccountPasswordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Description Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <FileText size={14} />
                            </span>
                            <span>{tt('qa.environment.accountDrawer.section.description', 'Description')}</span>
                        </h3>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.field.description')}</label>
                        <RichTextEditor
                            value={accountForm.description || ''}
                            onChange={(value) => setAccountForm((prev) => ({ ...prev, description: value }))}
                            placeholder={t('qa.field.description')}
                            className="min-h-[200px]"
                        />
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default QAAccountDrawer;
