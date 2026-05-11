import React from 'react';
import { Loader2, Save, Server, FileText, Info } from 'lucide-react';
import { QAEnvironment } from '../../../types';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

const ENV_ADDRESS_HOST_PORT_PATTERN = /^(localhost|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,})(?::([0-9]{1,5}))?$/;

const validateEnvironmentAddress = (address: string, t: (key: string) => string): string | null => {
    const value = String(address || '').trim();
    if (!value) return null;
    let normalized = value;
    if (/^https?:\/\//i.test(normalized)) {
        normalized = normalized.replace(/^https?:\/\//i, '');
    } else if (/^[a-z]+:\/\//i.test(normalized)) {
        return t('qa.environment.address.validation.domainPortOnly')
            || 'Only domain and optional port are allowed (optional http(s)/www., no path or query).';
    }
    if (/[/?#]/.test(normalized)) {
        return t('qa.environment.address.validation.domainPortOnly')
            || 'Only domain and optional port are allowed (optional http(s)/www., no path or query).';
    }
    const match = normalized.match(ENV_ADDRESS_HOST_PORT_PATTERN);
    if (!match) {
        return t('qa.environment.address.validation.domainPortOnly')
            || 'Only domain and optional port are allowed (optional http(s)/www., no path or query).';
    }
    const portText = match[2];
    if (!portText) return null;
    const port = Number.parseInt(portText, 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return t('qa.environment.address.validation.portRange') || 'Port must be between 1 and 65535.';
    }
    return null;
};

interface QAEnvironmentDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    editingEnvironmentId: string | null;
    environmentForm: Partial<QAEnvironment>;
    setEnvironmentForm: React.Dispatch<React.SetStateAction<Partial<QAEnvironment>>>;
    handleSaveEnvironment: () => void;
    savingEnvironment: boolean;
}

const QAEnvironmentDrawer: React.FC<QAEnvironmentDrawerProps> = ({
    isOpen,
    onClose,
    t,
    editingEnvironmentId,
    environmentForm,
    setEnvironmentForm,
    handleSaveEnvironment,
    savingEnvironment
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const addressValue = String(environmentForm.address || '');
    const addressError = validateEnvironmentAddress(addressValue, t);
    const typeOptions = [
        { value: 'dsphere workspace', label: tt('qa.environment.type.workspace', 'Workspace') },
        { value: 'database', label: tt('qa.environment.type.database', 'Database') },
    ];
    const statusOptions = [
        { value: 'usable', label: tt('qa.environment.status.usable', 'Usable') },
        { value: 'abandon', label: tt('qa.environment.status.abandon', 'Abandon') },
        { value: 'frozen', label: tt('qa.environment.status.frozen', 'Frozen') },
        { value: 'invalid', label: tt('qa.environment.status.invalid', 'Invalid') },
    ];

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={editingEnvironmentId ? t('qa.environment.drawer.editTitle') : t('qa.environment.drawer.createTitle')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Server size={22} className="text-white" /></div>}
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
                        onClick={() => {
                            if (addressError) return;
                            handleSaveEnvironment();
                        }}
                        disabled={savingEnvironment || Boolean(addressError)}
                        className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50"
                    >
                        {savingEnvironment ? (
                            <>
                                <Loader2 className="animate-spin" size={16} />
                                {t('common.saving') || 'Saving...'}
                            </>
                        ) : (
                            <>
                                <Save size={16} />
                                {editingEnvironmentId ? t('common.save') : t('qa.environment.addEnvironment')}
                            </>
                        )}
                    </button>
                </div>
            )}
        >
            <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
                    {/* Name Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Info size={14} />
                            </span>
                            <span>{tt('qa.environment.drawer.section.basicInfo', 'Basic Info')}</span>
                        </h3>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.table.name')}</label>
                        <input
                            type="text"
                            value={environmentForm.name || ''}
                            onChange={(e) => setEnvironmentForm((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* Type & Status Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Server size={14} />
                            </span>
                            <span>{tt('qa.environment.drawer.section.typeStatus', 'Type & Status')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.table.type')}</label>
                                <StandardCombox
                                    options={typeOptions}
                                    value={environmentForm.type || 'dsphere workspace'}
                                    onChange={(value) => setEnvironmentForm((prev) => ({ ...prev, type: String(value) as QAEnvironment['type'] }))}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.table.status')}</label>
                                <StandardCombox
                                    options={statusOptions}
                                    value={environmentForm.status || 'usable'}
                                    onChange={(value) => setEnvironmentForm((prev) => ({ ...prev, status: String(value) as QAEnvironment['status'] }))}
                                    className="w-full"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Address Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Server size={14} />
                            </span>
                            <span>{tt('qa.environment.drawer.section.address', 'Address')}</span>
                        </h3>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.environment.table.address')}</label>
                        <input
                            type="text"
                            value={environmentForm.address || ''}
                            onChange={(e) => setEnvironmentForm((prev) => ({ ...prev, address: e.target.value }))}
                            placeholder={t('qa.environment.address.placeholder')}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        {addressError ? (
                            <p className="mt-1 text-xs text-red-600">{addressError}</p>
                        ) : (
                            <p className="mt-1 text-xs text-gray-500">
                                {t('qa.environment.address.hint') || 'Use domain/domain:port with optional http(s) or www. prefix (example.com, www.example.com, https://db.example.com:3306).'}
                            </p>
                        )}
                    </div>

                    {/* Description Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <FileText size={14} />
                            </span>
                            <span>{tt('qa.environment.drawer.section.description', 'Description')}</span>
                        </h3>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qa.field.description')}</label>
                        <RichTextEditor
                            value={environmentForm.description || ''}
                            onChange={(value) => setEnvironmentForm((prev) => ({ ...prev, description: value }))}
                            placeholder={t('qa.field.description')}
                            className="min-h-[200px]"
                        />
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default QAEnvironmentDrawer;
