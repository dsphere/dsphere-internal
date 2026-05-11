import React from 'react';
import type { OkrDirectoryMember, OkrKeyResult, OkrObjective, OkrLevel, Team } from '../../../types';
import OkrListSection from '../okr/OkrListSection';

interface OkrListTabContentProps {
  tt: (key: string, fallback: string) => string;
  /** List tab mode: cross-level “my objectives” vs a single OKR level. */
  listScope: 'BY_LEVEL' | 'MY_OKR';
  level: OkrLevel;
  teamCatalogSelectedId: string;
  setTeamCatalogSelectedId: (id: string) => void;
  objectives: OkrObjective[];
  teams: Team[];
  teamObjectiveCountById: Record<string, number>;
  loading: boolean;
  listObjectives: OkrObjective[];
  keyResultsByObjective: Record<string, OkrKeyResult[]>;
  selectedObjectiveForList: OkrObjective | null;
  ownerById: Map<string, OkrDirectoryMember>;
  staleThresholdDays: number;
  filterKeyword: string;
  setFilterKeyword: (v: string) => void;
  filterOwnerId: string;
  setFilterOwnerId: (v: string) => void;
  filterStatus: string[];
  setFilterStatus: (v: string[]) => void;
  filterKrStatus: string[];
  setFilterKrStatus: (v: string[]) => void;
  filterProgressRange: 'all' | 'not_started' | 'in_progress' | 'completed';
  setFilterProgressRange: (v: 'all' | 'not_started' | 'in_progress' | 'completed') => void;
  members: { id: number | string; name: string }[];
  canEditObjective: (objective: OkrObjective) => boolean;
  canEditKeyResult: (kr: OkrKeyResult) => boolean;
  onOpenCreateObjective: () => void;
  onOpenCreateKr: () => void;
  onOpenCreateKrForObjective: (objective: OkrObjective) => void;
  shouldDisableCreateButtonsForLevel: boolean;
  onObjectiveRowClick: (objective: OkrObjective) => void;
  onSelectObjectiveOnly: (objective: OkrObjective) => void;
  onOpenEditObjective: (objective: OkrObjective) => void;
  onOpenEditKr: (kr: OkrKeyResult) => void;
  onOpenKrFollowUp: (kr: OkrKeyResult) => void;
  onReorderObjectives: (reorderLevel: string, objectiveIds: string[]) => void;
  onReorderKeyResults: (objectiveId: string, keyResultIds: string[]) => void;
}

const listSectionPropsSubset = (
  p: Pick<
    OkrListTabContentProps,
    | 'listScope'
    | 'level'
    | 'loading'
    | 'listObjectives'
    | 'keyResultsByObjective'
    | 'selectedObjectiveForList'
    | 'ownerById'
    | 'staleThresholdDays'
    | 'canEditObjective'
    | 'canEditKeyResult'
    | 'onOpenCreateObjective'
    | 'onOpenCreateKr'
    | 'onOpenCreateKrForObjective'
    | 'shouldDisableCreateButtonsForLevel'
    | 'onObjectiveRowClick'
    | 'onSelectObjectiveOnly'
    | 'onOpenEditObjective'
    | 'onOpenEditKr'
    | 'onOpenKrFollowUp'
    | 'onReorderObjectives'
    | 'onReorderKeyResults'
  >
) => ({
  level: p.listScope === 'MY_OKR' ? 'MY_OKR' : p.level,
  loading: p.loading,
  objectives: p.listObjectives,
  keyResultsByObjective: p.keyResultsByObjective,
  selectedObjective: p.selectedObjectiveForList,
  ownerById: p.ownerById,
  staleThresholdDays: p.staleThresholdDays,
  canEditObjective: p.canEditObjective,
  canEditKeyResult: p.canEditKeyResult,
  onOpenCreateObjective: p.onOpenCreateObjective,
  onOpenCreateKr: p.onOpenCreateKr,
  onOpenCreateKrForObjective: p.onOpenCreateKrForObjective,
  disableCreateObjective: p.shouldDisableCreateButtonsForLevel,
  disableCreateKr: p.shouldDisableCreateButtonsForLevel,
  onObjectiveRowClick: p.onObjectiveRowClick,
  onSelectObjectiveOnly: p.onSelectObjectiveOnly,
  onOpenEditObjective: p.onOpenEditObjective,
  onOpenEditKr: p.onOpenEditKr,
  onOpenKrFollowUp: p.onOpenKrFollowUp,
  onReorderObjectives: p.listScope === 'MY_OKR' ? undefined : p.onReorderObjectives,
  onReorderKeyResults: p.onReorderKeyResults
});

const OkrListTabContent: React.FC<OkrListTabContentProps> = (props) => {
  const {
    tt,
    listScope,
    level,
    teamCatalogSelectedId,
    setTeamCatalogSelectedId,
    objectives,
    teams,
    teamObjectiveCountById,
    filterKeyword,
    setFilterKeyword,
    filterOwnerId,
    setFilterOwnerId,
    filterStatus,
    setFilterStatus,
    filterKrStatus,
    setFilterKrStatus,
    filterProgressRange,
    setFilterProgressRange,
    members
  } = props;

  const listProps = listSectionPropsSubset(props);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 p-3 bg-white border border-gray-100 rounded-xl shadow-sm">
        <input
          type="text"
          placeholder={tt('okr.filter.keyword', 'Keyword search')}
          className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg w-44 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          value={filterKeyword}
          onChange={(e) => setFilterKeyword(e.target.value)}
        />
        {listScope !== 'MY_OKR' ? (
          <select
            className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
            value={filterOwnerId}
            onChange={(e) => setFilterOwnerId(e.target.value)}
          >
            <option value="">{tt('okr.filter.ownerAll', 'All owners')}</option>
            {members.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>
        ) : null}
        <select
          className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
          value={filterStatus[0] ?? ''}
          onChange={(e) => setFilterStatus(e.target.value ? [e.target.value] : [])}
        >
          <option value="">{tt('okr.filter.statusAll', 'All statuses')}</option>
          {['Draft', 'Active', 'At Risk', 'Completed', 'Archived'].map((s) => (
            <option key={s} value={s}>
              {tt(`okr.status.${s}`, s)}
            </option>
          ))}
        </select>
        <select
          className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
          value={filterKrStatus[0] ?? ''}
          onChange={(e) => setFilterKrStatus(e.target.value ? [e.target.value] : [])}
        >
          <option value="">{tt('okr.filter.krStatusAll', 'All KR statuses')}</option>
          {['Not Started', 'On Track', 'At Risk', 'Completed'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
          value={filterProgressRange}
          onChange={(e) => setFilterProgressRange(e.target.value as typeof filterProgressRange)}
        >
          <option value="all">{tt('okr.filter.progressAll', 'All progress')}</option>
          <option value="not_started">{tt('okr.filter.progressNotStarted', 'Not started (0%)')}</option>
          <option value="in_progress">{tt('okr.filter.progressInProgress', 'In progress (1-99%)')}</option>
          <option value="completed">{tt('okr.filter.progressCompleted', 'Completed (100%)')}</option>
        </select>
        <button
          type="button"
          className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
          onClick={() => {
            setFilterKeyword('');
            setFilterOwnerId('');
            setFilterStatus([]);
            setFilterKrStatus([]);
            setFilterProgressRange('all');
          }}
        >
          {tt('common.reset', 'Reset')}
        </button>
      </div>
      {listScope === 'BY_LEVEL' && level === 'TEAM' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
          <aside className="bg-white border border-gray-100 rounded-xl p-3 shadow-sm">
            <div className="text-sm font-semibold text-gray-800 px-2 py-1">{tt('team.tab', 'Teams')}</div>
            <div className="mt-2 space-y-1">
              <button
                type="button"
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                  teamCatalogSelectedId === 'ALL'
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                    : 'text-gray-700 hover:bg-gray-50 border border-transparent'
                }`}
                onClick={() => setTeamCatalogSelectedId('ALL')}
              >
                <span>{tt('common.all', 'All')}</span>
                <span className="text-xs">{objectives.length}</span>
              </button>
              {teams.map((team) => {
                const teamId = String(team.id);
                const isActive = teamCatalogSelectedId === teamId;
                return (
                  <button
                    key={teamId}
                    type="button"
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                        : 'text-gray-700 hover:bg-gray-50 border border-transparent'
                    }`}
                    onClick={() => setTeamCatalogSelectedId(teamId)}
                    title={team.name}
                  >
                    <span className="truncate text-left">{team.name}</span>
                    <span className="text-xs shrink-0">{teamObjectiveCountById[teamId] || 0}</span>
                  </button>
                );
              })}
            </div>
          </aside>
          <OkrListSection {...listProps} />
        </div>
      ) : (
        <OkrListSection {...listProps} />
      )}
    </div>
  );
};

export default OkrListTabContent;
