/**
 * Technical Center → Knowledge Sources tab (dsphere V1 Step 4).
 *
 * Admin surface for the `ao_knowledge_sources` rows that the orchestrator
 * exposes to dsphere-cli. List view is visible to any signed-in user (server
 * already scopes by tenant + global). New / Edit / Delete are gated by
 * `PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE` and the legacy admin-role
 * signal on the server write routes.
 *
 * Credentials are intentionally NOT collected here — the V1 design defers
 * server-side credential injection (drawer carries an explanatory note).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Loader2, Pencil, Plus, Save, Trash2, Info, GitBranch, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import type {
  KnowledgeSource,
  KnowledgeSourceScope,
  KnowledgeSourceType,
} from '../../services/api/knowledgeSources';
import { canManageTechnicalKnowledgeSources } from '../../utils/accessControl';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ListHoverActionButton from '../uicontrols/ListHoverActionButton';
import PlainTextInput from '../uicontrols/PlainTextInput';
import StandardCardList from '../uicontrols/StandardCardList';
import StandardCombox from '../uicontrols/StandardCombox';
import StandardDrawer from '../uicontrols/StandardDrawer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

const NAME_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

type FormState = {
  name: string;
  source_type: KnowledgeSourceType;
  git_url: string;
  branch: string;
  scope: KnowledgeSourceScope;
  is_active: boolean;
};

const createEmptyForm = (): FormState => ({
  name: '',
  source_type: 'git',
  git_url: '',
  branch: 'main',
  scope: 'global',
  is_active: true,
});

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : '-';

const truncateGitUrl = (value: string, max = 56): string => {
  const v = String(value || '').trim();
  if (v.length <= max) return v;
  return `${v.slice(0, max - 1)}…`;
};

const TechnicalKnowledgeSourcesTab: React.FC = () => {
  const { t } = useLanguage();
  const tt = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [t]);
  const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
  const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const { user } = useAuth();
  const { showNotification } = useNotification();

  const [rows, setRows] = useState<KnowledgeSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<KnowledgeSource | null>(null);
  const [form, setForm] = useState<FormState>(createEmptyForm());
  const [confirmTarget, setConfirmTarget] = useState<KnowledgeSource | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = useMemo(() => canManageTechnicalKnowledgeSources(user), [user]);

  const sourceTypeOptions = useMemo(
    () => [
      { value: 'git', label: t('technical.knowledgeSources.sourceType.git') || 'Git Repo' },
      {
        value: 'internal_db',
        label: t('technical.knowledgeSources.sourceType.internalDb') || 'Internal DB (coming soon)',
        disabled: true,
      },
      {
        value: 'lark',
        label: t('technical.knowledgeSources.sourceType.lark') || 'Lark Wiki (coming soon)',
        disabled: true,
      },
      {
        value: 'mcp',
        label: t('technical.knowledgeSources.sourceType.mcp') || 'MCP Server (coming soon)',
        disabled: true,
      },
    ],
    [t],
  );

  const scopeOptions = useMemo(
    () => [
      { value: 'global', label: t('technical.knowledgeSources.scope.global') || 'Global' },
      { value: 'workspace', label: t('technical.knowledgeSources.scope.workspace') || 'Workspace' },
      { value: 'user', label: t('technical.knowledgeSources.scope.user') || 'User' },
    ],
    [t],
  );

  const loadRows = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.dsphereKnowledgeSources.list();
      const list = Array.isArray(result?.data) ? result.data : [];
      setRows(list);
    } catch (error) {
      showNotification(
        (error as Error)?.message
          || t('technical.knowledgeSources.loadFailed')
          || 'Failed to load knowledge sources.',
        'error',
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [showNotification, t]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const closeDrawer = useCallback(() => {
    if (saving) return;
    setDrawerOpen(false);
    setEditingRow(null);
    setForm(createEmptyForm());
  }, [saving]);

  const openCreateDrawer = useCallback(() => {
    setEditingRow(null);
    setForm(createEmptyForm());
    setDrawerOpen(true);
  }, []);

  const openEditDrawer = useCallback((row: KnowledgeSource) => {
    if (!canManage) return;
    const cfg = (row.config_json && typeof row.config_json === 'object')
      ? row.config_json
      : {};
    setEditingRow(row);
    setForm({
      name: String(row.name || ''),
      source_type: (row.source_type || 'git') as KnowledgeSourceType,
      git_url: String((cfg as { git_url?: string }).git_url || ''),
      branch: String((cfg as { branch?: string }).branch || 'main'),
      scope: (row.scope || 'global') as KnowledgeSourceScope,
      is_active: Number(row.is_active) === 1,
    });
    setDrawerOpen(true);
  }, [canManage]);

  const validateForm = useCallback((): string | null => {
    const name = String(form.name || '').trim();
    if (!name) return t('technical.knowledgeSources.error.nameRequired') || 'Name is required.';
    if (!NAME_PATTERN.test(name)) {
      return t('technical.knowledgeSources.error.namePattern')
        || 'Name must match [A-Za-z0-9._-] (1-64 characters).';
    }
    if (form.source_type === 'git') {
      const url = String(form.git_url || '').trim();
      if (!url) {
        return t('technical.knowledgeSources.error.gitUrlRequired')
          || 'Git URL is required for source_type=git.';
      }
    }
    return null;
  }, [form.git_url, form.name, form.source_type, t]);

  const handleSave = useCallback(async () => {
    const validationError = validateForm();
    if (validationError) {
      showNotification(validationError, 'error');
      return;
    }
    const name = String(form.name || '').trim();
    const branch = String(form.branch || '').trim() || 'main';
    const gitUrl = String(form.git_url || '').trim();
    try {
      setSaving(true);
      if (editingRow) {
        await api.dsphereKnowledgeSources.update(editingRow.id, {
          name,
          // source_type is immutable in the V1 service (it determines config
          // shape); only patch fields the server accepts.
          git_url: form.source_type === 'git' ? gitUrl : undefined,
          branch: form.source_type === 'git' ? branch : undefined,
          scope: form.scope,
          is_active: form.is_active,
        });
        showNotification(
          t('technical.knowledgeSources.saveUpdated') || 'Knowledge source updated.',
          'success',
        );
      } else {
        await api.dsphereKnowledgeSources.create({
          name,
          source_type: form.source_type,
          git_url: form.source_type === 'git' ? gitUrl : null,
          branch: form.source_type === 'git' ? branch : null,
          scope: form.scope,
          is_active: form.is_active,
        });
        showNotification(
          t('technical.knowledgeSources.saveCreated') || 'Knowledge source created.',
          'success',
        );
      }
      setDrawerOpen(false);
      setEditingRow(null);
      setForm(createEmptyForm());
      await loadRows();
    } catch (error) {
      showNotification(
        (error as Error)?.message
          || t('technical.knowledgeSources.saveFailed')
          || 'Failed to save knowledge source.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }, [editingRow, form, loadRows, showNotification, t, validateForm]);

  const handleDelete = useCallback(async () => {
    if (!confirmTarget) return;
    const shouldCloseDrawer = Boolean(editingRow && editingRow.id === confirmTarget.id);
    try {
      setDeleting(true);
      await api.dsphereKnowledgeSources.remove(confirmTarget.id);
      showNotification(
        t('technical.knowledgeSources.deleteSuccess') || 'Knowledge source deleted.',
        'success',
      );
      setConfirmTarget(null);
      if (shouldCloseDrawer) {
        setDrawerOpen(false);
        setEditingRow(null);
        setForm(createEmptyForm());
      }
      await loadRows();
    } catch (error) {
      showNotification(
        (error as Error)?.message
          || t('technical.knowledgeSources.deleteFailed')
          || 'Failed to delete knowledge source.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  }, [confirmTarget, editingRow, loadRows, showNotification, t]);

  const sourceTypePill = (value: KnowledgeSourceType) => {
    const styles: Record<KnowledgeSourceType, string> = {
      git: 'bg-indigo-50 text-indigo-700 border-indigo-100',
      internal_db: 'bg-emerald-50 text-emerald-700 border-emerald-100',
      lark: 'bg-blue-50 text-blue-700 border-blue-100',
      mcp: 'bg-purple-50 text-purple-700 border-purple-100',
    };
    return (
      <span
        className={`inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-full border ${styles[value] || 'bg-gray-50 text-gray-700 border-gray-100'}`}
      >
        {value}
      </span>
    );
  };

  const scopePill = (value: KnowledgeSourceScope) => {
    const styles: Record<KnowledgeSourceScope, string> = {
      global: 'bg-amber-50 text-amber-700 border-amber-100',
      workspace: 'bg-sky-50 text-sky-700 border-sky-100',
      user: 'bg-gray-50 text-gray-700 border-gray-100',
    };
    return (
      <span
        className={`inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-full border ${styles[value] || 'bg-gray-50 text-gray-700 border-gray-100'}`}
      >
        {value}
      </span>
    );
  };

  const activeBadge = (active: number) => {
    const isOn = Number(active) === 1;
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${
        isOn ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
      }`}>
        <span className={`w-1.5 h-1.5 rounded-full ${isOn ? 'bg-green-500' : 'bg-gray-400'}`} />
        {isOn
          ? (t('technical.knowledgeSources.active.on') || 'Active')
          : (t('technical.knowledgeSources.active.off') || 'Inactive')}
      </span>
    );
  };

  return (
    <>
      <StandardCardList
        title={t('technical.knowledgeSources.title') || 'Knowledge Sources'}
        subtitle={
          t('technical.knowledgeSources.subtitle')
          || 'Configure git-backed knowledge sources used by dsphere-cli runners. Global rows are shared across tenants; tenant-scoped rows are visible only within their tenant.'
        }
        titleIcon={<BookOpen className="text-indigo-600" size={20} />}
        headerActions={
          canManage ? (
            <CardListActionButton
              label={t('common.add') || 'New'}
              icon={<Plus size={16} />}
              onClick={openCreateDrawer}
            />
          ) : undefined
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.name') || 'Name'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.sourceType') || 'Type'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.scope') || 'Scope'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.gitUrl') || 'Git URL'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.active') || 'Active'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.createdBy') || 'Created By'}</th>
                <th className="px-6 py-4 font-medium">{t('technical.knowledgeSources.table.updatedAt') || 'Updated'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin" />
                      {t('common.loading') || 'Loading...'}
                    </span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                    {t('technical.knowledgeSources.empty') || 'No knowledge sources yet.'}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const cfg = (row.config_json && typeof row.config_json === 'object') ? row.config_json : {};
                  const gitUrl = String((cfg as { git_url?: string }).git_url || '');
                  const branch = String((cfg as { branch?: string }).branch || '');
                  return (
                    <tr
                      key={row.id}
                      className={`group hover:bg-indigo-50/30 transition-colors ${canManage ? 'cursor-pointer' : ''}`}
                      onClick={canManage ? () => openEditDrawer(row) : undefined}
                    >
                      <td className="px-6 py-4 text-sm text-gray-900 font-medium">{row.name}</td>
                      <td className="px-6 py-4">{sourceTypePill(row.source_type)}</td>
                      <td className="px-6 py-4">{scopePill(row.scope)}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        {row.source_type === 'git' && gitUrl ? (
                          <span className="inline-flex flex-col gap-0.5">
                            <span title={gitUrl} className="font-mono text-xs">{truncateGitUrl(gitUrl)}</span>
                            {branch ? (
                              <span className="text-[10px] uppercase tracking-wider text-gray-400">
                                {t('technical.knowledgeSources.table.branchPrefix') || 'branch'}: {branch}
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4">{activeBadge(row.is_active)}</td>
                      <td className="px-6 py-4">
                        <UserNameAvatar
                          name={row.created_by_name || null}
                          avatarUrl={row.created_by_avatar_url || null}
                          textClassName="text-sm text-gray-700"
                          avatarSize={22}
                        />
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        <div className="relative min-h-7">
                          <span>{formatDateTime(row.updated_at || row.created_at)}</span>
                          {canManage ? (
                            <div className="absolute right-0 top-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <ListHoverActionButton
                                label={t('common.edit') || 'Edit'}
                                icon={<Pencil size={14} />}
                                onClick={() => openEditDrawer(row)}
                                variant="primary"
                              />
                            </div>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={closeDrawer}
        title={
          editingRow
            ? (t('technical.knowledgeSources.drawer.edit') || 'Edit Knowledge Source')
            : (t('technical.knowledgeSources.drawer.create') || 'New Knowledge Source')
        }
        widthClass="NormalDrawerWidth"
        headerIcon={<BookOpen size={18} />}
        footerDeleteAction={
          canManage && editingRow
            ? {
                id: 'knowledge-source-delete',
                label: deleting ? (t('common.deleting') || 'Deleting...') : (t('common.delete') || 'Delete'),
                onClick: () => setConfirmTarget(editingRow),
                icon: deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />,
                disabled: saving || deleting,
                variant: 'danger',
              }
            : undefined
        }
        footerRightActions={[
          {
            id: 'knowledge-source-cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: closeDrawer,
            variant: 'secondary',
          },
          {
            id: 'knowledge-source-save',
            label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
            onClick: () => void handleSave(),
            icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
            disabled: saving,
            variant: 'primary',
          },
        ]}
      >
        <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
          <h3 className={cardTitleClass}>
            <span className={cardTitleIconClass}>
              <Info size={14} />
            </span>
            <span>{tt('technical.knowledgeSources.drawer.section.basicInfo', 'Basic Info')}</span>
          </h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('technical.knowledgeSources.field.name') || 'Name'} *
            </label>
            <PlainTextInput
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              placeholder="llm-wiki"
            />
            <p className="mt-1 text-xs text-gray-500">
              {t('technical.knowledgeSources.field.nameHint') || 'Letters, digits, and . _ -  (1-64 chars). Must be unique within the tenant.'}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('technical.knowledgeSources.field.sourceType') || 'Source Type'} *
            </label>
            <StandardCombox
              value={form.source_type}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, source_type: (value || 'git') as KnowledgeSourceType }))
              }
              options={sourceTypeOptions}
              className="w-full"
              disabled={Boolean(editingRow)}
            />
            {editingRow ? (
              <p className="mt-1 text-xs text-gray-500">
                {t('technical.knowledgeSources.field.sourceTypeImmutable')
                  || 'Source type is immutable after creation; create a new row to switch types.'}
              </p>
            ) : null}
          </div>

          {form.source_type === 'git' ? (
            <>
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <GitBranch size={14} />
                </span>
                <span>{tt('technical.knowledgeSources.drawer.section.gitSettings', 'Git Settings')}</span>
              </h3>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('technical.knowledgeSources.field.gitUrl') || 'Git URL'} *
                </label>
                <PlainTextInput
                  value={form.git_url}
                  onChange={(event) => setForm((prev) => ({ ...prev, git_url: event.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                  placeholder="git@github.com:org/llm-wiki.git"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('technical.knowledgeSources.field.branch') || 'Branch'}
                </label>
                <PlainTextInput
                  value={form.branch}
                  onChange={(event) => setForm((prev) => ({ ...prev, branch: event.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  placeholder="main"
                />
              </div>
            </>
          ) : null}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('technical.knowledgeSources.field.scope') || 'Scope'} *
            </label>
            <StandardCombox
              value={form.scope}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, scope: (value || 'global') as KnowledgeSourceScope }))
              }
              options={scopeOptions}
              className="w-full"
            />
          </div>

          <h3 className={cardTitleClass}>
            <span className={cardTitleIconClass}>
              <ShieldCheck size={14} />
            </span>
            <span>{tt('technical.knowledgeSources.drawer.section.activation', 'Activation')}</span>
          </h3>
          <div className="flex items-center justify-between gap-3 border border-gray-200 rounded-lg px-3 py-2">
            <div>
              <div className="text-sm font-medium text-gray-700">
                {t('technical.knowledgeSources.field.isActive') || 'Active'}
              </div>
              <div className="text-xs text-gray-500">
                {t('technical.knowledgeSources.field.isActiveHint')
                  || 'Inactive rows are hidden from dsphere-cli sync but kept in the database.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.is_active}
              onClick={() => setForm((prev) => ({ ...prev, is_active: !prev.is_active }))}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                form.is_active ? 'bg-blue-600' : 'bg-gray-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-md ring-0 transition-transform ${
                  form.is_active ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {t('technical.knowledgeSources.credentialsNote')
              || 'Git credentials use the CLI machine\'s SSH agent / credential helper. Server-side credential injection will be added in a later release.'}
          </div>
        </div>
      </StandardDrawer>

      <ConfirmDialog
        isOpen={Boolean(confirmTarget)}
        title={t('technical.knowledgeSources.delete.title') || 'Delete knowledge source?'}
        message={
          confirmTarget
            ? (
                t('technical.knowledgeSources.delete.message')
                || `This soft-deletes "${confirmTarget.name}" — dsphere-cli runners will stop syncing it on the next pass.`
              )
            : ''
        }
        variant="danger"
        confirmText={t('common.delete') || 'Delete'}
        cancelText={t('common.cancel') || 'Cancel'}
        isLoading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmTarget(null)}
      />
    </>
  );
};

export default TechnicalKnowledgeSourcesTab;
