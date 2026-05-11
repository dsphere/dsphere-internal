import React, { useEffect, useMemo, useState } from 'react';
import { Mail, Plus, Trash2, Edit2, Save, X, Server, UserCircle2 } from 'lucide-react';
import { CustomerRegistrationMailConfig, ProductLine } from '../../types';
import { api } from '../../services/api';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';

type ConfigFormState = Omit<CustomerRegistrationMailConfig, 'id' | 'createdAt' | 'updatedAt'>;

const EMPTY_FORM: ConfigFormState = {
  name: '',
  imapHost: '',
  imapPort: '993',
  imapUser: '',
  imapPass: '',
  mailFolder: 'INBOX',
  subjectFilter: '',
  contentKeywords: '',
  productLineId: null,
  enabled: true,
};

interface CustomerRegistrationMailConfigDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const CustomerRegistrationMailConfigDrawer: React.FC<CustomerRegistrationMailConfigDrawerProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configs, setConfigs] = useState<CustomerRegistrationMailConfig[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [form, setForm] = useState<ConfigFormState>(EMPTY_FORM);

  const loadData = async () => {
    setLoading(true);
    try {
      const [configRows, productLineRows] = await Promise.all([
        api.getCustomerRegistrationMailConfigs(),
        api.getProductLines(),
      ]);
      setConfigs(Array.isArray(configRows) ? configRows : []);
      setProductLines(Array.isArray(productLineRows) ? productLineRows : []);
      setEditingId(null);
      setIsFormOpen(false);
      setForm(EMPTY_FORM);
    } catch (error) {
      console.error('Failed to load customer registration mail configs', error);
      showNotification(t('customer.mailConfig.message.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadData();
  }, [isOpen]);

  const setFormValue = <K extends keyof ConfigFormState>(key: K, value: ConfigFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handlePickConfig = (config: CustomerRegistrationMailConfig) => {
    setEditingId(config.id);
    setIsFormOpen(true);
    setForm({
      name: config.name || '',
      imapHost: config.imapHost || '',
      imapPort: config.imapPort || '993',
      imapUser: config.imapUser || '',
      imapPass: config.imapPass || '',
      mailFolder: config.mailFolder || 'INBOX',
      subjectFilter: config.subjectFilter || '',
      contentKeywords: config.contentKeywords || '',
      productLineId: config.productLineId || null,
      enabled: Boolean(config.enabled),
    });
  };

  const handleCreateNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const handleCancelForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(false);
  };

  const handleSave = async () => {
    if (!form.imapHost || !form.imapUser) {
      showNotification(t('customer.mailConfig.validation.imapRequired'), 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        imapPort: String(form.imapPort || '').trim() || '993',
      };
      const nextRows = editingId
        ? await api.updateCustomerRegistrationMailConfig(editingId, payload)
        : await api.createCustomerRegistrationMailConfig(payload);
      setConfigs(Array.isArray(nextRows) ? nextRows : []);
      const persisted = Array.isArray(nextRows)
        ? nextRows.find((row) => row.id === editingId) || nextRows[0]
        : null;
      if (persisted) {
        setEditingId(null);
        setIsFormOpen(false);
        setForm(EMPTY_FORM);
      }
      showNotification(t('customer.mailConfig.message.saved'), 'success');
    } catch (error) {
      console.error('Failed to save customer registration mail config', error);
      showNotification(t('customer.mailConfig.message.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingId) return;
    setSaving(true);
    try {
      const nextRows = await api.deleteCustomerRegistrationMailConfig(editingId);
      setConfigs(Array.isArray(nextRows) ? nextRows : []);
      handleCancelForm();
      setShowDeleteDialog(false);
      showNotification(t('customer.mailConfig.message.deleted'), 'success');
    } catch (error) {
      console.error('Failed to delete customer registration mail config', error);
      showNotification(t('customer.mailConfig.message.deleteFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const productLineById = useMemo(() => {
    const map = new Map<string, ProductLine>();
    for (const line of productLines) {
      map.set(String(line.id), line);
    }
    return map;
  }, [productLines]);

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('customer.mailConfig.title')}
      subtitle={t('customer.mailConfig.subtitle')}
      widthClass="w-full md:w-[80vw] md:min-w-[800px]"
      headerIcon={<Mail size={18} />}
      footerRightActions={[
        {
          id: 'cancel-mail-config',
          label: t('common.close', 'Close'),
          onClick: onClose,
          variant: 'secondary',
        },
        {
          id: 'save-mail-config',
          label: saving ? t('common.saving', 'Saving...') : t('common.save', 'Save'),
          onClick: () => {
            void handleSave();
          },
          disabled: saving || loading || !isFormOpen,
          variant: 'primary',
        },
      ]}
      footerDeleteAction={undefined}
    >
      <div className="p-5 space-y-5">
        {/* Annotation Banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <Mail size={18} className="text-blue-600 mt-0.5 shrink-0" />
            <div className="text-sm text-blue-800">
              <p className="font-semibold mb-1">{t('customer.mailConfig.annotation.title')}</p>
              <p className="text-blue-700">
                {t('customer.mailConfig.annotation.description')}
              </p>
            </div>
          </div>
        </div>

        {!isFormOpen && (
          <button
            type="button"
            onClick={handleCreateNew}
            className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors flex items-center justify-center gap-2 font-medium"
          >
            <Plus size={18} />
            {t('customer.mailConfig.addNew')}
          </button>
        )}

        {isFormOpen && (
          <div className="bg-gray-50 p-4 rounded-xl border border-blue-200 animate-fade-in shadow-sm">
            <div className="flex justify-between items-center mb-3">
              <h4 className="font-semibold text-gray-800">{editingId ? t('customer.mailConfig.editTitle') : t('customer.mailConfig.newTitle')}</h4>
              <button onClick={handleCancelForm} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.name')}</span>
                <input className="w-full border rounded-lg px-3 py-2" value={form.name} onChange={(e) => setFormValue('name', e.target.value)} />
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.productLine')}</span>
                <ProductLineMultiSelect
                  productLines={productLines}
                  selectedIds={form.productLineId ? [String(form.productLineId)] : []}
                  onChange={(ids) => setFormValue('productLineId', ids[0] || null)}
                  selectionMode="single"
                  showLabel={false}
                  placeholder={t('customer.mailConfig.placeholder.unassigned')}
                />
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.imapHost')}</span>
                <div className="relative">
                  <Server size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input className="w-full border rounded-lg pl-8 pr-3 py-2" value={form.imapHost} onChange={(e) => setFormValue('imapHost', e.target.value)} />
                </div>
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.imapPort')}</span>
                <input className="w-full border rounded-lg px-3 py-2" value={form.imapPort} onChange={(e) => setFormValue('imapPort', e.target.value)} />
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.imapUser')}</span>
                <div className="relative">
                  <UserCircle2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input className="w-full border rounded-lg pl-8 pr-3 py-2" value={form.imapUser} onChange={(e) => setFormValue('imapUser', e.target.value)} />
                </div>
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.imapPassword')}</span>
                <input type="password" className="w-full border rounded-lg px-3 py-2" value={form.imapPass} onChange={(e) => setFormValue('imapPass', e.target.value)} />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.mailFolder')}</span>
                <input className="w-full border rounded-lg px-3 py-2" value={form.mailFolder} onChange={(e) => setFormValue('mailFolder', e.target.value)} />
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.subjectFilter')}</span>
                <input className="w-full border rounded-lg px-3 py-2" value={form.subjectFilter} onChange={(e) => setFormValue('subjectFilter', e.target.value)} />
              </label>
              <label className="text-sm">
                <span className="block mb-1 text-gray-600">{t('customer.mailConfig.form.contentKeywords')}</span>
                <input className="w-full border rounded-lg px-3 py-2" value={form.contentKeywords} onChange={(e) => setFormValue('contentKeywords', e.target.value)} />
              </label>
              <label className="text-sm flex items-center gap-2 md:col-span-2">
                <input type="checkbox" checked={form.enabled} onChange={(e) => setFormValue('enabled', e.target.checked)} />
                {t('customer.mailConfig.form.enabled')}
              </label>
            </div>
            <div className="pt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelForm}
                className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-200 rounded-lg"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void handleSave();
                }}
                className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
              >
                {saving ? t('common.saving', 'Saving...') : <><Save size={14} /> {t('common.save', 'Save')}</>}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => setShowDeleteDialog(true)}
                  className="px-3 py-1.5 text-sm bg-red-50 text-red-700 rounded-lg hover:bg-red-100 border border-red-200 inline-flex items-center gap-1.5"
                >
                  <Trash2 size={14} />
                  {t('common.delete', 'Delete')}
                </button>
              )}
            </div>
          </div>
        )}

        {configs.length === 0 ? (
          <div className="text-center py-10 bg-white rounded-xl border border-dashed border-gray-300">
            <p className="text-gray-500">{t('customer.mailConfig.empty')}</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.name')}</th>
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.mailbox')}</th>
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.server')}</th>
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.productLine')}</th>
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.status')}</th>
                    <th className="px-4 py-3 font-medium">{t('customer.mailConfig.table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {configs.map((config) => (
                    <tr key={config.id} className="hover:bg-blue-50/20 transition-colors group">
                      <td className="px-4 py-3">
                        <div className="text-sm font-semibold text-gray-800">{config.name || '-'}</div>
                        <div className="text-xs text-gray-500">{config.mailFolder || 'INBOX'}</div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{config.imapUser || '-'}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{config.imapHost || '-'}:{config.imapPort || '993'}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {(() => {
                          const line = config.productLineId ? productLineById.get(String(config.productLineId)) : undefined;
                          if (!line) return '-';
                          return (
                            <div className="flex items-center gap-2">
                              {line.logo_url ? (
                                <img
                                  src={line.logo_url}
                                  alt={line.name || 'Product Line'}
                                  className="w-5 h-5 rounded object-contain border border-gray-100 shrink-0"
                                />
                              ) : (
                                <div className="w-5 h-5 rounded bg-gray-100 text-gray-500 flex items-center justify-center text-[10px] font-semibold shrink-0">
                                  {(line.name || '?').charAt(0).toUpperCase()}
                                </div>
                              )}
                              <span>{line.name || '-'}</span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
                            config.enabled
                              ? 'bg-green-50 text-green-700 border-green-100'
                              : 'bg-gray-100 text-gray-600 border-gray-200'
                          }`}
                        >
                          {config.enabled ? t('customer.mailConfig.status.enabled') : t('customer.mailConfig.status.disabled')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handlePickConfig(config)}
                            className="p-1.5 bg-white text-blue-600 border border-gray-200 rounded shadow-sm hover:bg-blue-50 hover:border-blue-200 transition-colors"
                            title="Edit"
                          >
                            <Edit2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog
        isOpen={showDeleteDialog}
        title={t('customer.mailConfig.confirm.deleteTitle')}
        message={t('customer.mailConfig.confirm.deleteMessage')}
        onConfirm={() => {
          void handleDelete();
        }}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </StandardDrawer>
  );
};

export default CustomerRegistrationMailConfigDrawer;
