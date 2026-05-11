import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../../../services/api';
import { useLanguage } from '../../../../contexts/useLanguage';
import { useNotification } from '../../../../contexts/useNotification';
import PlainTextInput from '../../../uicontrols/PlainTextInput';
import StandardCombox from '../../../uicontrols/StandardCombox';
import UiButton from '../../../uicontrols/UiButton';
import type {
  SkillMarketplaceBinding,
  UpsertBindingRequest,
} from '../../../../services/api/skillMarketplaceExt';

/**
 * BindingsTabPanel — manage skill_task_bindings (Task 7).
 *
 * Three-state UX (loading / error / ready), react-query keyed off
 * ['skillMarketplace','bindings']. Inline "add binding" form lives at the
 * top; each row has a delete button.
 */

const INITIAL_FORM: UpsertBindingRequest = {
  task_type: '',
  skill_id: '',
  binding_kind: 'required',
  scope: 'skill',
  priority: 0,
};

const BindingsTabPanel: React.FC = () => {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();
  const [form, setForm] = useState<UpsertBindingRequest>(INITIAL_FORM);

  const bindingKindOptions = useMemo(() => [
    { value: 'required', label: t('skill.binding.kind.required') || 'Required' },
    { value: 'optional', label: t('skill.binding.kind.optional') || 'Optional' },
  ], [t]);

  const scopeOptions = useMemo(() => [
    { value: 'skill', label: t('skill.binding.scope.skill') || 'Skill' },
    { value: 'plugin', label: t('skill.binding.scope.plugin') || 'Plugin' },
  ], [t]);

  const { data, isLoading, error, refetch } = useQuery<{ data: SkillMarketplaceBinding[]; total: number }>({
    queryKey: ['skillMarketplace', 'bindings'],
    queryFn: () => api.skillMarketplaceExt.listBindings(),
    retry: false,
  });

  const upsertMutation = useMutation({
    mutationFn: (payload: UpsertBindingRequest) => api.skillMarketplaceExt.upsertBinding(payload),
    onSuccess: () => {
      showNotification('Binding saved', 'success');
      setForm(INITIAL_FORM);
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'bindings'] });
    },
    onError: (err: unknown) => {
      showNotification(`Failed to save binding: ${String((err as Error)?.message || err)}`, 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ taskType, skillId }: { taskType: string; skillId: string }) =>
      api.skillMarketplaceExt.deleteBinding(taskType, skillId),
    onSuccess: () => {
      showNotification('Binding removed', 'success');
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'bindings'] });
    },
    onError: (err: unknown) => {
      showNotification(`Failed to delete binding: ${String((err as Error)?.message || err)}`, 'error');
    },
  });

  const rows = data?.data ?? [];

  const canSubmit =
    form.task_type.trim().length > 0 &&
    form.skill_id.trim().length > 0 &&
    !upsertMutation.isPending;

  return (
    <div className="p-5 space-y-4">
      <div>
        <h3 className="mb-3 text-sm font-semibold text-gray-700">Add / update binding</h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
          <PlainTextInput
            className="rounded border border-gray-300 px-2 py-1 text-sm"
            placeholder="task_type (e.g. prd.refine)"
            value={form.task_type}
            onChange={(e) => setForm((prev) => ({ ...prev, task_type: e.target.value }))}
          />
          <PlainTextInput
            className="rounded border border-gray-300 px-2 py-1 text-sm"
            placeholder="skill_id"
            value={form.skill_id}
            onChange={(e) => setForm((prev) => ({ ...prev, skill_id: e.target.value }))}
          />
          <StandardCombox
            options={bindingKindOptions}
            value={form.binding_kind || 'required'}
            onChange={(v) => setForm((prev) => ({ ...prev, binding_kind: v as 'required' | 'optional' }))}
            placeholder={t('skill.binding.kindPlaceholder') || 'Binding Kind'}
          />
          <StandardCombox
            options={scopeOptions}
            value={form.scope || 'skill'}
            onChange={(v) => setForm((prev) => ({ ...prev, scope: v as 'skill' | 'plugin' }))}
            placeholder={t('skill.binding.scopePlaceholder') || 'Scope'}
          />
          <PlainTextInput
            className="rounded border border-gray-300 px-2 py-1 text-sm"
            type="text"
            placeholder="priority"
            value={String(form.priority ?? 0)}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, priority: Number(e.target.value) || 0 }))
            }
          />
        </div>
        <div className="mt-3 flex justify-end">
          <UiButton
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={!canSubmit}
            onClick={() => upsertMutation.mutate(form)}
          >
            <Plus size={14} />
            Save binding
          </UiButton>
        </div>
      </div>

      {isLoading ? (
        <div className="p-4 text-sm text-gray-500">Loading bindings...</div>
      ) : error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <div className="font-semibold">Failed to load bindings</div>
          <div className="mt-1 text-xs">{String((error as Error)?.message || error)}</div>
          <UiButton
            className="mt-2 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700"
            onClick={() => void refetch()}
          >
            Retry
          </UiButton>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 text-sm text-gray-500">No bindings yet.</div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="px-3 py-2 text-left">task_type</th>
                <th className="px-3 py-2 text-left">skill</th>
                <th className="px-3 py-2 text-left">kind</th>
                <th className="px-3 py-2 text-left">scope</th>
                <th className="px-3 py-2 text-right">priority</th>
                <th className="px-3 py-2 text-left">tenant</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2 font-mono text-xs">{row.task_type}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-gray-900">
                      {row.skill_name || row.skill_id}
                    </div>
                    <div className="font-mono text-[11px] text-gray-500">{row.skill_id}</div>
                  </td>
                  <td className="px-3 py-2">{row.binding_kind}</td>
                  <td className="px-3 py-2">{row.scope}</td>
                  <td className="px-3 py-2 text-right">{row.priority}</td>
                  <td className="px-3 py-2 text-xs text-gray-500">
                    {row.tenant_id || <span className="italic">global</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <UiButton
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60"
                      disabled={deleteMutation.isPending}
                      onClick={() =>
                        deleteMutation.mutate({ taskType: row.task_type, skillId: row.skill_id })
                      }
                    >
                      <Trash2 size={12} />
                      Delete
                    </UiButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default BindingsTabPanel;
