
import React, { useState } from 'react';
import { Cloud, ExternalLink, Eye, EyeOff, HardDrive, Lock, Server } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import PlainTextInput from '../uicontrols/PlainTextInput';
import UiSelect from '../uicontrols/UiSelect';

export interface OssPlatformBucketCatalogItem {
    id: number;
    name: string;
    region: string;
    endpoint: string | null;
    bucket: string;
    sort_order?: number;
}

interface StorageSettingsProps {
    settings: Record<string, string>;
    ossPlatformBucketsCatalog: OssPlatformBucketCatalogItem[];
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const StorageSettings: React.FC<StorageSettingsProps> = ({
    settings,
    ossPlatformBucketsCatalog,
    handleChange,
}) => {
    const { t } = useLanguage();
    const [accessKeyIdVisible, setAccessKeyIdVisible] = useState(false);
    const [accessKeySecretVisible, setAccessKeySecretVisible] = useState(false);

    const mode = (settings.oss_storage_mode || 'custom').trim().toLowerCase() === 'platform' ? 'platform' : 'custom';

    const setSyntheticField = (name: string, value: string) => {
        handleChange({
            target: { name, value, type: 'text' },
        } as React.ChangeEvent<HTMLInputElement>);
    };

    const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const region = e.target.value;
        handleChange(e as unknown as React.ChangeEvent<HTMLInputElement>);
        const endpoint = `${region}.aliyuncs.com`;
        setSyntheticField('oss_endpoint', endpoint);
    };

    return (
        <div className="p-6 space-y-5">
            {/* Storage Annotation */}
            <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <h3 className="text-sm font-semibold text-blue-800 mb-1">
                    {t('settings.oss.annotation.title') || 'What is Storage used for?'}
                </h3>
                <p className="text-sm text-blue-600">
                    {t('settings.oss.annotation.desc') || 'Storage configures where to save files uploaded by your team, including attachments, images, and documents. Platform Bucket uses subscription storage limits, while Custom Storage uses your own Aliyun OSS.'}
                </p>
            </div>

            {/* Storage Mode Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                    <HardDrive className="text-blue-600 shrink-0" size={16} aria-hidden />
                    {t('settings.oss.card.modeTitle') || 'Storage Configuration'}
                </h3>
                <p className="text-sm text-gray-600">
                    {t('settings.oss.mode.help') ||
                        'Choose a platform-managed bucket (subscription storage limits apply) or your own Aliyun credentials (usage is tracked; plan cap is not enforced).'}
                </p>
                <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                        {t('settings.oss.mode.storageType') || 'Storage Type'}
                    </label>
                    <UiSelect
                        name="oss_storage_mode_select"
                        value={mode}
                        onChange={(e) => {
                            const id = e.target.value === 'platform' ? 'platform' : 'custom';
                            setSyntheticField('oss_storage_mode', id);
                        }}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm text-gray-800"
                    >
                        <option value="platform">{t('settings.oss.mode.platform') || 'Platform Bucket'}</option>
                        <option value="custom">{t('settings.oss.mode.custom') || 'Custom Storage'}</option>
                    </UiSelect>
                </div>
            </div>

            {mode === 'platform' && (
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <Cloud className="text-sky-600 shrink-0" size={16} aria-hidden />
                        {t('settings.oss.card.platformTitle') || 'Platform Bucket'}
                    </h3>
                    {ossPlatformBucketsCatalog.length > 0 ? (
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                                {t('settings.oss.platformDisplayName') || 'Display Name'}
                            </label>
                            <UiSelect
                                name="oss_platform_bucket_id_select"
                                value={String(settings.oss_platform_bucket_id || '')}
                                onChange={(e) => setSyntheticField('oss_platform_bucket_id', e.target.value)}
                                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm text-gray-800"
                            >
                                <option value="">
                                    {t('settings.oss.platformCatalog.placeholder') || 'Select a bucket…'}
                                </option>
                                {ossPlatformBucketsCatalog.map((row) => (
                                    <option key={row.id} value={String(row.id)}>
                                        {row.name}
                                    </option>
                                ))}
                            </UiSelect>
                        </div>
                    ) : (
                        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                            {t('settings.oss.platformCatalog.empty') ||
                                'No enabled buckets are available yet. Ask your operator to add one in the Operation Platform, or use Custom Storage.'}
                        </p>
                    )}
                </div>
            )}

            {mode === 'custom' && (
                <>
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <Server className="text-indigo-600 shrink-0" size={16} aria-hidden />
                            {t('settings.oss.card.endpointTitle') || 'Endpoint And Bucket'}
                        </h3>
                        <p className="text-sm text-gray-600">
                            {t('settings.oss.endpointCard.help') ||
                                'These fields connect to Alibaba Cloud Object Storage Service (OSS). Create a bucket and access keys in the console, then enter the details below.'}{' '}
                            <a
                                href="https://oss.console.aliyun.com/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
                            >
                                {t('settings.oss.endpointCard.consoleLink') || 'Open Alibaba Cloud OSS Console'}
                                <ExternalLink size={14} className="shrink-0" aria-hidden />
                            </a>
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('settings.oss.region')}</label>
                                <UiSelect
                                    name="oss_region"
                                    value={settings.oss_region || 'oss-cn-hangzhou'}
                                    onChange={handleRegionChange}
                                    className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm text-gray-800"
                                >
                                    <option value="oss-cn-hangzhou">{t('settings.oss.region.option.hangzhou') || 'China East 1 (Hangzhou)'}</option>
                                    <option value="oss-cn-shanghai">{t('settings.oss.region.option.shanghai') || 'China East 2 (Shanghai)'}</option>
                                    <option value="oss-cn-qingdao">{t('settings.oss.region.option.qingdao') || 'China North 1 (Qingdao)'}</option>
                                    <option value="oss-cn-beijing">{t('settings.oss.region.option.beijing') || 'China North 2 (Beijing)'}</option>
                                    <option value="oss-cn-zhangjiakou">{t('settings.oss.region.option.zhangjiakou') || 'China North 3 (Zhangjiakou)'}</option>
                                    <option value="oss-cn-huhehaote">{t('settings.oss.region.option.huhehaote') || 'China North 5 (Hohhot)'}</option>
                                    <option value="oss-cn-shenzhen">{t('settings.oss.region.option.shenzhen') || 'China South 1 (Shenzhen)'}</option>
                                    <option value="oss-cn-guangzhou">{t('settings.oss.region.option.guangzhou') || 'China South 2 (Guangzhou)'}</option>
                                    <option value="oss-cn-chengdu">{t('settings.oss.region.option.chengdu') || 'China Southwest 1 (Chengdu)'}</option>
                                    <option value="oss-cn-hongkong">{t('settings.oss.region.option.hongkong') || 'Hong Kong, China'}</option>
                                </UiSelect>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('settings.oss.endpoint')}</label>
                                <PlainTextInput
                                    name="oss_endpoint"
                                    value={settings.oss_endpoint || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-gray-800"
                                    placeholder={t('settings.oss.placeholder.endpoint') || 'oss-cn-hangzhou.aliyuncs.com'}
                                />
                            </div>
                            <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('settings.oss.bucket')}</label>
                                <PlainTextInput
                                    name="oss_bucket"
                                    value={settings.oss_bucket || ''}
                                    onChange={handleChange}
                                    className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-gray-800"
                                    placeholder={t('settings.oss.placeholder.bucket') || 'my-bucket-name'}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="bg-gray-50 p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <Lock className="text-gray-600 shrink-0" size={16} aria-hidden />
                            {t('settings.oss.card.keysTitle') || 'Access Keys'}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('settings.oss.accessKeyId')}</label>
                                <div className="relative">
                                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                                    <PlainTextInput
                                        name="oss_access_key_id"
                                        value={settings.oss_access_key_id || ''}
                                        onChange={handleChange}
                                        type={accessKeyIdVisible ? 'text' : 'password'}
                                        autoComplete="off"
                                        className="w-full pl-9 pr-11 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-gray-800 bg-white"
                                        placeholder={t('settings.oss.placeholder.accessKeyId') || 'LTAI...'}
                                    />
                                    <button
                                        type="button"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                                        onClick={() => setAccessKeyIdVisible((v) => !v)}
                                        aria-label={accessKeyIdVisible ? 'Hide Access Key Id' : 'Show Access Key Id'}
                                    >
                                        {accessKeyIdVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{t('settings.oss.accessKeySecret')}</label>
                                <div className="relative">
                                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" aria-hidden />
                                    <PlainTextInput
                                        type={accessKeySecretVisible ? 'text' : 'password'}
                                        name="oss_access_key_secret"
                                        value={settings.oss_access_key_secret || ''}
                                        onChange={handleChange}
                                        autoComplete="new-password"
                                        className="w-full pl-9 pr-11 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm text-gray-800 bg-white"
                                        placeholder="••••••••"
                                    />
                                    <button
                                        type="button"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                                        onClick={() => setAccessKeySecretVisible((v) => !v)}
                                        aria-label={accessKeySecretVisible ? 'Hide Access Key Secret' : 'Show Access Key Secret'}
                                    >
                                        {accessKeySecretVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default StorageSettings;
