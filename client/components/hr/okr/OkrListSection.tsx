import React from 'react';
import { Plus, Target, Pencil, Lock, FileText, ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { OkrDirectoryMember, OkrKeyResult, OkrObjective } from '../../../types';
import { useLanguage } from '../../../contexts/useLanguage';
import { statusBadgeStyle, toDescriptionPreview, resolveLocaleText, getDaysSince } from './okrUtils';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div className="p-8 text-sm text-gray-500 text-center">{text}</div>
);

const OwnerAvatar: React.FC<{ name: string; avatarUrl?: string; size?: 'sm' | 'md' }> = ({ name, avatarUrl, size = 'sm' }) => {
  const avatarSizeClass = size === 'md' ? 'w-7 h-7 text-xs' : 'w-5 h-5 text-[10px]';
  const resolved = getPrivateAvatarProxyUrl(avatarUrl);
  const initials = name.slice(0, 2).toUpperCase();
  return resolved && resolved.length > 10 ? (
    <img
      src={resolved}
      alt={name}
      className={`${avatarSizeClass} rounded-full object-cover border border-gray-200`}
    />
  ) : (
    <div className={`${avatarSizeClass} rounded-full bg-gray-200 text-gray-600 border border-gray-300 flex items-center justify-center font-semibold`}>
      {initials}
    </div>
  );
};

const InlineOwner: React.FC<{ name: string; avatarUrl?: string; size?: 'sm' | 'md' }> = ({ name, avatarUrl, size = 'sm' }) => (
  <span className={`inline-flex items-center shrink-0 max-w-[220px] ${size === 'md' ? 'gap-2 text-sm text-gray-700' : 'gap-1.5 text-xs text-gray-600'}`}>
    <OwnerAvatar name={name} avatarUrl={avatarUrl} size={size} />
    <span className="truncate" title={name}>{name}</span>
  </span>
);

interface OkrListSectionProps {
  level: string;
  loading: boolean;
  objectives: OkrObjective[];
  keyResultsByObjective: Record<string, OkrKeyResult[]>;
  selectedObjective: OkrObjective | null;
  ownerById: Map<string, OkrDirectoryMember>;
  staleThresholdDays: number;
  canEditObjective: (objective: OkrObjective) => boolean;
  canEditKeyResult: (kr: OkrKeyResult) => boolean;
  onOpenCreateObjective: () => void;
  onOpenCreateKr: () => void;
  onOpenCreateKrForObjective: (objective: OkrObjective) => void;
  disableCreateObjective?: boolean;
  disableCreateKr?: boolean;
  onObjectiveRowClick: (objective: OkrObjective) => void;
  onSelectObjectiveOnly: (objective: OkrObjective) => void;
  onOpenEditObjective: (objective: OkrObjective) => void;
  onOpenEditKr: (kr: OkrKeyResult) => void;
  onOpenKrFollowUp: (kr: OkrKeyResult) => void;
  onReorderObjectives?: (level: string, objectiveIds: string[]) => void;
  onReorderKeyResults?: (objectiveId: string, keyResultIds: string[]) => void;
}

const OkrListSection: React.FC<OkrListSectionProps> = ({
  level,
  loading,
  objectives,
  keyResultsByObjective,
  selectedObjective,
  ownerById,
  staleThresholdDays,
  canEditObjective,
  canEditKeyResult,
  onOpenCreateObjective,
  onOpenCreateKr,
  onOpenCreateKrForObjective,
  disableCreateObjective = false,
  disableCreateKr = false,
  onObjectiveRowClick,
  onSelectObjectiveOnly,
  onOpenEditObjective,
  onOpenEditKr,
  onOpenKrFollowUp,
  onReorderObjectives,
  onReorderKeyResults
}) => {
  const { t } = useLanguage();
  const [collapsedObjectiveIds, setCollapsedObjectiveIds] = React.useState<Record<string, boolean>>({});
  const tt = (key: string, fallback: string) => resolveLocaleText(t, key, fallback);
  const levelTextMap: Record<string, string> = {
    COMPANY: tt('okr.level.company', 'Company'),
    TEAM: tt('okr.level.team', 'Team'),
    MEMBER: tt('okr.level.member', 'Member'),
    MY_OKR: tt('okr.tab.myOkr', 'My OKR')
  };

  const totalKeyResults = objectives.reduce((sum, objective) => {
    return sum + (keyResultsByObjective[String(objective.id)]?.length || 0);
  }, 0);
  const resolveOwnerMeta = (id: string | number | undefined | null, fallbackName?: string) => {
    const resolvedId = String(id || '').trim();
    const owner = resolvedId ? ownerById.get(resolvedId) : undefined;
    const name = String(fallbackName || owner?.name || tt('common.unknown', 'Unknown')).trim();
    return {
      name: name || tt('common.unknown', 'Unknown'),
      avatarUrl: owner?.avatarUrl
    };
  };

  return (
    <div className="bg-white border border-gray-100 overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <Target size={18} className="text-indigo-600" />
          {tt('okr.list.title', 'OKR Lists')} ({levelTextMap[level] || level})
        </h2>
        <div className="flex items-center gap-2">
          <button
            disabled={disableCreateObjective}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={onOpenCreateObjective}
          >
            <Plus size={14} />
            {tt('okr.list.newObjective', 'New Objective')}
          </button>
          <button
            disabled={!selectedObjective || disableCreateKr}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={onOpenCreateKr}
          >
            <Plus size={14} />
            {tt('okr.list.addKeyResult', 'Add KR')}
          </button>
        </div>
      </div>

      <div className="px-5 py-3 border-b border-gray-100 bg-gray-50 text-xs text-gray-600">
        {tt('okr.list.objectivesTab', 'Objectives')}: {objectives.length} · {tt('okr.list.keyResultsTab', 'Key Results')}: {totalKeyResults}
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-gray-500">{tt('okr.list.loadingObjectives', 'Loading objectives...')}</div>
      ) : objectives.length === 0 ? (
        <EmptyState text={tt('okr.list.noObjectivesForLevel', 'No objectives found for current level.')} />
      ) : (
        <div className="bg-slate-50 p-4 space-y-4">
          {objectives.map((objective, objectiveIndex) => {
            const objectiveId = String(objective.id);
            const isCollapsed = Boolean(collapsedObjectiveIds[objectiveId]);
            const objectiveKeyResults = keyResultsByObjective[String(objective.id)] || [];
            const canEditThisObjective = canEditObjective(objective);
            const objectiveRemark = toDescriptionPreview(objective.description);
            const objectiveCreatorId = objective.createdBy ?? objective.ownerUserId;
            const objectiveCreatorName = objective.createdByName || objective.ownerName;
            const objectiveOwnerMeta = resolveOwnerMeta(objectiveCreatorId, objectiveCreatorName);
            const linkedKrTitles = Array.isArray(objective.linkedKeyResultTitles)
              ? objective.linkedKeyResultTitles.map((item) => String(item || '').trim()).filter(Boolean)
              : [];
            const linkedKrIds = Array.isArray(objective.linkedKeyResultIds)
              ? objective.linkedKeyResultIds.map((item) => String(item || '').trim()).filter(Boolean)
              : (objective.linkedKeyResultId ? [String(objective.linkedKeyResultId)] : []);
            const linkedKrOwnerIds = Array.isArray(objective.linkedKeyResultOwnerIds)
              ? objective.linkedKeyResultOwnerIds.map((item) => String(item || '').trim()).filter(Boolean)
              : [];
            const linkedKrOwnerNames = Array.isArray(objective.linkedKeyResultOwnerNames)
              ? objective.linkedKeyResultOwnerNames.map((item) => String(item || '').trim()).filter(Boolean)
              : [];
            const linkedKrSummary = linkedKrTitles.length > 0
              ? linkedKrTitles.join(', ')
              : linkedKrIds.join(', ');
            const firstLinkedOwnerMeta = linkedKrSummary
              ? resolveOwnerMeta(linkedKrOwnerIds[0], linkedKrOwnerNames[0])
              : null;
            return (
              <div key={objective.id} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                <div
                  className={`group px-5 py-3 cursor-pointer ${selectedObjective?.id === objective.id ? 'bg-blue-50/40' : 'hover:bg-blue-50/20'}`}
                  onClick={() => onObjectiveRowClick(objective)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="space-y-1 min-w-0">
                        <InlineOwner name={objectiveOwnerMeta.name} avatarUrl={objectiveOwnerMeta.avatarUrl} size="md" />
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center rounded-md bg-blue-100 text-blue-700 px-1.5 py-0.5 text-xs font-semibold">
                            O{objectiveIndex + 1}
                          </span>
                          <div className="font-medium text-gray-900 truncate" title={objective.title}>{objective.title}</div>
                          {linkedKrSummary && (
                            <span className="inline-flex items-center gap-1.5 min-w-0 max-w-[420px]">
                              <span className="text-xs text-indigo-500 shrink-0">·</span>
                              {firstLinkedOwnerMeta && (
                                <InlineOwner name={firstLinkedOwnerMeta.name} avatarUrl={firstLinkedOwnerMeta.avatarUrl} />
                              )}
                              <span
                                className="text-xs text-indigo-600 truncate"
                                title={`${tt('okr.field.linkedKeyResultRequired', 'Linked Key Result')}: ${linkedKrSummary}`}
                              >
                                {`${tt('okr.field.linkedKeyResultRequired', 'Linked Key Result')}: ${linkedKrSummary}`}
                              </span>
                            </span>
                          )}
                          {!canEditThisObjective && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                              <Lock size={10} />
                              {tt('okr.readOnly', 'Read-only')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-gray-200 text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors"
                        title={isCollapsed ? tt('common.expand', 'Expand') : tt('common.collapse', 'Collapse')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollapsedObjectiveIds((prev) => ({ ...prev, [objectiveId]: !isCollapsed }));
                        }}
                      >
                        <ChevronsUpDown
                          size={16}
                          className={`transition-transform ${isCollapsed ? '-rotate-90' : 'rotate-0'}`}
                        />
                      </button>
                      <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${statusBadgeStyle(objective.status)}`}>
                        {tt(`okr.status.${objective.status}`, objective.status || '-')}
                      </span>
                      {canEditThisObjective && (
                        <div className="flex items-center gap-2">
                          {onReorderObjectives && (
                            <span className="flex items-center gap-0.5 shrink-0" title={tt('okr.list.reorderObjective', 'Adjust OBJ order')}>
                              <button
                                type="button"
                                title={tt('okr.list.moveUp', 'Move up')}
                                disabled={objectiveIndex === 0}
                                className="p-1 rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (objectiveIndex <= 0) return;
                                  const next = [...objectives];
                                  [next[objectiveIndex - 1], next[objectiveIndex]] = [next[objectiveIndex], next[objectiveIndex - 1]];
                                  onReorderObjectives(level, next.map((o) => String(o.id)));
                                }}
                              >
                                <ChevronUp size={14} />
                              </button>
                              <button
                                type="button"
                                title={tt('okr.list.moveDown', 'Move down')}
                                disabled={objectiveIndex === objectives.length - 1}
                                className="p-1 rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (objectiveIndex >= objectives.length - 1) return;
                                  const next = [...objectives];
                                  [next[objectiveIndex], next[objectiveIndex + 1]] = [next[objectiveIndex + 1], next[objectiveIndex]];
                                  onReorderObjectives(level, next.map((o) => String(o.id)));
                                }}
                              >
                                <ChevronDown size={14} />
                              </button>
                            </span>
                          )}
                          <button
                            className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-100 rounded hover:bg-indigo-100 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCreateKrForObjective(objective);
                            }}
                          >
                            <Plus size={12} />
                            {tt('okr.list.addKeyResult', 'Add KR')}
                          </button>
                          <button
                            className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenEditObjective(objective);
                            }}
                          >
                            <Pencil size={12} />
                            {tt('common.edit', 'Edit')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {!isCollapsed && (
                  <div className="px-5 pb-4">
                  {objectiveKeyResults.length === 0 ? (
                    <div className="py-2 text-xs text-gray-400">{tt('okr.list.noKrsUnderObjective', 'No key results under this objective.')}</div>
                  ) : (
                    <>
                      <div className="hidden md:grid md:grid-cols-[minmax(0,2.6fr)_minmax(140px,1.2fr)_120px_120px] gap-3 md:items-center px-2 pt-2 pb-1 text-[11px] uppercase tracking-wide text-gray-400 border-t border-gray-100">
                        <span>{tt('okr.field.title', 'Title')}</span>
                        <span className="block text-center">{tt('okr.field.metric', 'Metric')}</span>
                        <span className="block text-center">{tt('okr.field.status', 'Status')}</span>
                        <span className="block text-center">{tt('okr.field.confidence', 'Confidence (0-100)')}</span>
                      </div>
                      {objectiveKeyResults.map((kr, krIndex) => {
                        const days = getDaysSince(kr.updatedAt || kr.createdAt);
                        const isStale = typeof days === 'number' && days >= staleThresholdDays;
                        const canEditThisKr = canEditKeyResult(kr);
                        const confidenceValue = kr.confidence == null ? '-' : `${kr.confidence}%`;
                        const metricValue = `${kr.currentValue}/${kr.targetValue}${kr.unit ? ` ${kr.unit}` : ''}`;
                        const krCreatorId = kr.createdBy ?? objectiveCreatorId;
                        return (
                          <div
                            key={kr.id}
                            className={`group md:grid md:grid-cols-[minmax(0,2.6fr)_minmax(140px,1.2fr)_120px_120px] md:items-center gap-3 py-3 px-2 rounded-md cursor-pointer border-t border-gray-100 ${isStale ? 'bg-amber-50/25' : 'hover:bg-gray-50'}`}
                            onClick={() => {
                              onSelectObjectiveOnly(objective);
                              onOpenEditKr(kr);
                            }}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                {onReorderKeyResults && canEditThisKr && (
                                  <span className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      title={tt('okr.list.moveUp', 'Move up')}
                                      disabled={krIndex === 0}
                                      className="p-0.5 rounded text-gray-500 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (krIndex <= 0) return;
                                        const next = [...objectiveKeyResults];
                                        [next[krIndex - 1], next[krIndex]] = [next[krIndex], next[krIndex - 1]];
                                        onReorderKeyResults(objectiveId, next.map((k) => String(k.id)));
                                      }}
                                    >
                                      <ChevronUp size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      title={tt('okr.list.moveDown', 'Move down')}
                                      disabled={krIndex === objectiveKeyResults.length - 1}
                                      className="p-0.5 rounded text-gray-500 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (krIndex >= objectiveKeyResults.length - 1) return;
                                        const next = [...objectiveKeyResults];
                                        [next[krIndex], next[krIndex + 1]] = [next[krIndex + 1], next[krIndex]];
                                        onReorderKeyResults(objectiveId, next.map((k) => String(k.id)));
                                      }}
                                    >
                                      <ChevronDown size={12} />
                                    </button>
                                  </span>
                                )}
                                <span className="inline-flex items-center rounded-md bg-indigo-100 text-indigo-700 px-1.5 py-0.5 text-xs font-semibold">
                                  KR{krIndex + 1}
                                </span>
                                <div className="text-sm text-gray-800 truncate" title={kr.title}>{kr.title}</div>
                                {canEditThisKr && (
                                  <button
                                    className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-100 rounded hover:bg-indigo-100"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenKrFollowUp(kr);
                                    }}
                                  >
                                    <Plus size={12} />
                                    {tt('okr.list.followUp', 'Follow-up')}
                                  </button>
                                )}
                                {!canEditThisKr && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                    <Lock size={10} />
                                    {tt('okr.readOnly', 'Read-only')}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5 md:hidden">
                                {kr.currentValue}/{kr.targetValue} {kr.unit}
                              </div>
                            </div>
                            <div className="hidden md:flex md:justify-center">
                              <span className="inline-flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 min-w-[110px]">
                                {metricValue}
                              </span>
                            </div>
                            <div className="mt-2 md:mt-0 flex md:justify-center">
                              <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${statusBadgeStyle(kr.status)}`}>
                                {tt(`okr.status.${kr.status}`, kr.status || '-')}
                              </span>
                            </div>
                            <div className="mt-2 md:mt-0 text-sm text-gray-600 md:text-center">
                              {confidenceValue}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                  <div className="mt-2 pt-3 border-t border-gray-100 text-sm text-gray-400 flex items-center gap-2">
                    <span className="inline-flex w-6 h-6 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                      <FileText size={12} />
                    </span>
                    <span>
                      {objectiveRemark || tt('okr.card.remarkEmpty', 'No remark')}
                    </span>
                  </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OkrListSection;
