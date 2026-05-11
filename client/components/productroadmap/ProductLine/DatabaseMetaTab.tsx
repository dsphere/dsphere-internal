import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Code2, Database, Eye, Loader2, RefreshCw, Save, Settings } from 'lucide-react';
import { api } from '../../../services/api';
import { ProductLineDatabaseConnectionConfig, ProductLineDatabaseMeta } from '../../../types';
import { useNotification } from '../../../contexts/useNotification';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import UiButton from '../../uicontrols/UiButton';
import PlainTextInput from '../../uicontrols/PlainTextInput';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../../uicontrols/StandardDrawer';

interface DatabaseMetaTabProps {
    productLineId: string;
    t: (key: string) => string;
    registerToolbar?: (content: React.ReactNode | null) => void;
}

const DEFAULT_DATABASE_META_TEMPLATE: ProductLineDatabaseMeta = {
    version: '1.0.0',
    dialect: 'mysql',
    tables: []
};

const DEFAULT_DATABASE_CONFIG: ProductLineDatabaseConnectionConfig = {
    type: 'mysql',
    host: '',
    port: 3306,
    database: '',
    user: '',
    password: ''
};

const DatabaseMetaTab: React.FC<DatabaseMetaTabProps> = ({ productLineId, t, registerToolbar }) => {
    const { showNotification } = useNotification();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [savingConfig, setSavingConfig] = useState(false);
    const [editorText, setEditorText] = useState('');
    const [loadError, setLoadError] = useState('');
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);
    const [isConfigDrawerOpen, setIsConfigDrawerOpen] = useState(false);
    const [isJsonSourceCollapsed, setIsJsonSourceCollapsed] = useState(true);
    const [selectedPreviewTableKey, setSelectedPreviewTableKey] = useState<string | null>(null);
    const [tableSearchKeyword, setTableSearchKeyword] = useState('');
    const [databaseConfig, setDatabaseConfig] = useState<ProductLineDatabaseConnectionConfig>(DEFAULT_DATABASE_CONFIG);
    const lastSavedEditorTextRef = useRef('');
    const tRef = useRef(t);

    useEffect(() => {
        tRef.current = t;
    }, [t]);

    const hasDatabaseConfig = useMemo(
        () => Boolean(
            databaseConfig.host.trim()
            && databaseConfig.database.trim()
            && databaseConfig.user.trim()
            && databaseConfig.password.trim()
            && Number(databaseConfig.port) > 0
        ),
        [databaseConfig]
    );

    const loadDatabaseMeta = useCallback(async () => {
        if (!productLineId) return;
        setLoading(true);
        setLoadError('');
        try {
            const response = await api.getProductLineDatabaseMeta(productLineId);
            const payload = response?.databaseMeta ?? DEFAULT_DATABASE_META_TEMPLATE;
            const nextText = JSON.stringify(payload, null, 2);
            setEditorText(nextText);
            setUpdatedAt(response?.updatedAt || null);
            setDatabaseConfig(response?.databaseConfig || DEFAULT_DATABASE_CONFIG);
            lastSavedEditorTextRef.current = nextText;
        } catch (error: any) {
            setLoadError(error?.message || tRef.current('roadmap.databaseMeta.loadError'));
            const fallback = JSON.stringify(DEFAULT_DATABASE_META_TEMPLATE, null, 2);
            setEditorText(fallback);
            setUpdatedAt(null);
            setDatabaseConfig(DEFAULT_DATABASE_CONFIG);
            lastSavedEditorTextRef.current = fallback;
        } finally {
            setLoading(false);
        }
    }, [productLineId]);

    useEffect(() => {
        void loadDatabaseMeta();
    }, [loadDatabaseMeta]);

    const parsedResult = useMemo(() => {
        try {
            const parsed = JSON.parse(editorText || '{}');
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return {
                    parsed: null,
                    parseError: t('roadmap.databaseMeta.parseMustBeObject')
                };
            }
            return {
                parsed: parsed as ProductLineDatabaseMeta,
                parseError: ''
            };
        } catch (error: any) {
            return {
                parsed: null,
                parseError: error?.message || t('roadmap.databaseMeta.parseError')
            };
        }
    }, [editorText, t]);

    const parsedDatabaseMeta = parsedResult.parsed;
    const parseError = parsedResult.parseError;

    const hasUnsavedChanges = editorText !== lastSavedEditorTextRef.current;
    const previewTables = Array.isArray(parsedDatabaseMeta?.tables) ? parsedDatabaseMeta?.tables : [];
    const previewTableCatalog = useMemo(
        () => previewTables.map((table, index) => ({
            key: `${String(table?.name || 'table').trim() || 'table'}-${index}`,
            name: String(table?.name || t('roadmap.databaseMeta.unnamedTable')).trim() || t('roadmap.databaseMeta.unnamedTable'),
            table
        })),
        [previewTables, t]
    );
    const normalizedTableSearchKeyword = tableSearchKeyword.trim().toLowerCase();
    const filteredPreviewTableCatalog = useMemo(
        () => previewTableCatalog.filter((item) => item.name.toLowerCase().includes(normalizedTableSearchKeyword)),
        [normalizedTableSearchKeyword, previewTableCatalog]
    );

    useEffect(() => {
        if (filteredPreviewTableCatalog.length === 0) {
            setSelectedPreviewTableKey(null);
            return;
        }
        if (!selectedPreviewTableKey || !filteredPreviewTableCatalog.some((item) => item.key === selectedPreviewTableKey)) {
            setSelectedPreviewTableKey(filteredPreviewTableCatalog[0].key);
        }
    }, [filteredPreviewTableCatalog, selectedPreviewTableKey]);

    const selectedPreviewTable = useMemo(
        () => filteredPreviewTableCatalog.find((item) => item.key === selectedPreviewTableKey)?.table || null,
        [filteredPreviewTableCatalog, selectedPreviewTableKey]
    );

    const handleSave = useCallback(async () => {
        if (!productLineId) return;
        if (!parsedDatabaseMeta) {
            showNotification(t('roadmap.databaseMeta.invalidBeforeSave'), 'error');
            return;
        }
        setSaving(true);
        try {
            const response = await api.updateProductLineDatabaseMeta(productLineId, parsedDatabaseMeta);
            const nextText = JSON.stringify(response?.databaseMeta ?? parsedDatabaseMeta, null, 2);
            setEditorText(nextText);
            setUpdatedAt(response?.updatedAt || null);
            setDatabaseConfig(response?.databaseConfig || databaseConfig);
            lastSavedEditorTextRef.current = nextText;
            showNotification(t('roadmap.databaseMeta.saveSuccess'), 'success');
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.databaseMeta.saveError'), 'error');
        } finally {
            setSaving(false);
        }
    }, [databaseConfig, parsedDatabaseMeta, productLineId, showNotification, t]);

    const handleSaveDatabaseConfig = async () => {
        if (!productLineId) return;
        if (!hasDatabaseConfig) {
            showNotification(t('roadmap.databaseMeta.configInvalid'), 'error');
            return;
        }
        setSavingConfig(true);
        try {
            const response = await api.upsertProductLineDatabaseMetaConfig(productLineId, databaseConfig);
            setDatabaseConfig(response?.databaseConfig || databaseConfig);
            setUpdatedAt(response?.updatedAt || null);
            showNotification(t('roadmap.databaseMeta.configSaveSuccess'), 'success');
            setIsConfigDrawerOpen(false);
        } catch (error: any) {
            showNotification(error?.message || t('roadmap.databaseMeta.configSaveError'), 'error');
        } finally {
            setSavingConfig(false);
        }
    };

    const handleRefreshFromDatabase = useCallback(async () => {
        if (!productLineId) return;
        setRefreshing(true);
        setLoadError('');
        try {
            const response = await api.refreshProductLineDatabaseMeta(productLineId);
            const refreshedMeta = response?.databaseMeta ?? DEFAULT_DATABASE_META_TEMPLATE;
            const nextText = JSON.stringify(refreshedMeta, null, 2);
            setEditorText(nextText);
            lastSavedEditorTextRef.current = nextText;
            setUpdatedAt(response?.updatedAt || null);
            setDatabaseConfig(response?.databaseConfig || databaseConfig);
            showNotification(t('roadmap.databaseMeta.refreshSuccess'), 'success');
        } catch (error: any) {
            const message = error?.message || t('roadmap.databaseMeta.refreshError');
            setLoadError(message);
            showNotification(message, 'error');
        } finally {
            setRefreshing(false);
        }
    }, [databaseConfig, productLineId, showNotification, t]);

    const handleOpenConfigDrawer = useCallback(() => {
        setIsConfigDrawerOpen(true);
    }, []);

    const toolbarButtons = useMemo(
        () => (
            <>
                <CardListActionButton
                    onClick={handleOpenConfigDrawer}
                    icon={<Settings size={14} />}
                    label={t('roadmap.databaseMeta.configButton')}
                    variant="secondary"
                />
                <CardListActionButton
                    onClick={handleRefreshFromDatabase}
                    disabled={refreshing}
                    icon={refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    label={t('common.refresh')}
                    variant="secondary"
                />
                <CardListActionButton
                    onClick={handleSave}
                    disabled={saving || !hasUnsavedChanges || !!parseError}
                    icon={saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    label={t('common.save')}
                    variant="primary"
                />
            </>
        ),
        [handleOpenConfigDrawer, handleRefreshFromDatabase, handleSave, hasUnsavedChanges, parseError, refreshing, saving, t]
    );

    useEffect(() => {
        if (!registerToolbar) return;
        registerToolbar(toolbarButtons);
        return () => registerToolbar(null);
    }, [registerToolbar, toolbarButtons]);

    if (loading) {
        return (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm min-h-[520px] flex items-center justify-center">
                <div className="inline-flex items-center gap-2 text-sm text-gray-600">
                    <Loader2 size={16} className="animate-spin" />
                    {t('roadmap.databaseMeta.loading')}
                </div>
            </div>
        );
    }

    return (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden min-h-[520px] flex flex-col">
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3 bg-gray-50">
                <div className="flex items-center gap-3">
                    <Database size={16} className="text-blue-600" />
                    <div>
                        <div className="text-sm font-semibold text-gray-800">{t('roadmap.databaseMeta.title')}</div>
                        <div className="text-xs text-gray-500">
                            {updatedAt
                                ? `${t('roadmap.databaseMeta.updatedAt')}: ${new Date(updatedAt).toLocaleString()}`
                                : t('roadmap.databaseMeta.updatedAtEmpty')}
                        </div>
                    </div>
                </div>
                {!registerToolbar ? <div className="flex items-center gap-2">{toolbarButtons}</div> : null}
            </div>

            <div className="p-5 border-b border-gray-100 bg-white">
                <p className="text-xs text-gray-500">
                    {t('roadmap.databaseMeta.hint')}
                </p>
                {loadError ? (
                    <p className="text-xs text-red-600 mt-2">{loadError}</p>
                ) : null}
                {parseError ? (
                    <p className="text-xs text-red-600 mt-2">{t('roadmap.databaseMeta.invalidJson')}: {parseError}</p>
                ) : null}
            </div>

            <div className={`grid ${isJsonSourceCollapsed ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'} gap-0 flex-1 min-h-0`}>
                {!isJsonSourceCollapsed ? (
                    <div className="border-r border-gray-100 min-h-0 flex flex-col">
                        <div className="px-5 py-2 border-b border-gray-100 bg-gray-50 text-xs font-semibold text-gray-600 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-2">
                                <Code2 size={14} />
                                {t('roadmap.databaseMeta.editorTitle')}
                            </div>
                            <UiButton
                                type="button"
                                onClick={() => setIsJsonSourceCollapsed(true)}
                                className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-gray-800"
                            >
                                <ChevronDown size={13} />
                                {t('roadmap.databaseMeta.collapseJson')}
                            </UiButton>
                        </div>
                        <div className="flex-1 min-h-0 p-4">
                            <textarea
                                value={editorText}
                                onChange={(event) => setEditorText(event.target.value)}
                                spellCheck={false}
                                className="w-full h-full min-h-[320px] resize-none border border-gray-200 rounded-lg p-3 font-mono text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                placeholder={`{\n  "version": "1.0.0",\n  "dialect": "mysql",\n  "tables": []\n}`}
                            />
                        </div>
                    </div>
                ) : null}
                <div className="min-h-0 flex flex-col">
                    <div className="px-5 py-2 border-b border-gray-100 bg-gray-50 text-xs font-semibold text-gray-600 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2">
                            <Eye size={14} />
                            {t('roadmap.databaseMeta.previewTitle')}
                        </div>
                        {isJsonSourceCollapsed ? (
                            <UiButton
                                type="button"
                                onClick={() => setIsJsonSourceCollapsed(false)}
                                className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-gray-800"
                            >
                                <ChevronRight size={13} />
                                {t('roadmap.databaseMeta.expandJson')}
                            </UiButton>
                        ) : null}
                    </div>
                    <div className="flex-1 min-h-0 overflow-auto p-4">
                        {!parsedDatabaseMeta ? (
                            <div className="text-sm text-gray-500">{t('roadmap.databaseMeta.previewUnavailable')}</div>
                        ) : previewTableCatalog.length > 0 ? (
                            <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-3 min-h-full">
                                <div className="border border-gray-200 rounded-lg bg-gray-50/60 min-h-0 flex flex-col">
                                    <div className="px-3 py-2 border-b border-gray-200 text-xs font-semibold text-gray-600">
                                        {t('roadmap.databaseMeta.tableCatalogTitle')}
                                    </div>
                                    <div className="p-2 border-b border-gray-200">
                                        <PlainTextInput
                                            value={tableSearchKeyword}
                                            onChange={(event) => setTableSearchKeyword(event.target.value)}
                                            placeholder={t('roadmap.databaseMeta.tableCatalogSearchPlaceholder')}
                                            className="w-full h-8 text-xs border border-gray-200 rounded-md px-2.5"
                                        />
                                    </div>
                                    <div className="flex-1 min-h-0 overflow-auto p-2 space-y-1">
                                        {filteredPreviewTableCatalog.length === 0 ? (
                                            <div className="text-xs text-gray-500 px-2 py-2">
                                                {t('roadmap.databaseMeta.tableCatalogNoResults')}
                                            </div>
                                        ) : filteredPreviewTableCatalog.map((item) => (
                                            <UiButton
                                                key={item.key}
                                                type="button"
                                                onClick={() => setSelectedPreviewTableKey(item.key)}
                                                className={`w-full text-left px-2.5 py-2 rounded-md text-sm border transition-colors ${selectedPreviewTableKey === item.key
                                                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                                                    : 'border-transparent hover:border-gray-200 hover:bg-white text-gray-700'
                                                    }`}
                                            >
                                                {item.name}
                                            </UiButton>
                                        ))}
                                    </div>
                                </div>
                                <div className="min-h-0">
                                    {!selectedPreviewTable ? (
                                        <div className="text-sm text-gray-500">{t('roadmap.databaseMeta.previewUnavailable')}</div>
                                    ) : (() => {
                                        const table = selectedPreviewTable;
                                        const columns = Array.isArray(table?.columns) ? table.columns : [];
                                        const indexes = Array.isArray(table?.indexes) ? table.indexes : [];
                                        const foreignKeys = Array.isArray(table?.foreignKeys) ? table.foreignKeys : [];
                                        return (
                                            <div className="border border-gray-200 rounded-lg p-3 bg-white">
                                                <div className="text-sm font-semibold text-gray-800">{table?.name || t('roadmap.databaseMeta.unnamedTable')}</div>
                                                {table?.comment ? <div className="text-xs text-gray-500 mt-1">{table.comment}</div> : null}
                                                <div className="grid grid-cols-3 gap-3 mt-3 text-xs mb-3">
                                                    <div className="bg-gray-50 rounded p-2 border border-gray-100">
                                                        <div className="text-gray-500">{t('roadmap.databaseMeta.columnsCount')}</div>
                                                        <div className="text-gray-800 font-medium mt-1">{columns.length}</div>
                                                    </div>
                                                    <div className="bg-gray-50 rounded p-2 border border-gray-100">
                                                        <div className="text-gray-500">{t('roadmap.databaseMeta.indexesCount')}</div>
                                                        <div className="text-gray-800 font-medium mt-1">{indexes.length}</div>
                                                    </div>
                                                    <div className="bg-gray-50 rounded p-2 border border-gray-100">
                                                        <div className="text-gray-500">{t('roadmap.databaseMeta.foreignKeysCount')}</div>
                                                        <div className="text-gray-800 font-medium mt-1">{foreignKeys.length}</div>
                                                    </div>
                                                </div>

                                                <div className="space-y-3">
                                                    <div>
                                                        <div className="text-xs font-semibold text-gray-600 mb-1.5">{t('roadmap.databaseMeta.columns')}</div>
                                                        {columns.length === 0 ? (
                                                            <div className="text-xs text-gray-400">{t('roadmap.databaseMeta.noColumns')}</div>
                                                        ) : (
                                                            <div className="overflow-x-auto border border-gray-200 rounded">
                                                                <table className="w-full text-xs">
                                                                    <thead className="bg-gray-50 text-gray-600">
                                                                        <tr>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.colName')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.colType')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.colNullable')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.colDefault')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.colComment')}</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {columns.map((column, columnIdx) => (
                                                                            <tr key={`${table?.name || 'table'}-col-${columnIdx}`} className="border-t border-gray-100 text-gray-700">
                                                                                <td className="px-2 py-1.5">{column?.name || '-'}</td>
                                                                                <td className="px-2 py-1.5">{column?.type || '-'}</td>
                                                                                <td className="px-2 py-1.5">
                                                                                    {column?.nullable === true
                                                                                        ? t('roadmap.databaseMeta.valueYes')
                                                                                        : column?.nullable === false
                                                                                            ? t('roadmap.databaseMeta.valueNo')
                                                                                            : '-'}
                                                                                </td>
                                                                                <td className="px-2 py-1.5">{column?.default ?? '-'}</td>
                                                                                <td className="px-2 py-1.5">{column?.comment || '-'}</td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div>
                                                        <div className="text-xs font-semibold text-gray-600 mb-1.5">{t('roadmap.databaseMeta.indexes')}</div>
                                                        {indexes.length === 0 ? (
                                                            <div className="text-xs text-gray-400">{t('roadmap.databaseMeta.noIndexes')}</div>
                                                        ) : (
                                                            <div className="overflow-x-auto border border-gray-200 rounded">
                                                                <table className="w-full text-xs">
                                                                    <thead className="bg-gray-50 text-gray-600">
                                                                        <tr>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.indexName')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.indexColumns')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.indexUnique')}</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {indexes.map((idx, idxIndex) => (
                                                                            <tr key={`${table?.name || 'table'}-idx-${idxIndex}`} className="border-t border-gray-100 text-gray-700">
                                                                                <td className="px-2 py-1.5">{idx?.name || '-'}</td>
                                                                                <td className="px-2 py-1.5">
                                                                                    {Array.isArray(idx?.columns) && idx.columns.length > 0
                                                                                        ? idx.columns.join(', ')
                                                                                        : '-'}
                                                                                </td>
                                                                                <td className="px-2 py-1.5">
                                                                                    {idx?.unique === true
                                                                                        ? t('roadmap.databaseMeta.valueYes')
                                                                                        : idx?.unique === false
                                                                                            ? t('roadmap.databaseMeta.valueNo')
                                                                                            : '-'}
                                                                                </td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div>
                                                        <div className="text-xs font-semibold text-gray-600 mb-1.5">{t('roadmap.databaseMeta.foreignKeys')}</div>
                                                        {foreignKeys.length === 0 ? (
                                                            <div className="text-xs text-gray-400">{t('roadmap.databaseMeta.noForeignKeys')}</div>
                                                        ) : (
                                                            <div className="overflow-x-auto border border-gray-200 rounded">
                                                                <table className="w-full text-xs">
                                                                    <thead className="bg-gray-50 text-gray-600">
                                                                        <tr>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.fkName')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.fkColumn')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.fkReference')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.fkOnDelete')}</th>
                                                                            <th className="px-2 py-1.5 text-left font-medium">{t('roadmap.databaseMeta.fkOnUpdate')}</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {foreignKeys.map((fk, fkIndex) => (
                                                                            <tr key={`${table?.name || 'table'}-fk-${fkIndex}`} className="border-t border-gray-100 text-gray-700">
                                                                                <td className="px-2 py-1.5">{fk?.name || '-'}</td>
                                                                                <td className="px-2 py-1.5">{fk?.column || '-'}</td>
                                                                                <td className="px-2 py-1.5">
                                                                                    {fk?.referencesTable
                                                                                        ? `${fk.referencesTable}.${fk.referencesColumn || '-'}`
                                                                                        : '-'}
                                                                                </td>
                                                                                <td className="px-2 py-1.5">{fk?.onDelete || '-'}</td>
                                                                                <td className="px-2 py-1.5">{fk?.onUpdate || '-'}</td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>
                        ) : (
                            <pre className="text-xs text-gray-700 whitespace-pre-wrap break-words">{JSON.stringify(parsedDatabaseMeta, null, 2)}</pre>
                        )}
                    </div>
                </div>
            </div>

            <StandardDrawer
                isOpen={isConfigDrawerOpen}
                onClose={() => setIsConfigDrawerOpen(false)}
                title={t('roadmap.databaseMeta.configDrawerTitle')}
                subtitle={t('roadmap.databaseMeta.configDrawerSubtitle')}
                headerIcon={<Database size={18} />}
                widthClass="md:w-[600px]"
                contentClassName="flex min-h-0 flex-1 flex-col overflow-y-auto p-6 bg-gray-50/50 space-y-4"
                annotation={{
                    title: 'How this connection is used',
                    description: 'Provide a read-only MySQL connection for metadata sync. After saving, click Refresh to import the latest tables, columns, indexes, and foreign keys into this Product Line. This does not change application runtime DB settings or write any business data.',
                }}
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: () => setIsConfigDrawerOpen(false),
                        variant: 'secondary'
                    },
                    {
                        id: 'save',
                        label: savingConfig ? t('roadmap.databaseMeta.savingConfig') : t('common.save'),
                        icon: savingConfig ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
                        onClick: () => void handleSaveDatabaseConfig(),
                        disabled: savingConfig || !hasDatabaseConfig,
                        variant: 'primary'
                    }
                ]}
            >
                <StandardDrawerFormCard>
                    <StandardDrawerFormCardTitle icon={<Database size={16} />}>
                        {t('roadmap.databaseMeta.configDrawerTitle')}
                    </StandardDrawerFormCardTitle>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbType')}</label>
                            <div className="px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-sm text-gray-700">
                                MySQL
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbHost')}</label>
                                <PlainTextInput
                                    value={databaseConfig.host}
                                    onChange={(event) => setDatabaseConfig((prev) => ({ ...prev, host: event.target.value }))}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                    placeholder="127.0.0.1"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbPort')}</label>
                                <PlainTextInput
                                    value={String(databaseConfig.port || '')}
                                    onChange={(event) => {
                                        const numeric = Number(event.target.value);
                                        setDatabaseConfig((prev) => ({ ...prev, port: Number.isFinite(numeric) ? numeric : 0 }));
                                    }}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                    placeholder="3306"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbName')}</label>
                            <PlainTextInput
                                value={databaseConfig.database}
                                onChange={(event) => setDatabaseConfig((prev) => ({ ...prev, database: event.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                placeholder="dsphere_internal"
                            />
                        </div>
                    </div>
                </StandardDrawerFormCard>

                <StandardDrawerFormCard>
                    <StandardDrawerFormCardTitle icon={<Settings size={16} />}>
                        {t('roadmap.databaseMeta.dbUser')} / {t('roadmap.databaseMeta.dbPassword')}
                    </StandardDrawerFormCardTitle>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbUser')}</label>
                            <PlainTextInput
                                value={databaseConfig.user}
                                onChange={(event) => setDatabaseConfig((prev) => ({ ...prev, user: event.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                placeholder="root"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.databaseMeta.dbPassword')}</label>
                            <PlainTextInput
                                type="password"
                                value={databaseConfig.password}
                                onChange={(event) => setDatabaseConfig((prev) => ({ ...prev, password: event.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                placeholder="********"
                            />
                        </div>
                    </div>
                </StandardDrawerFormCard>

                <StandardDrawerFormCard className="bg-blue-50 border-blue-100">
                    <p className="text-xs text-blue-700">
                        {t('roadmap.databaseMeta.configEncryptionHint')}
                    </p>
                </StandardDrawerFormCard>
            </StandardDrawer>
        </div>
    );
};

export default DatabaseMetaTab;
