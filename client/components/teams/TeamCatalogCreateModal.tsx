import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Team, SalesMember } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';

function teamDepth(teamId: string, teams: Team[], seen = new Set<string>()): number {
  if (seen.has(teamId)) return 0;
  seen.add(teamId);
  const row = teams.find((t) => String(t.id) === String(teamId));
  if (!row?.parentId) return 0;
  return 1 + teamDepth(String(row.parentId), teams, seen);
}

export interface TeamCatalogCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  teams: Team[];
  members: SalesMember[];
  /** Pre-selected parent when opening from catalog context (root = null). */
  defaultParentId: string | null;
  onSuccess: (created: Team) => void;
}

const TeamCatalogCreateModal: React.FC<TeamCatalogCreateModalProps> = ({
  isOpen,
  onClose,
  teams,
  members,
  defaultParentId,
  onSuccess,
}) => {
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const [managerId, setManagerId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setParentId(defaultParentId);
    setManagerId(null);
  }, [isOpen, defaultParentId]);

  const sortedTeamOptions = useMemo(() => {
    return [...teams].sort((a, b) => {
      const da = teamDepth(String(a.id), teams);
      const db = teamDepth(String(b.id), teams);
      if (da !== db) return da - db;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [teams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showNotification(t('member.teamCatalog.nameRequired'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createTeam({
        name: trimmed,
        parentId: parentId || undefined,
        managerId: managerId || undefined,
      });
      showNotification(t('member.teamCatalog.success'), 'success');
      onSuccess(created);
      onClose();
    } catch (err) {
      showApiError(err, t('member.teamCatalog.error'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden border border-gray-100">
        <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
          <h3 className="font-semibold text-gray-800">{t('member.teamCatalog.modalTitle')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1 rounded hover:bg-gray-200/80"
            aria-label={t('common.close')}
          >
            <X size={20} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="team-catalog-name" className="block text-sm font-medium text-gray-700 mb-1">
              {t('member.teamCatalog.nameLabel')}
            </label>
            <input
              id="team-catalog-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="team-catalog-parent" className="block text-sm font-medium text-gray-700 mb-1">
              {t('member.teamCatalog.parentLabel')}
            </label>
            <select
              id="team-catalog-parent"
              value={parentId ?? ''}
              onChange={(e) => setParentId(e.target.value ? e.target.value : null)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
            >
              <option value="">{t('member.teamCatalog.parentRoot')}</option>
              {sortedTeamOptions.map((team) => {
                const depth = teamDepth(String(team.id), teams);
                const indent = `${'\u00A0'.repeat(depth * 2)}`;
                return (
                  <option key={team.id} value={team.id}>
                    {indent}
                    {team.name}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <MemberSingleSelect
              members={members}
              selectedId={managerId}
              onChange={(id) => setManagerId(id != null ? String(id) : null)}
              label={t('member.teamCatalog.managerLabel')}
              placeholder={t('member.manager.none')}
              className="w-full"
              allowClear
              portalDropdown
            />
            <p className="text-xs text-gray-500 mt-1.5">{t('member.teamCatalog.managerHint')}</p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-700 font-medium text-sm"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium text-sm disabled:opacity-50"
            >
              {submitting ? t('common.saving') : t('member.teamCatalog.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TeamCatalogCreateModal;
