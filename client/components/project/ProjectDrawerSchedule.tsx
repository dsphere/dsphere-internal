import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Edit2, Trash2, Clock, User, Tag } from 'lucide-react';
import { api } from '../../services/api';
import ScheduleEventDrawer from './ScheduleEventDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { DeploymentHistory, RDTask, Todo } from '../../types';

interface ScheduleEvent {
    id: string;
    projectId: string;
    title: string;
    start_date: string;
    end_date: string | null;
    type: string;
    description: string;
}

interface CalendarDisplayEvent {
    id: string;
    title: string;
    start_date: string;
    end_date: string | null;
    type: string;
    description: string;
    source: 'SCHEDULE' | 'HISTORY' | 'TASK' | 'REQUIREMENT' | 'RDTASK' | 'MEETING' | 'DEPLOYMENT';
    editable: boolean;
    sourceEventId?: string;
    payload?: any;
}

interface ProjectDrawerScheduleProps {
    projectId: string;
    customerId?: string;
}

const formatLocalDate = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const parseScheduleDate = (value: string | null) => {
    if (!value) return new Date();
    const raw = String(value).trim();
    const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
        const year = Number(dateOnlyMatch[1]);
        const month = Number(dateOnlyMatch[2]) - 1;
        const day = Number(dateOnlyMatch[3]);
        return new Date(year, month, day);
    }
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

const EVENT_TYPES = ['Meeting', 'Milestone', 'Deadline', 'Deployment', 'Other'];

const EVENT_COLORS: Record<string, string> = {
    'Meeting': 'bg-blue-100 text-blue-700 border-blue-200',
    'Milestone': 'bg-green-100 text-green-700 border-green-200',
    'Deadline': 'bg-red-100 text-red-700 border-red-200',
    'Deployment': 'bg-purple-100 text-purple-700 border-purple-200',
    'History': 'bg-amber-100 text-amber-700 border-amber-200',
    'Task': 'bg-cyan-100 text-cyan-700 border-cyan-200',
    'Requirement': 'bg-orange-100 text-orange-700 border-orange-200',
    'RDTask': 'bg-indigo-100 text-indigo-700 border-indigo-200',
    'Meeting Minutes': 'bg-sky-100 text-sky-700 border-sky-200',
    'Deployment Record': 'bg-violet-100 text-violet-700 border-violet-200',
    'Other': 'bg-gray-100 text-gray-700 border-gray-200'
};

const toDateOnly = (value?: string | null) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const dateMatch = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
    if (dateMatch) return `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return '';
    return formatLocalDate(parsed);
};

const normalizeDateRange = (startRaw?: string | null, endRaw?: string | null) => {
    const start = toDateOnly(startRaw);
    const endCandidate = toDateOnly(endRaw);
    if (!start) return null;
    if (!endCandidate) return { start, end: start };
    if (endCandidate < start) return { start: endCandidate, end: start };
    return { start, end: endCandidate };
};

const toPlainText = (value?: string | null) =>
    String(value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

const ProjectDrawerSchedule: React.FC<ProjectDrawerScheduleProps> = ({ projectId, customerId }) => {
    const { t } = useLanguage();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();

    const dateParam = searchParams.get('scheduleDate');
    const currentDate = parseScheduleDate(dateParam);

    const viewMode = (searchParams.get('scheduleView') as 'month' | 'year') || 'month';

    const [events, setEvents] = useState<CalendarDisplayEvent[]>([]);
    const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [shouldJumpToToday, setShouldJumpToToday] = useState(false);
    const [readonlyEvent, setReadonlyEvent] = useState<CalendarDisplayEvent | null>(null);

    // URL State
    const scheduleEventId = searchParams.get('scheduleEventId');
    const newEventDateStr = searchParams.get('newEventDate');
    const isDrawerOpen = scheduleEventId !== null;

    const editingEvent = useMemo(() =>
        scheduleEventId && scheduleEventId !== 'new'
            ? scheduleEvents.find(e => e.id === scheduleEventId) || null
            : null
        , [scheduleEvents, scheduleEventId]);

    const selectedDate = useMemo(() =>
        newEventDateStr ? parseScheduleDate(newEventDateStr) : null
        , [newEventDateStr]);

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, value);
                }
            });
            return next;
        }, { replace: true });
    };

    const setViewMode = (mode: 'month' | 'year') => {
        updateParams({ scheduleView: mode });
    };

    const setCurrentDate = (date: Date) => {
        updateParams({ scheduleDate: formatLocalDate(date) });
    };

    useEffect(() => {
        void loadCalendarEvents();
    }, [projectId, customerId]);

    const loadCalendarEvents = async () => {
        try {
            setLoading(true);
            const schedulePromise = api.getScheduleEvents(projectId);
            const historyPromise = api.getProjectEvents(projectId);
            const todoPromise = api.getTodos({ projectId });
            const requirementsPromise = api.getProjectRequirements(projectId);
            const meetingPromise = api.getMeetingMinutes(projectId);
            const deploymentPromise = api.getDeploymentHistories();
            const rdTaskPromise = customerId
                ? api.getRDTasks({ view: 'sales_project_detail', customerId: String(customerId) })
                : Promise.resolve([]);

            const [
                scheduleData,
                historyData,
                todoData,
                requirementData,
                meetingData,
                deploymentData,
                rdTaskData
            ] = await Promise.all([
                schedulePromise,
                historyPromise,
                todoPromise,
                requirementsPromise,
                meetingPromise,
                deploymentPromise,
                rdTaskPromise
            ]);

            const scheduleList = Array.isArray(scheduleData) ? scheduleData : [];
            const historyList = Array.isArray(historyData) ? historyData : [];
            const todoList: Todo[] = Array.isArray(todoData) ? todoData : [];
            const requirementList = Array.isArray(requirementData) ? requirementData : [];
            const meetingList = Array.isArray(meetingData) ? meetingData : [];
            const deploymentList: DeploymentHistory[] = Array.isArray(deploymentData)
                ? deploymentData.filter((item) => String(item.salesProjectId || '') === String(projectId))
                : [];

            const rdTaskMap = new Map<string, RDTask>();
            (Array.isArray(rdTaskData) ? rdTaskData : []).forEach((task) => {
                if (task?.id) rdTaskMap.set(String(task.id), task);
            });
            const linkedRDTaskIds = Array.from(
                new Set(
                    todoList
                        .map((task) => String(task.linkedRDTaskId || '').trim())
                        .filter(Boolean)
                )
            );
            if (linkedRDTaskIds.length > 0) {
                const missingIds = linkedRDTaskIds.filter((id) => !rdTaskMap.has(id));
                if (missingIds.length > 0) {
                    const linkedTasks = await Promise.all(
                        missingIds.map(async (id) => {
                            try {
                                return await api.getRDTaskById(id);
                            } catch {
                                return null;
                            }
                        })
                    );
                    linkedTasks.forEach((task) => {
                        if (task?.id) rdTaskMap.set(String(task.id), task);
                    });
                }
            }

            const normalizedEvents: CalendarDisplayEvent[] = [];

            scheduleList.forEach((event) => {
                const range = normalizeDateRange(event.start_date, event.end_date || event.start_date);
                if (!range) return;
                normalizedEvents.push({
                    id: `schedule:${event.id}`,
                    title: event.title || 'Schedule Event',
                    start_date: range.start,
                    end_date: range.end,
                    type: event.type || 'Other',
                    description: event.description || '',
                    source: 'SCHEDULE',
                    editable: true,
                    sourceEventId: String(event.id),
                    payload: event
                });
            });

            historyList.forEach((event: any) => {
                const date = toDateOnly(event?.createdAt);
                if (!date) return;
                const description = toPlainText(event?.description);
                normalizedEvents.push({
                    id: `history:${event.id}`,
                    title: `History: ${description || event?.type || 'Event'}`,
                    start_date: date,
                    end_date: date,
                    type: 'History',
                    description: description || '',
                    source: 'HISTORY',
                    editable: false,
                    sourceEventId: String(event.id),
                    payload: event
                });
            });

            todoList.forEach((task) => {
                const date = toDateOnly(task.dueDate || task.createdAt);
                if (!date) return;
                normalizedEvents.push({
                    id: `task:${task.id}`,
                    title: `Task: ${task.title || 'Untitled'}`,
                    start_date: date,
                    end_date: date,
                    type: 'Task',
                    description: toPlainText(task.description || ''),
                    source: 'TASK',
                    editable: false,
                    sourceEventId: String(task.id),
                    payload: task
                });
            });

            requirementList.forEach((item: any) => {
                const date = toDateOnly(item?.expectedDeliveryDate || item?.createdAt);
                if (!date) return;
                normalizedEvents.push({
                    id: `requirement:${item.id}`,
                    title: `Requirement: ${String(item?.title || 'Untitled')}`,
                    start_date: date,
                    end_date: date,
                    type: 'Requirement',
                    description: toPlainText(item?.description || ''),
                    source: 'REQUIREMENT',
                    editable: false,
                    sourceEventId: String(item.id),
                    payload: item
                });
            });

            rdTaskMap.forEach((task) => {
                const date = toDateOnly(task.dueDate || task.createdAt);
                if (!date) return;
                normalizedEvents.push({
                    id: `rdtask:${task.id}`,
                    title: `RDTask: ${task.title || 'Untitled'}`,
                    start_date: date,
                    end_date: date,
                    type: 'RDTask',
                    description: toPlainText(task.description || ''),
                    source: 'RDTASK',
                    editable: false,
                    sourceEventId: String(task.id),
                    payload: task
                });
            });

            meetingList.forEach((meeting: any) => {
                const date = toDateOnly(meeting?.meetingDate);
                if (!date) return;
                normalizedEvents.push({
                    id: `meeting:${meeting.id}`,
                    title: `Meeting: ${String(meeting?.subject || 'Meeting Minutes')}`,
                    start_date: date,
                    end_date: date,
                    type: 'Meeting Minutes',
                    description: toPlainText(meeting?.summary || ''),
                    source: 'MEETING',
                    editable: false,
                    sourceEventId: String(meeting.id),
                    payload: meeting
                });
            });

            deploymentList.forEach((record) => {
                const date = toDateOnly(record.date);
                if (!date) return;
                normalizedEvents.push({
                    id: `deployment:${record.id}`,
                    title: `Deployment: ${record.productLineName || record.productLineId || 'Record'}`,
                    start_date: date,
                    end_date: date,
                    type: 'Deployment Record',
                    description: toPlainText(record.description || ''),
                    source: 'DEPLOYMENT',
                    editable: false,
                    sourceEventId: String(record.id),
                    payload: record
                });
            });

            setScheduleEvents(scheduleList);
            setEvents(normalizedEvents);
        } catch (error) {
            console.error('Failed to load schedule events:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (formData: any) => {
        if (editingEvent?.id) {
            // Update existing
            await api.updateScheduleEvent(editingEvent.id, formData);
        } else {
            // Create new
            await api.createScheduleEvent(projectId, formData);
        }
        updateParams({ scheduleEventId: null, newEventDate: null, calendarReadonly: null });
        await loadCalendarEvents();
    };

    const handleEdit = (event: ScheduleEvent) => {
        updateParams({ scheduleEventId: event.id, calendarReadonly: null });
    };

    const openCalendarReadonlyDrawer = (event: CalendarDisplayEvent) => {
        setReadonlyEvent(event);
    };

    const handleDelete = async (id: string) => {
        showDialog(
            t('dialog.confirmDelete.title'),
            t('project.schedule.confirmDelete'),
            'danger',
            async () => {
                try {
                    await api.deleteScheduleEvent(id);
                    await loadCalendarEvents();
                    closeDialog();
                } catch (error) {
                    console.error('Failed to delete event:', error);
                    showDialog(
                        t('common.error'),
                        t('project.schedule.alert.deleteFailed'),
                        'danger',
                        closeDialog,
                        t('dialog.ok.btn')
                    );
                }
            },
            t('common.delete')
        );
    };

    const handleDayClick = (date: Date) => {
        updateParams({
            scheduleEventId: 'new',
            newEventDate: formatLocalDate(date)
        });
    };

    const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

    const getEventsForDate = (dateStr: string) => {
        return events.filter(e => {
            const start = e.start_date;
            const end = e.end_date || e.start_date;
            return dateStr >= start && dateStr <= end;
        });
    };

    const renderMonthCalendar = (year: number, month: number, compact: boolean = false) => {
        const days = daysInMonth(year, month);
        const firstDay = firstDayOfMonth(year, month);
        const calendarDays = [];

        // Empty cells for previous month
        for (let i = 0; i < firstDay; i++) {
            calendarDays.push(<div key={`empty-${i}`} className={compact ? "h-6 bg-gray-50" : "h-32 bg-gray-50 border border-gray-100"}></div>);
        }

        // Days
        for (let day = 1; day <= days; day++) {
            const date = new Date(year, month, day);
            const dateStr = formatLocalDate(date);
            const dayEvents = getEventsForDate(dateStr);
            const now = new Date();
            const isToday =
                date.getFullYear() === now.getFullYear() &&
                date.getMonth() === now.getMonth() &&
                date.getDate() === now.getDate();

            if (compact) {
                // Compact year view
                calendarDays.push(
                    <div
                        key={day}
                        data-project-schedule-today={isToday ? 'true' : 'false'}
                        className={`h-6 flex items-center justify-center text-[10px] cursor-pointer hover:bg-blue-50 transition-colors ${dayEvents.length > 0 ? 'bg-blue-100 text-blue-700 font-semibold' : 'text-gray-600'} ${isToday ? 'ring-1 ring-blue-500 ring-inset bg-blue-50 text-blue-700 font-semibold' : ''}`}
                        onClick={() => handleDayClick(date)}
                        title={isToday ? t('project.schedule.today') : (dayEvents.length > 0 ? `${dayEvents.length} event(s)` : '')}
                    >
                        {day}
                    </div>
                );
            } else {
                // Full month view
                calendarDays.push(
                    <div key={day} data-project-schedule-today={isToday ? 'true' : 'false'} className={`h-32 border border-gray-100 p-2 hover:bg-gray-50 transition-colors bg-white relative group ${isToday ? 'ring-2 ring-blue-400 ring-inset bg-blue-50/30' : ''}`}>
                        <span className={`inline-flex items-center justify-center min-w-6 h-6 px-1 rounded-full text-sm font-medium ${isToday ? 'bg-blue-600 text-white' : (dayEvents.length > 0 ? 'text-gray-900' : 'text-gray-400')}`}>{day}</span>
                        <div className="mt-1 space-y-1 overflow-y-auto max-h-[90px] scrollbar-thin">
                            {dayEvents.map(event => (
                                <div
                                    key={event.id}
                                    className={`text-[10px] px-1.5 py-0.5 rounded border truncate cursor-pointer hover:shadow-sm transition-shadow group/event ${EVENT_COLORS[event.type] || EVENT_COLORS['Other']}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openCalendarReadonlyDrawer(event);
                                    }}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="truncate">{event.title}</span>
                                        {event.editable && event.sourceEventId ? (
                                            <div className="flex gap-0.5 opacity-0 group-hover/event:opacity-100">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const found = scheduleEvents.find((item) => String(item.id) === String(event.sourceEventId));
                                                        if (found) handleEdit(found);
                                                    }}
                                                    className="p-0.5 hover:bg-white/50 rounded"
                                                >
                                                    <Edit2 size={10} />
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDelete(event.sourceEventId || '');
                                                    }}
                                                    className="p-0.5 hover:bg-white/50 rounded"
                                                >
                                                    <Trash2 size={10} />
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {/* Add Button on Hover */}
                        <button
                            onClick={() => handleDayClick(date)}
                            className="absolute bottom-2 right-2 p-1 rounded-full bg-blue-50 text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-blue-100"
                        >
                            <PlusSmallIcon />
                        </button>
                    </div>
                );
            }
        }

        return calendarDays;
    };

    const renderYearView = () => {
        const year = currentDate.getFullYear();
        const months = [];

        for (let month = 0; month < 12; month++) {
            const monthName = new Date(year, month, 1).toLocaleString('default', { month: 'short' });
            months.push(
                <div key={month} className="bg-white rounded-lg border border-gray-200 p-3 hover:shadow-md transition-shadow">
                    <h4 className="text-xs font-semibold text-gray-700 mb-2 text-center">{monthName}</h4>
                    {/* Mini week headers */}
                    <div className="grid grid-cols-7 gap-px mb-1">
                        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
                            <div key={i} className="text-center text-[9px] text-gray-400 font-medium">
                                {day}
                            </div>
                        ))}
                    </div>
                    {/* Mini calendar grid */}
                    <div className="grid grid-cols-7 gap-px">
                        {renderMonthCalendar(year, month, true)}
                    </div>
                </div>
            );
        }

        return months;
    };

    const nextPeriod = () => {
        if (viewMode === 'month') {
            setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
        } else {
            setCurrentDate(new Date(currentDate.getFullYear() + 1, 0, 1));
        }
    };

    const prevPeriod = () => {
        if (viewMode === 'month') {
            setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
        } else {
            setCurrentDate(new Date(currentDate.getFullYear() - 1, 0, 1));
        }
    };

    const today = () => {
        setCurrentDate(new Date());
        setShouldJumpToToday(true);
    };

    useEffect(() => {
        if (!shouldJumpToToday || loading || typeof document === 'undefined') return;
        const timer = window.setTimeout(() => {
            const todayCell = document.querySelector('[data-project-schedule-today="true"]') as HTMLElement | null;
            if (todayCell) {
                todayCell.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
                todayCell.classList.add('animate-pulse');
                window.setTimeout(() => todayCell.classList.remove('animate-pulse'), 900);
            }
            setShouldJumpToToday(false);
        }, 80);

        return () => window.clearTimeout(timer);
    }, [shouldJumpToToday, loading, currentDate, viewMode]);

    return (
        <>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full flex flex-col">
                {/* Toolbar */}
                <div className="p-4 border-b border-gray-200 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <CalendarIcon size={20} className="text-blue-600" />
                            {viewMode === 'month'
                                ? currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })
                                : currentDate.getFullYear()
                            }
                        </h3>
                        <div className="flex bg-gray-100 rounded-lg p-0.5">
                            <button onClick={prevPeriod} className="p-1 hover:bg-white rounded shadow-sm text-gray-600 transition-all"><ChevronLeft size={18} /></button>
                            <button onClick={today} className="px-3 text-xs font-medium hover:bg-white rounded shadow-sm text-gray-600 transition-all">{t('project.schedule.today')}</button>
                            <button onClick={nextPeriod} className="p-1 hover:bg-white rounded shadow-sm text-gray-600 transition-all"><ChevronRight size={18} /></button>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {/* View Mode Toggle */}
                        <div className="flex bg-gray-100 rounded-lg p-0.5">
                            <button
                                onClick={() => setViewMode('month')}
                                className={`px-3 py-1 text-xs font-medium rounded transition-all ${viewMode === 'month' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                            >
                                {t('project.schedule.viewMode.month')}
                            </button>
                            <button
                                onClick={() => setViewMode('year')}
                                className={`px-3 py-1 text-xs font-medium rounded transition-all ${viewMode === 'year' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                            >
                                {t('project.schedule.viewMode.year')}
                            </button>
                        </div>
                    </div>
                </div>

                {viewMode === 'month' ? (
                    <>
                        {/* Week Headers */}
                        <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
                            {[t('project.schedule.day.sun'), t('project.schedule.day.mon'), t('project.schedule.day.tue'), t('project.schedule.day.wed'), t('project.schedule.day.thu'), t('project.schedule.day.fri'), t('project.schedule.day.sat')].map((day, i) => (
                                <div key={day} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                    {day}
                                </div>
                            ))}
                        </div>

                        {/* Calendar Grid */}
                        {loading ? (
                            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">
                                {t('project.schedule.loading')}
                            </div>
                        ) : (
                            <div className="grid grid-cols-7 flex-1 bg-gray-100 gap-px border-b border-gray-200">
                                {renderMonthCalendar(currentDate.getFullYear(), currentDate.getMonth(), false)}
                            </div>
                        )}
                    </>
                ) : (
                    <>
                        {/* Year View - 12 Month Grid */}
                        {loading ? (
                            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">
                                {t('project.schedule.loading')}
                            </div>
                        ) : (
                            <div className="flex-1 overflow-y-auto p-6">
                                <div className="grid grid-cols-3 gap-4">
                                    {renderYearView()}
                                </div>
                            </div>
                        )}
                    </>
                )}

                <div className="p-3 bg-gray-50 text-xs text-center text-gray-400">
                    {t('project.schedule.timezoneNotice')}
                </div>
            </div>

            {/* Schedule Event Drawer */}
            <ScheduleEventDrawer
                key={editingEvent?.id || scheduleEventId || 'new'}
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ scheduleEventId: null, newEventDate: null })}
                initialData={editingEvent}
                onSave={handleSave}
                eventTypes={EVENT_TYPES}
                selectedDate={selectedDate}
                readOnly={false}
            />

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
            {readonlyEvent && (
                <StandardDrawer
                    isOpen
                    onClose={() => setReadonlyEvent(null)}
                    title={readonlyEvent.title}
                    subtitle={readonlyEvent.type}
                    widthClass="MiddleDrawerWidth"
                    headerIcon={<CalendarIcon size={22} />}
                    zIndexClass="z-[90]"
                    backdropZIndexClass="z-[88]"
                    footerRightActions={[
                        {
                            id: 'close',
                            label: t('common.close'),
                            onClick: () => setReadonlyEvent(null),
                            variant: 'secondary'
                        }
                    ]}
                >
                            <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-5 shadow-sm">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="text-xs text-gray-500 mb-1">{t('project.drawer.tab.schedule') || 'Schedule'}</div>
                                        <div className="text-sm font-medium text-gray-900">{readonlyEvent.source}</div>
                                    </div>
                                    <div>
                                        <div className="text-xs text-gray-500 mb-1">{t('table.date') || 'Date'}</div>
                                        <div className="text-sm font-medium text-gray-900">
                                            {readonlyEvent.start_date}
                                            {readonlyEvent.end_date && readonlyEvent.end_date !== readonlyEvent.start_date ? ` ~ ${readonlyEvent.end_date}` : ''}
                                        </div>
                                    </div>
                                </div>
                                {readonlyEvent.source === 'HISTORY' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                        <div className="flex items-center gap-2 text-gray-700"><User size={14} /> {String(readonlyEvent.payload?.createdBy || '-')}</div>
                                        <div className="flex items-center gap-2 text-gray-700"><Clock size={14} /> {String(readonlyEvent.payload?.createdAt || '-')}</div>
                                        {Array.isArray(readonlyEvent.payload?.tags) && readonlyEvent.payload.tags.length > 0 && (
                                            <div className="md:col-span-2 flex flex-wrap gap-2">
                                                {readonlyEvent.payload.tags.map((item: any) => (
                                                    <span key={item.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                        <Tag size={10} /> {item.name}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {readonlyEvent.source === 'TASK' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-gray-700">
                                        <div>Status: {String(readonlyEvent.payload?.status || '-')}</div>
                                        <div>Due: {String(readonlyEvent.payload?.dueDate || '-')}</div>
                                        <div>Assignee: {String(readonlyEvent.payload?.assignedToName || '-')}</div>
                                        <div>Important: {readonlyEvent.payload?.isImportant ? 'Yes' : 'No'}</div>
                                    </div>
                                )}
                                {readonlyEvent.source === 'REQUIREMENT' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-gray-700">
                                        <div>Status: {String(readonlyEvent.payload?.status || '-')}</div>
                                        <div>Priority: {String(readonlyEvent.payload?.priority || '-')}</div>
                                        <div>Delivery: {String(readonlyEvent.payload?.expectedDeliveryDate || '-')}</div>
                                        <div>Creator: {String(readonlyEvent.payload?.createdByName || '-')}</div>
                                    </div>
                                )}
                                {readonlyEvent.source === 'RDTASK' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-gray-700">
                                        <div>Status: {String(readonlyEvent.payload?.status || '-')}</div>
                                        <div>Priority: {String(readonlyEvent.payload?.priority || '-')}</div>
                                        <div>Assignee: {String(readonlyEvent.payload?.assignedToName || '-')}</div>
                                        <div>Due: {String(readonlyEvent.payload?.dueDate || '-')}</div>
                                    </div>
                                )}
                                {readonlyEvent.source === 'MEETING' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-gray-700">
                                        <div>Subject: {String(readonlyEvent.payload?.subject || '-')}</div>
                                        <div>Date: {String(readonlyEvent.payload?.meetingDate || '-')}</div>
                                        <div className="md:col-span-2">Attendees: {(readonlyEvent.payload?.attendeeMemberNames || readonlyEvent.payload?.attendeeMemberIds || []).join(', ') || '-'}</div>
                                    </div>
                                )}
                                {readonlyEvent.source === 'DEPLOYMENT' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-gray-700">
                                        <div>Environment: {String(readonlyEvent.payload?.environment || '-')}</div>
                                        <div>Status: {String(readonlyEvent.payload?.status || '-')}</div>
                                        <div>Product Line: {String(readonlyEvent.payload?.productLineName || readonlyEvent.payload?.productLineId || '-')}</div>
                                        <div>Members: {(readonlyEvent.payload?.memberNames || []).join(', ') || '-'}</div>
                                    </div>
                                )}
                                {readonlyEvent.description && (
                                    <div className="pt-2 border-t border-gray-100">
                                        <div className="text-xs text-gray-500 mb-2">{t('table.description') || 'Description'}</div>
                                        <div className="text-sm text-gray-700 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: readonlyEvent.payload?.description || readonlyEvent.description }} />
                                    </div>
                                )}
                            </div>
                </StandardDrawer>
            )}
        </>
    );
};

const PlusSmallIcon = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
    </svg>
);

export default ProjectDrawerSchedule;

