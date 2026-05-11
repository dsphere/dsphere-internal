import React from 'react';
import { FolderOpen, Loader2, Save, Trash2, FileText, AlignLeft } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import PlainTextInput from '../../uicontrols/PlainTextInput';
import ConfirmDialog, { CONFIRM_DIALOG_OVERLAY_CLASSNAME } from '../../uicontrols/ConfirmDialog';

type Translator = (key: string) => string;

export type MenuNodeForm = {
  name: string;
  uid: string;
  description: string;
};

export type StrategyNodeForm = {
  name: string;
  code: string;
  description: string;
};

type DrawerMode = 'create' | 'edit';

const toIdentifierSlug = (value: string): string =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

interface MenuNodeDrawerProps {
  isOpen: boolean;
  mode: DrawerMode;
  form: MenuNodeForm;
  saving: boolean;
  deleting: boolean;
  isDeleteConfirmOpen: boolean;
  t: Translator;
  onClose: () => void;
  onSave: () => void;
  onDeleteRequest: () => void;
  onDeleteConfirm: () => void;
  onDeleteCancel: () => void;
  onFormChange: (next: MenuNodeForm) => void;
}

export function MenuNodeDrawer({
  isOpen,
  mode,
  form,
  saving,
  deleting,
  isDeleteConfirmOpen,
  t,
  onClose,
  onSave,
  onDeleteRequest,
  onDeleteConfirm,
  onDeleteCancel,
  onFormChange,
}: MenuNodeDrawerProps): React.ReactElement {
  const tt = (key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  };
  return (
    <>
      <StandardDrawer
        isOpen={isOpen}
        onClose={onClose}
        title={mode === 'create'
          ? (t('license.detail.menuNodeDrawer.createTitle') || 'Create Menu Node')
          : (t('license.detail.menuNodeDrawer.editTitle') || 'Edit Menu Node')}
        subtitle={mode === 'create'
          ? (t('license.detail.menuNodeDrawer.createSubtitle') || 'Create a child node under the selected catalog node.')
          : (t('license.detail.menuNodeDrawer.editSubtitle') || 'Update the selected menu node fields.')}
        headerIcon={<FolderOpen size={18} />}
        widthClass="md:w-[600px]"
        footerDeleteAction={mode === 'edit' ? {
          id: 'delete',
          label: deleting
            ? (t('common.deleting') || 'Deleting...')
            : (t('license.detail.menuNodeDrawer.delete') || 'Delete Node'),
          icon: deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />,
          onClick: onDeleteRequest,
          disabled: saving || deleting,
        } : undefined}
        footerRightActions={[
          {
            id: 'cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: onClose,
            variant: 'secondary',
            disabled: saving || deleting,
          },
          {
            id: 'save',
            label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
            icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
            onClick: onSave,
            disabled: saving || deleting,
            variant: 'primary',
          },
        ]}
      >
        <div className="space-y-4 p-1">
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
            {t('license.detail.menuNodeDrawer.annotation') || 'Use this drawer to create or edit a menu node in the product structure catalog.'}
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-4">
            <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                <FileText size={12} />
              </span>
              <span>{tt('license.detail.menuNodeDrawer.section.basic', 'Basic Info')}</span>
            </h4>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.menuName') || 'Name'}</label>
              <PlainTextInput
                value={form.name}
                onChange={(event) => {
                  const nextName = event.target.value;
                  const nextGeneratedUid = toIdentifierSlug(nextName);
                  const prevGeneratedUid = toIdentifierSlug(form.name);
                  const currentUid = String(form.uid || '').trim();
                  const shouldAutoFillUid = !currentUid || currentUid === prevGeneratedUid;
                  onFormChange({
                    ...form,
                    name: nextName,
                    uid: shouldAutoFillUid ? nextGeneratedUid : form.uid,
                  });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                placeholder={t('license.detail.menuName') || 'Name'}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.menuUid') || 'Identifier'}</label>
              <PlainTextInput
                value={form.uid}
                onChange={(event) => onFormChange({ ...form, uid: event.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                placeholder={t('license.detail.menuUid') || 'Identifier'}
              />
              <p className="mt-1 text-xs text-gray-500">
                {t('license.detail.menuUidHint') || 'Auto-generated from Name; you can edit it if needed.'}
              </p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
            <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                <AlignLeft size={12} />
              </span>
              <span>{tt('license.detail.menuNodeDrawer.section.description', 'Description')}</span>
            </h4>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.menuDescription') || 'Description'}</label>
              <textarea
                value={form.description}
                onChange={(event) => onFormChange({ ...form, description: event.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={t('license.detail.menuDescriptionDefault') || 'Please add menu description'}
              />
            </div>
          </div>
        </div>
      </StandardDrawer>

      <ConfirmDialog
        isOpen={isDeleteConfirmOpen}
        title={t('license.detail.menuNodeDrawer.deleteConfirmTitle') || 'Delete Menu Node'}
        message={t('license.detail.menuNodeDrawer.deleteConfirmMessage') || 'This will permanently delete the current menu node and all its child nodes. Continue?'}
        variant="danger"
        confirmText={deleting ? (t('common.deleting') || 'Deleting...') : (t('common.delete') || 'Delete')}
        cancelText={t('common.cancel') || 'Cancel'}
        onCancel={onDeleteCancel}
        onConfirm={onDeleteConfirm}
        isLoading={deleting}
        overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
      />
    </>
  );
}

interface StrategyNodeDrawerProps {
  isOpen: boolean;
  mode: DrawerMode;
  form: StrategyNodeForm;
  saving: boolean;
  deleting: boolean;
  isDeleteConfirmOpen: boolean;
  t: Translator;
  onClose: () => void;
  onSave: () => void;
  onDeleteRequest: () => void;
  onDeleteConfirm: () => void;
  onDeleteCancel: () => void;
  onFormChange: (next: StrategyNodeForm) => void;
}

export function StrategyNodeDrawer({
  isOpen,
  mode,
  form,
  saving,
  deleting,
  isDeleteConfirmOpen,
  t,
  onClose,
  onSave,
  onDeleteRequest,
  onDeleteConfirm,
  onDeleteCancel,
  onFormChange,
}: StrategyNodeDrawerProps): React.ReactElement {
  return (
    <>
      <StandardDrawer
        isOpen={isOpen}
        onClose={onClose}
        title={mode === 'create'
          ? (t('license.detail.strategyNodeDrawer.createTitle') || 'Create Strategy Node')
          : (t('license.detail.strategyNodeDrawer.editTitle') || 'Edit Strategy Node')}
        subtitle={mode === 'create'
          ? (t('license.detail.strategyNodeDrawer.createSubtitle') || 'Create a child strategy node under the selected catalog node.')
          : (t('license.detail.strategyNodeDrawer.editSubtitle') || 'Update the selected strategy node fields.')}
        headerIcon={<FolderOpen size={18} />}
        widthClass="md:w-[600px]"
        footerDeleteAction={mode === 'edit' ? {
          id: 'delete',
          label: deleting
            ? (t('common.deleting') || 'Deleting...')
            : (t('license.detail.strategyNodeDrawer.delete') || 'Delete Node'),
          icon: deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />,
          onClick: onDeleteRequest,
          disabled: saving || deleting,
        } : undefined}
        footerRightActions={[
          {
            id: 'cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: onClose,
            variant: 'secondary',
            disabled: saving || deleting,
          },
          {
            id: 'save',
            label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
            icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
            onClick: onSave,
            disabled: saving || deleting,
            variant: 'primary',
          },
        ]}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.menuName') || 'Name'}</label>
            <PlainTextInput
              value={form.name}
              onChange={(event) => onFormChange({ ...form, name: event.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              placeholder={t('license.detail.menuName') || 'Name'}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.strategyTable.column.code') || 'Code'}</label>
            <PlainTextInput
              value={form.code}
              onChange={(event) => onFormChange({ ...form, code: event.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
              placeholder={t('license.detail.strategyTable.column.code') || 'Code'}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('license.detail.strategyDescription') || 'Description'}</label>
            <textarea
              value={form.description}
              onChange={(event) => onFormChange({ ...form, description: event.target.value })}
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={t('license.detail.strategyDescriptionDefault') || 'Please add strategy description'}
            />
          </div>
        </div>
      </StandardDrawer>

      <ConfirmDialog
        isOpen={isDeleteConfirmOpen}
        title={t('license.detail.strategyNodeDrawer.deleteConfirmTitle') || 'Delete Strategy Node'}
        message={t('license.detail.strategyNodeDrawer.deleteConfirmMessage') || 'This will permanently delete the current strategy node and all its child nodes. Continue?'}
        variant="danger"
        confirmText={deleting ? (t('common.deleting') || 'Deleting...') : (t('common.delete') || 'Delete')}
        cancelText={t('common.cancel') || 'Cancel'}
        onCancel={onDeleteCancel}
        onConfirm={onDeleteConfirm}
        isLoading={deleting}
        overlayClassName={CONFIRM_DIALOG_OVERLAY_CLASSNAME}
      />
    </>
  );
}
