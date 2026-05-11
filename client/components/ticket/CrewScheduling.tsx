import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { Calendar, ChevronLeft, ChevronRight, X, Plus, Trash2, Sun, Moon, Zap } from 'lucide-react';
import { SalesMember } from '../../types';
import { api, CrewDutyItem } from '../../services/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

interface CrewSchedulingProps {
    members: SalesMember[];
}

const formatDate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const CrewScheduling: React.FC<CrewSchedulingProps> = ({ members = [] }) => {
    const { t } = useLanguage();
    const queryClient = useQueryClient();

    const [viewMonth, setViewMonth] = useState(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const [drawerDate, setDrawerDate] = useState<string | null>(null);
    const [showAutoSchedule, setShowAutoSchedule] = useState(false);

    const startDate = formatDate(viewMonth);
    const endDate = formatDate(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0));

    const { data: rosterData, isLoading } = useQuery({
        queryKey: ['crew-duty', startDate, endDate],
        queryFn: () => api.getCrewDuty(startDate, endDate),
        staleTime: 30_000,
    });

    const rosterItems = rosterData?.items ?? [];

    const rosterByDate = useMemo(() => {
        const map: Record<string, { duty: CrewDutyItem[]; dayOff: CrewDutyItem[] }> = {};
        for (const item of rosterItems) {
            if (!map[item.date]) map[item.date] = { duty: [], dayOff: [] };
            if (item.type === 'duty') map[item.date].duty.push(item);
            else map[item.date].dayOff.push(item);
        }
        return map;
    }, [rosterItems]);

    const prevMonth = () => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1));
    const nextMonth = () => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1));

    const calendarDays = useMemo(() => {
        const year = viewMonth.getFullYear();
        const month = viewMonth.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const daysInPrevMonth = new Date(year, month, 0).getDate();

        const days: { date: Date; dateStr: string; isCurrentMonth: boolean }[] = [];

        for (let i = firstDay - 1; i >= 0; i--) {
            const d = new Date(year, month - 1, daysInPrevMonth - i);
            days.push({ date: d, dateStr: formatDate(d), isCurrentMonth: false });
        }
        for (let i = 1; i <= daysInMonth; i++) {
            const d = new Date(year, month, i);
            days.push({ date: d, dateStr: formatDate(d), isCurrentMonth: true });
        }
        const remaining = 7 - (days.length % 7);
        if (remaining < 7) {
            for (let i = 1; i <= remaining; i++) {
                const d = new Date(year, month + 1, i);
                days.push({ date: d, dateStr: formatDate(d), isCurrentMonth: false });
            }
        }
        return days;
    }, [viewMonth]);

    const todayStr = formatDate(new Date());

    const monthLabel = useMemo(() => {
        return viewMonth.toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
    }, [viewMonth]);

    const openDrawer = (dateStr: string) => {
        setDrawerDate(dateStr);
    };

    const handleAdd = async (memberId: number, type: 'duty' | 'day_off') => {
        if (!drawerDate) return;
        try {
            await api.createCrewDuty({ date: drawerDate, memberId, type });
            queryClient.invalidateQueries({ queryKey: ['crew-duty', startDate, endDate] });
        } catch (err: any) {
            if (err?.status === 409 || err?.message?.includes('409')) {
                alert(t('ticket.scheduling.error.conflict'));
            }
        }
    };

    const handleDelete = async (id: number) => {
        try {
            await api.deleteCrewDuty(id);
            queryClient.invalidateQueries({ queryKey: ['crew-duty', startDate, endDate] });
        } catch {
            // ignore
        }
    };

    const memberMap = useMemo(() => {
        const m: Record<string, SalesMember> = {};
        for (const member of members) m[String(member.id)] = member;
        return m;
    }, [members]);

    const membersForSelect = useMemo(() =>
        members.map(m => ({ id: Number(m.id), name: m.name || '-', avatarUrl: m.avatarUrl })),
        [members]
    );

    return (
        <div className="relative">
            {/* Calendar */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden h-[calc(100vh-200px)] flex flex-col">
                <div className="p-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <Calendar size={20} className="text-blue-600" />
                        {t('ticket.scheduling.calendar')}
                    </h3>
                    <div className="flex items-center gap-3">
                        <button onClick={prevMonth} className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors">
                            <ChevronLeft size={18} className="text-gray-600" />
                        </button>
                        <span className="text-base font-bold text-gray-900 min-w-[140px] text-center">{monthLabel}</span>
                        <button onClick={nextMonth} className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors">
                            <ChevronRight size={18} className="text-gray-600" />
                        </button>
                        <button
                            onClick={() => setShowAutoSchedule(true)}
                            className="ml-2 flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                        >
                            <Zap size={14} />
                            {t('ticket.scheduling.autoSchedule')}
                        </button>
                    </div>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                    <div className="grid grid-cols-7 gap-1">
                        {[t('calendar.weekday.sun'), t('calendar.weekday.mon'), t('calendar.weekday.tue'), t('calendar.weekday.wed'), t('calendar.weekday.thu'), t('calendar.weekday.fri'), t('calendar.weekday.sat')].map((day) => (
                            <div key={day} className="text-center text-xs font-semibold text-gray-500 py-2">
                                {day}
                            </div>
                        ))}

                        {calendarDays.map(({ dateStr, date, isCurrentMonth }) => {
                            const dayRoster = rosterByDate[dateStr];
                            const dutyCount = dayRoster?.duty.length ?? 0;
                            const dayOffCount = dayRoster?.dayOff.length ?? 0;
                            const isToday = dateStr === todayStr;

                            const MAX_DUTY_SHOW = 3;
                            const MAX_OFF_SHOW = 2;
                            const dutyVisible = dayRoster?.duty.slice(0, MAX_DUTY_SHOW) ?? [];
                            const dutyOverflow = dutyCount - MAX_DUTY_SHOW;
                            const offVisible = dayRoster?.dayOff.slice(0, MAX_OFF_SHOW) ?? [];
                            const offOverflow = dayOffCount - MAX_OFF_SHOW;

                            return (
                                <div
                                    key={dateStr}
                                    onClick={() => { if (isCurrentMonth) openDrawer(dateStr); }}
                                    className={`min-h-[100px] p-1.5 border rounded-lg transition-all flex flex-col ${
                                        isCurrentMonth
                                            ? 'cursor-pointer hover:border-blue-300 hover:bg-blue-50/50'
                                            : 'bg-gray-50/50 text-gray-300 pointer-events-none'
                                    } ${isToday ? 'border-blue-300 bg-blue-50/30' : 'border-gray-100'}`}
                                >
                                    <div className={`text-xs font-medium w-5 h-5 flex items-center justify-center rounded-full mb-1 ${
                                        isToday ? 'bg-blue-600 text-white' : ''
                                    }`}>
                                        {date.getDate()}
                                    </div>
                                    {isCurrentMonth && (dutyCount > 0 || dayOffCount > 0) && (
                                        <div className="flex flex-col gap-0.5 mt-auto overflow-hidden">
                                            {dutyVisible.map((item) => (
                                                <div key={item.id} className="flex items-center gap-0.5 text-[11px] leading-tight text-green-800 bg-green-100 rounded px-1 py-0.5 truncate">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                                                    <span className="truncate">{item.memberName || '—'}</span>
                                                </div>
                                            ))}
                                            {dutyOverflow > 0 && (
                                                <div className="text-[10px] leading-tight text-green-600 px-1 font-medium">+{dutyOverflow}</div>
                                            )}
                                            {offVisible.map((item) => (
                                                <div key={item.id} className="flex items-center gap-0.5 text-[11px] leading-tight text-orange-800 bg-orange-100 rounded px-1 py-0.5 truncate">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-orange-400 shrink-0" />
                                                    <span className="truncate">{item.memberName || '—'}</span>
                                                </div>
                                            ))}
                                            {offOverflow > 0 && (
                                                <div className="text-[10px] leading-tight text-orange-500 px-1 font-medium">+{offOverflow}</div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Legend */}
                    <div className="mt-4 flex items-center gap-5 text-xs text-gray-500">
                        <div className="flex items-center gap-1.5">
                            <div className="w-2.5 h-2.5 bg-blue-600 rounded-full" />
                            <span>{t('ticket.scheduling.today')}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Sun size={12} className="text-green-600" />
                            <span>{t('ticket.scheduling.onDuty')}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Moon size={12} className="text-orange-400" />
                            <span>{t('ticket.scheduling.dayOff')}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Drawer */}
            {drawerDate && (
                <DayRosterDrawer
                    date={drawerDate}
                    roster={rosterByDate[drawerDate]}
                    members={membersForSelect}
                    memberMap={memberMap}
                    onAdd={handleAdd}
                    onDelete={handleDelete}
                    onClose={() => setDrawerDate(null)}
                    t={t}
                />
            )}

            {/* Auto Schedule Modal */}
            {showAutoSchedule && (
                <AutoScheduleModal
                    members={membersForSelect}
                    onClose={() => setShowAutoSchedule(false)}
                    onSuccess={() => {
                        queryClient.invalidateQueries({ queryKey: ['crew-duty'] });
                        setShowAutoSchedule(false);
                    }}
                    t={t}
                />
            )}
        </div>
    );
};

interface DayRosterDrawerProps {
    date: string;
    roster: { duty: CrewDutyItem[]; dayOff: CrewDutyItem[] } | undefined;
    members: { id: number; name: string; avatarUrl?: string }[];
    memberMap: Record<string, SalesMember>;
    onAdd: (memberId: number, type: 'duty' | 'day_off') => Promise<void>;
    onDelete: (id: number) => Promise<void>;
    onClose: () => void;
    t: (key: string) => string;
}

const DayRosterDrawer: React.FC<DayRosterDrawerProps> = ({
    date, roster, members, memberMap, onAdd, onDelete, onClose, t
}) => {
    const [addingType, setAddingType] = useState<'duty' | 'day_off' | null>(null);
    const [selectedMemberIds, setSelectedMemberIds] = useState<(number | string)[]>([]);
    const [submitting, setSubmitting] = useState(false);

    const existingMemberIds = new Set([
        ...(roster?.duty.map(d => d.memberId) ?? []),
        ...(roster?.dayOff.map(d => d.memberId) ?? []),
    ]);

    const availableMembers = members.filter(m => !existingMemberIds.has(m.id));

    const handleSubmit = async () => {
        if (selectedMemberIds.length === 0 || !addingType) return;
        setSubmitting(true);
        await Promise.allSettled(
            selectedMemberIds.map(id => onAdd(Number(id), addingType))
        );
        setSelectedMemberIds([]);
        setAddingType(null);
        setSubmitting(false);
    };

    return (
        <div className="fixed inset-0 z-50 flex justify-end isolate">
            <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
            <div className="relative MiddleDrawerWidth bg-white shadow-2xl h-full flex flex-col animate-slide-in-right">
                <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
                    <h3 className="text-lg font-bold text-gray-900">
                        {date} — {t('ticket.scheduling.drawerTitle')}
                    </h3>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700 p-2 hover:bg-gray-100 rounded-full">
                        <X size={20} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* On Duty Section */}
                    <section>
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 bg-green-500 rounded-full" />
                                <span className="font-semibold text-gray-700">{t('ticket.scheduling.onDuty')}</span>
                            </div>
                            <button
                                onClick={() => { setAddingType('duty'); setSelectedMemberIds([]); }}
                                className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1"
                            >
                                <Plus size={14} /> {t('ticket.scheduling.addDuty')}
                            </button>
                        </div>
                        {(roster?.duty.length ?? 0) === 0 ? (
                            <p className="text-xs text-gray-400 pl-5">—</p>
                        ) : (
                            <div className="space-y-2">
                                {roster!.duty.map((item) => (
                                    <RosterRow key={item.id} item={item} memberMap={memberMap} onDelete={onDelete} />
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Day Off Section */}
                    <section>
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 bg-gray-400 rounded-full" />
                                <span className="font-semibold text-gray-700">{t('ticket.scheduling.dayOff')}</span>
                            </div>
                            <button
                                onClick={() => { setAddingType('day_off'); setSelectedMemberIds([]); }}
                                className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1"
                            >
                                <Plus size={14} /> {t('ticket.scheduling.addDayOff')}
                            </button>
                        </div>
                        {(roster?.dayOff.length ?? 0) === 0 ? (
                            <p className="text-xs text-gray-400 pl-5">—</p>
                        ) : (
                            <div className="space-y-2">
                                {roster!.dayOff.map((item) => (
                                    <RosterRow key={item.id} item={item} memberMap={memberMap} onDelete={onDelete} />
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Add Form */}
                    {addingType && (
                        <section className="bg-blue-50 rounded-lg p-4 space-y-3 border border-blue-200">
                            <p className="text-sm font-medium text-blue-800">
                                {addingType === 'duty' ? t('ticket.scheduling.addDuty') : t('ticket.scheduling.addDayOff')}
                            </p>
                            <MemberMultiSelect
                                members={availableMembers}
                                selectedIds={selectedMemberIds}
                                onChange={(ids) => setSelectedMemberIds(ids)}
                                placeholder={t('ticket.scheduling.selectMember')}
                            />
                            <div className="flex gap-2">
                                <button
                                    onClick={handleSubmit}
                                    disabled={selectedMemberIds.length === 0 || submitting}
                                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                                        selectedMemberIds.length === 0 || submitting
                                            ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                            : 'bg-blue-600 text-white hover:bg-blue-700'
                                    }`}
                                >
                                    {submitting ? '...' : t('common.save') || 'Save'}
                                </button>
                                <button
                                    onClick={() => setAddingType(null)}
                                    className="px-4 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100"
                                >
                                    {t('common.cancel') || 'Cancel'}
                                </button>
                            </div>
                        </section>
                    )}
                </div>
            </div>
        </div>
    );
};

const RosterRow: React.FC<{
    item: CrewDutyItem;
    memberMap: Record<string, SalesMember>;
    onDelete: (id: number) => Promise<void>;
}> = ({ item, memberMap, onDelete }) => {
    const member = memberMap[String(item.memberId)];
    const name = item.memberName || member?.name || '—';
    const avatarRaw = item.memberAvatar || member?.avatarUrl;
    const avatarUrl = getPrivateAvatarProxyUrl(avatarRaw);
    const avatarInitial = name.slice(0, 2).toUpperCase();
    const [deleting, setDeleting] = useState(false);

    const handleDel = async () => {
        setDeleting(true);
        await onDelete(item.id);
        setDeleting(false);
    };

    return (
        <div className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-gray-100 group hover:border-gray-200">
            <div className="flex items-center gap-2">
                {avatarUrl && avatarUrl.length > 10 ? (
                    <img src={avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                    <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold text-[10px]">
                        {avatarInitial}
                    </div>
                )}
                <span className="text-sm text-gray-800">{name}</span>
            </div>
            <button
                onClick={handleDel}
                disabled={deleting}
                className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 p-1 rounded transition-all"
            >
                <Trash2 size={14} />
            </button>
        </div>
    );
};

interface AutoScheduleModalProps {
    members: { id: number; name: string; avatarUrl?: string }[];
    onClose: () => void;
    onSuccess: () => void;
    t: (key: string) => string;
}

const AutoScheduleModal: React.FC<AutoScheduleModalProps> = ({ members, onClose, onSuccess, t }) => {
    const [selectedMemberIds, setSelectedMemberIds] = useState<(number | string)[]>([]);
    const [scheduleStartDate, setScheduleStartDate] = useState('');
    const [scheduleEndDate, setScheduleEndDate] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState<{ count: number; skipped: number } | null>(null);

    const canSubmit = selectedMemberIds.length > 0 && scheduleStartDate && scheduleEndDate && scheduleStartDate <= scheduleEndDate;

    const handleGenerate = async () => {
        if (!canSubmit) return;
        setSubmitting(true);
        try {
            const res = await api.batchCreateCrewDuty({
                memberIds: selectedMemberIds.map(Number),
                startDate: scheduleStartDate,
                endDate: scheduleEndDate,
                type: 'duty',
            });
            if (res.created.length === 0 && res.skippedDates.length === 0) {
                alert(t('ticket.scheduling.autoSchedule.noWeekends'));
                setSubmitting(false);
                return;
            }
            setResult({ count: res.created.length, skipped: res.skippedDates.length });
            setTimeout(() => onSuccess(), 1500);
        } catch {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center isolate">
            <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4">
                <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                    <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                        <Zap size={18} className="text-blue-600" />
                        {t('ticket.scheduling.autoSchedule.title')}
                    </h3>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700 p-2 hover:bg-gray-100 rounded-full">
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 space-y-5">
                    {result ? (
                        <div className="text-center py-6">
                            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                                <Sun size={24} className="text-green-600" />
                            </div>
                            <p className="text-sm text-gray-700">
                                {t('ticket.scheduling.autoSchedule.success')
                                    .replace('{count}', String(result.count))
                                    .replace('{skipped}', String(result.skipped))}
                            </p>
                        </div>
                    ) : (
                        <>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('ticket.scheduling.autoSchedule.members')}
                                </label>
                                <MemberMultiSelect
                                    members={members}
                                    selectedIds={selectedMemberIds}
                                    onChange={setSelectedMemberIds}
                                    placeholder={t('ticket.scheduling.selectMember')}
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('ticket.scheduling.autoSchedule.dateRange')}
                                </label>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs text-gray-500 mb-1">
                                            {t('ticket.scheduling.autoSchedule.startDate')}
                                        </label>
                                        <input
                                            type="date"
                                            value={scheduleStartDate}
                                            onChange={(e) => setScheduleStartDate(e.target.value)}
                                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs text-gray-500 mb-1">
                                            {t('ticket.scheduling.autoSchedule.endDate')}
                                        </label>
                                        <input
                                            type="date"
                                            value={scheduleEndDate}
                                            onChange={(e) => setScheduleEndDate(e.target.value)}
                                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    onClick={handleGenerate}
                                    disabled={!canSubmit || submitting}
                                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                                        !canSubmit || submitting
                                            ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                            : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                                    }`}
                                >
                                    <Zap size={14} />
                                    {submitting ? '...' : t('ticket.scheduling.autoSchedule.confirm')}
                                </button>
                                <button
                                    onClick={onClose}
                                    className="px-4 py-2.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                                >
                                    {t('common.cancel') || 'Cancel'}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CrewScheduling;
