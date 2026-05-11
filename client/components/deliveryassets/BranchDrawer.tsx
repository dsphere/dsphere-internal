import React, { useEffect, useState } from 'react';
import { Save, GitBranch } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { CodeBranch } from './BranchList';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingItem: CodeBranch | null;
}

const EMPTY_FORM = {
  repo_type: 'Frontend' as 'Frontend' | 'Backend' | 'Extension',
  repo_name: '',
  branch_name: '',
  status: 'Active' as 'Active' | 'Merged' | 'Stale',
  gitlab_url: '',
  description: '',
};

const BranchDrawer: React.FC<Props> = ({ isOpen, onClose, onSaved, editingItem }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editingItem) {
        setForm({
          repo_type: editingItem.repo_type,
          repo_name: editingItem.repo_name || '',
          branch_name: editingItem.branch_name || '',
          status: editingItem.status || 'Active',
          gitlab_url: editingItem.gitlab_url || '',
          description: editingItem.description || '',
        });
      } else {
        setForm({ ...EMPTY_FORM });
      }
    }
  }, [isOpen, editingItem]);

  const handleSave = async () => {
    if (!form.repo_type || !form.repo_name || !form.branch_name) return;
    setSaving(true);
    try {
      const payload = {
        repo_type: form.repo_type,
        repo_name: form.repo_name,
        branch_name: form.branch_name,
        status: form.status,
        gitlab_url: form.gitlab_url || null,
        description: form.description || null,
      };

      if (editingItem) {
        await api.updateCodeBranch(editingItem.id, payload);
        reportUsage('DELIVERY_ASSETS', 'edit');
      } else {
        await api.createCodeBranch(payload);
        reportUsage('DELIVERY_ASSETS', 'create');
      }
      onSaved();
    } catch (err) {
      console.error('Failed to save code branch:', err);
    } finally {
      setSaving(false);
    }
  };

  const isEditing = !!editingItem;
  const labelClass = 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2';
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-sm';
  const canSave = form.repo_type && form.repo_name && form.branch_name;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('deliveryAssets.branches.editTitle') : t('deliveryAssets.branches.createTitle')}
      subtitle={t('deliveryAssets.branches.subtitle')}
      headerIcon={<GitBranch size={18} />}
      footerRightActions={[
        { id: 'cancel', label: t('common.cancel') || 'Cancel', onClick: onClose, variant: 'secondary' },
        {
          id: 'save',
          label: saving ? '...' : (t('common.save') || 'Save'),
          icon: <Save size={16} />,
          onClick: handleSave,
          disabled: saving || !canSave,
          variant: 'primary',
        },
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
        {/* Repo Type */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.branches.form.repoType')} <span className="text-red-500">*</span>
          </label>
          <select
            value={form.repo_type}
            onChange={e => setForm(prev => ({ ...prev, repo_type: e.target.value as 'Frontend' | 'Backend' | 'Extension' }))}
            className={inputClass}
          >
            <option value="Frontend">{t('deliveryAssets.branches.type.frontend')}</option>
            <option value="Backend">{t('deliveryAssets.branches.type.backend')}</option>
            <option value="Extension">{t('deliveryAssets.branches.type.extension')}</option>
          </select>
        </div>

        {/* Repo Name */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.branches.form.repoName')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.repo_name}
            onChange={e => setForm(prev => ({ ...prev, repo_name: e.target.value }))}
            placeholder={t('deliveryAssets.branches.form.repoNameHint')}
            className={inputClass}
          />
        </div>

        {/* Branch Name */}
        <div>
          <label className={labelClass}>
            {t('deliveryAssets.branches.form.branchName')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.branch_name}
            onChange={e => setForm(prev => ({ ...prev, branch_name: e.target.value }))}
            placeholder={t('deliveryAssets.branches.form.branchNameHint')}
            className={inputClass}
          />
        </div>

        {/* Status */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.branches.form.status')}</label>
          <select
            value={form.status}
            onChange={e => setForm(prev => ({ ...prev, status: e.target.value as 'Active' | 'Merged' | 'Stale' }))}
            className={inputClass}
          >
            <option value="Active">{t('deliveryAssets.branches.status.active')}</option>
            <option value="Merged">{t('deliveryAssets.branches.status.merged')}</option>
            <option value="Stale">{t('deliveryAssets.branches.status.stale')}</option>
          </select>
        </div>

        {/* Gitlab URL */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.branches.form.gitlabUrl')}</label>
          <input
            type="url"
            value={form.gitlab_url}
            onChange={e => setForm(prev => ({ ...prev, gitlab_url: e.target.value }))}
            placeholder="https://gitlab.example.com/group/repo/-/tree/branch"
            className={inputClass}
          />
        </div>

        {/* Description */}
        <div>
          <label className={labelClass}>{t('deliveryAssets.branches.form.description')}</label>
          <textarea
            value={form.description}
            onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
            rows={4}
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default BranchDrawer;
