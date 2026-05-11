import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, X, Plus, Clock, Briefcase } from 'lucide-react';
import { useLanguage } from '../contexts/useLanguage';
import { useAuth } from '../contexts/useAuth';
import { api } from '../services/api';
import { reportUsage } from '../utils/reportUsage';

interface CalendarEvent {
    id?: string;
    date: string;
    title: string;
    type: 'holiday' | 'event' | 'workday';
    isChineseHoliday?: boolean;
    description?: string;
    status?: 'Pending' | 'Completed';
}

interface CalendarProps {
    onClose: () => void;
}

function formatLocalDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

const Calendar: React.FC<CalendarProps> = ({ onClose }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [userEvents, setUserEvents] = useState<CalendarEvent[]>([]);
    const [holidayEvents, setHolidayEvents] = useState<CalendarEvent[]>([]);

    const [isAddEventModalOpen, setIsAddEventModalOpen] = useState(false);
    const [newEventTitle, setNewEventTitle] = useState('');
    const [newEventDescription, setNewEventDescription] = useState('');

    useEffect(() => {
        if (user) {
            loadUserEvents();
        }
    }, [user]);

    useEffect(() => {
        loadHolidayExceptions();
    }, [currentDate.getFullYear()]);

    const loadUserEvents = async () => {
        if (!user) return;
        try {
            const todos = await api.getTodos({ assignedTo: user.id });
            const events = todos
                .filter(todo => todo.dueDate)
                .map(todo => ({
                    id: todo.id,
                    date: todo.dueDate!,
                    title: todo.title,
                    description: todo.description,
                    type: 'event' as const,
                    status: todo.status
                }));
            setUserEvents(events);
        } catch (e) {
            console.error('Failed to load user events', e);
        }
    };

    const handleAddEvent = async () => {
        if (!user || !newEventTitle || !selectedDate) return;

        try {
            const dateStr = formatLocalDate(selectedDate);
            await api.createTodo({
                title: newEventTitle,
                description: newEventDescription,
                dueDate: dateStr,
                status: 'Pending',
                isImportant: false,
                assignedTo: user.id
            });
            reportUsage('TASKS', 'create');

            setNewEventTitle('');
            setNewEventDescription('');
            setIsAddEventModalOpen(false);
            loadUserEvents();
        } catch (e) {
            console.error('Failed to create event', e);
        }
    };

    const loadHolidayExceptions = async () => {
        try {
            const year = currentDate.getFullYear();
            const res = await api.getFeishuHolidayExceptions(`${year}-01-01`, `${year}-12-31`);
            const data = res.data || res || [];
            const events: CalendarEvent[] = [];
            for (const h of (Array.isArray(data) ? data : [])) {
                const dateStr = formatLocalDate(new Date(h.calendar_date));
                if (h.is_workday && h.label) {
                    events.push({ date: dateStr, title: h.label, type: 'workday' as const });
                } else if (!h.is_workday) {
                    events.push({ date: dateStr, title: h.label || '法定节假日', type: 'holiday' as const, isChineseHoliday: true });
                }
            }
            setHolidayEvents(events);
        } catch {
            setHolidayEvents([]);
        }
    };

    const getLunarDate = (date: Date): string => {
        const lunarMonths = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
        const lunarDays = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
            '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
            '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];

        // Simplified lunar calculation (offset-based approximation)
        // Real implementation would use proper astronomical calculations
        const baseDate = new Date(2026, 0, 29); // 2026 Spring Festival (Chinese New Year)
        const daysDiff = Math.floor((date.getTime() - baseDate.getTime()) / (1000 * 60 * 60 * 24));
        const lunarDayOfYear = (daysDiff + 1 + 354) % 354; // 354 days in lunar year
        const lunarMonth = Math.floor(lunarDayOfYear / 29.5) % 12;
        const lunarDay = Math.floor(lunarDayOfYear % 29.5);

        return `${lunarMonths[lunarMonth]}${lunarDays[lunarDay]}`;
    };

    const getEventsForDate = (date: Date): CalendarEvent[] => {
        const dateStr = formatLocalDate(date);
        const dayHolidays = holidayEvents.filter(h => h.date === dateStr);
        const dayUserEvents = userEvents.filter(e => e.date === dateStr);
        return [...dayHolidays, ...dayUserEvents];
    };

    const isHolidayDate = (date: Date): boolean => {
        const dateStr = formatLocalDate(date);
        return holidayEvents.some(h => h.date === dateStr && h.type === 'holiday');
    };

    const isWorkdayDate = (date: Date): boolean => {
        const dateStr = formatLocalDate(date);
        return holidayEvents.some(h => h.date === dateStr && h.type === 'workday');
    };

    const getDaysInMonth = (date: Date) => {
        const year = date.getFullYear();
        const month = date.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const daysInMonth = lastDay.getDate();
        const startingDayOfWeek = firstDay.getDay();

        return { daysInMonth, startingDayOfWeek };
    };

    const { daysInMonth, startingDayOfWeek } = getDaysInMonth(currentDate);

    const previousMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1));
    };

    const nextMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1));
    };

    const isToday = (day: number) => {
        const today = new Date();
        return (
            day === today.getDate() &&
            currentDate.getMonth() === today.getMonth() &&
            currentDate.getFullYear() === today.getFullYear()
        );
    };

    const isSelected = (day: number) => {
        if (!selectedDate) return false;
        return (
            day === selectedDate.getDate() &&
            currentDate.getMonth() === selectedDate.getMonth() &&
            currentDate.getFullYear() === selectedDate.getFullYear()
        );
    };

    const handleDateClick = (day: number) => {
        setSelectedDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), day));
    };

    const renderCalendarDays = () => {
        const days = [];
        const totalSlots = Math.ceil((daysInMonth + startingDayOfWeek) / 7) * 7;

        for (let i = 0; i < totalSlots; i++) {
            const dayNumber = i - startingDayOfWeek + 1;
            const isValidDay = dayNumber > 0 && dayNumber <= daysInMonth;
            const date = isValidDay ? new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNumber) : null;
            const dayEvents = date ? getEventsForDate(date) : [];
            const lunarDate = date ? getLunarDate(date) : '';
            const holiday = date ? isHolidayDate(date) : false;
            const workday = date ? isWorkdayDate(date) : false;

            days.push(
                <div
                    key={i}
                    onClick={() => isValidDay && handleDateClick(dayNumber)}
                    className={`
                        min-h-[80px] p-2 border border-slate-100 transition-all relative
                        ${isValidDay ? 'cursor-pointer hover:bg-blue-50 hover:border-blue-200' : 'bg-slate-50'}
                        ${isToday(dayNumber) ? 'bg-blue-100 border-blue-400' : ''}
                        ${isSelected(dayNumber) ? 'ring-2 ring-blue-500 bg-blue-50' : ''}
                        ${holiday ? 'bg-red-50' : ''}
                        ${workday ? 'bg-amber-50/60' : ''}
                    `}
                >
                    {isValidDay && (
                        <>
                            <div className="flex justify-between items-start mb-1">
                                <span className={`
                                    text-sm font-semibold
                                    ${isToday(dayNumber) ? 'text-blue-700' : 'text-slate-700'}
                                    ${holiday ? 'text-red-600' : ''}
                                `}>
                                    {dayNumber}
                                </span>
                                <div className="flex items-center gap-1">
                                    {workday && (
                                        <span className="text-[9px] bg-amber-100 text-amber-700 px-1 py-0.5 rounded font-medium border border-amber-200">
                                            班
                                        </span>
                                    )}
                                    {holiday && (
                                        <span className="text-[9px] bg-red-100 text-red-600 px-1 py-0.5 rounded font-medium border border-red-200">
                                            休
                                        </span>
                                    )}
                                    {isToday(dayNumber) && (
                                        <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded-full font-medium">
                                            {t('calendar.today')}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <div className="text-[10px] text-slate-500 mb-1 font-medium">
                                {lunarDate}
                            </div>
                            {dayEvents.map((event, idx) => (
                                <div
                                    key={idx}
                                    className={`
                                        text-[10px] px-1.5 py-0.5 rounded mb-0.5 truncate font-medium flex items-center gap-1
                                        ${event.type === 'holiday'
                                            ? 'bg-red-100 text-red-700 border border-red-200'
                                            : event.type === 'workday'
                                                ? 'bg-amber-100 text-amber-700 border border-amber-200'
                                                : event.status === 'Completed'
                                                    ? 'bg-slate-100 text-slate-500 border border-slate-200 line-through decoration-slate-400'
                                                    : 'bg-indigo-100 text-indigo-700 border border-indigo-200'
                                        }
                                    `}
                                    title={event.title}
                                >
                                    {event.type === 'event' && <Clock size={8} />}
                                    {event.type === 'workday' && <Briefcase size={8} />}
                                    {event.title}
                                </div>
                            ))}
                        </>
                    )}
                </div>
            );
        }

        return days;
    };

    const monthNames = [
        t('calendar.month.january'), t('calendar.month.february'), t('calendar.month.march'), t('calendar.month.april'), t('calendar.month.may'), t('calendar.month.june'),
        t('calendar.month.july'), t('calendar.month.august'), t('calendar.month.september'), t('calendar.month.october'), t('calendar.month.november'), t('calendar.month.december')
    ];

    const weekDays = [
        t('calendar.weekday.sun'), t('calendar.weekday.mon'), t('calendar.weekday.tue'), t('calendar.weekday.wed'), t('calendar.weekday.thu'), t('calendar.weekday.fri'), t('calendar.weekday.sat')
    ];

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden">
                {/* Header */}
                <div className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-6">
                    <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-white/20 rounded-xl backdrop-blur-sm">
                                <CalendarIcon size={24} />
                            </div>
                            <div>
                                <h2 className="text-2xl font-bold">{t('calendar.title')}</h2>
                                <p className="text-blue-100 text-sm">{t('calendar.subtitle')}</p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-white/20 rounded-xl transition-colors"
                        >
                            <X size={24} />
                        </button>
                    </div>

                    {/* Toolbar */}
                    {selectedDate && (
                        <div className="mb-4 flex justify-between items-center bg-white/10 backdrop-blur-sm rounded-xl p-2 px-4">
                            <span className="font-medium text-white">
                                {selectedDate.toLocaleDateString()}
                            </span>
                            <button
                                onClick={() => setIsAddEventModalOpen(true)}
                                className="flex items-center gap-1 bg-white text-blue-600 px-3 py-1.5 rounded-lg text-sm font-bold shadow-sm hover:bg-blue-50 transition-colors"
                            >
                                <Plus size={16} />
                                {t('calendar.addEvent')}
                            </button>
                        </div>
                    )}

                    {/* Month Navigation */}
                    <div className="flex items-center justify-between bg-white/10 backdrop-blur-sm rounded-2xl p-4">
                        <button
                            onClick={previousMonth}
                            className="p-2 hover:bg-white/20 rounded-xl transition-colors"
                        >
                            <ChevronLeft size={20} />
                        </button>
                        <div className="flex items-center gap-2">
                            <select
                                value={currentDate.getMonth()}
                                onChange={(e) => setCurrentDate(new Date(currentDate.getFullYear(), parseInt(e.target.value)))}
                                className="bg-transparent text-xl font-semibold border-none focus:ring-0 cursor-pointer appearance-none [&>option]:text-slate-900"
                            >
                                {monthNames.map((name, index) => (
                                    <option key={index} value={index}>{name}</option>
                                ))}
                            </select>
                            <select
                                value={currentDate.getFullYear()}
                                onChange={(e) => setCurrentDate(new Date(parseInt(e.target.value), currentDate.getMonth()))}
                                className="bg-transparent text-xl font-semibold border-none focus:ring-0 cursor-pointer appearance-none [&>option]:text-slate-900"
                            >
                                {Array.from({ length: 10 }, (_, i) => currentDate.getFullYear() - 5 + i).map(year => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                        </div>
                        <button
                            onClick={nextMonth}
                            className="p-2 hover:bg-white/20 rounded-xl transition-colors"
                        >
                            <ChevronRight size={20} />
                        </button>
                    </div>
                </div>

                {/* Calendar Grid */}
                <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
                    {/* Week Days Header */}
                    <div className="grid grid-cols-7 gap-2 mb-2">
                        {weekDays.map(day => (
                            <div
                                key={day}
                                className="text-center text-sm font-bold text-slate-600 py-2"
                            >
                                {day}
                            </div>
                        ))}
                    </div>

                    {/* Calendar Days */}
                    <div className="grid grid-cols-7 gap-2">
                        {renderCalendarDays()}
                    </div>

                    {/* Legend */}
                    <div className="mt-6 pt-6 border-t border-slate-200">
                        <h4 className="text-sm font-semibold text-slate-700 mb-3">{t('calendar.legend')}</h4>
                        <div className="flex flex-wrap gap-4">
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-4 bg-blue-100 border-2 border-blue-400 rounded"></div>
                                <span className="text-xs text-slate-600">{t('calendar.today')}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[9px] bg-red-100 text-red-600 px-1 py-0.5 rounded font-medium border border-red-200">休</span>
                                <span className="text-xs text-slate-600">法定节假日</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[9px] bg-amber-100 text-amber-700 px-1 py-0.5 rounded font-medium border border-amber-200">班</span>
                                <span className="text-xs text-slate-600">调休上班</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-4 bg-indigo-100 border border-indigo-200 rounded"></div>
                                <span className="text-xs text-slate-600">待办事项</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Add Event Modal */}
                {isAddEventModalOpen && (
                    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                        <div className="bg-white rounded-2xl shadow-xl p-6 w-96 transform scale-100 animate-in fade-in zoom-in duration-200">
                            <h3 className="text-lg font-bold mb-4">{t('calendar.addEvent')}</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">{t('calendar.eventTitle')}</label>
                                    <input
                                        type="text"
                                        value={newEventTitle}
                                        onChange={(e) => setNewEventTitle(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder="Meeting with team..."
                                        autoFocus
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">{t('calendar.eventDescription')}</label>
                                    <textarea
                                        value={newEventDescription}
                                        onChange={(e) => setNewEventDescription(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none h-24"
                                        placeholder="Discuss project roadmap..."
                                    />
                                </div>
                                <div className="text-sm text-slate-500">
                                    Date: {selectedDate?.toLocaleDateString()}
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        onClick={() => setIsAddEventModalOpen(false)}
                                        className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleAddEvent}
                                        disabled={!newEventTitle}
                                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                                    >
                                        Save
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Calendar;
