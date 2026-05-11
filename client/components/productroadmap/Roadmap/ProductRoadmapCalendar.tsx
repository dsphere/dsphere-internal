import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProductRoadmap, ProductIteration } from '../../../types';
import { useLanguage } from '../../../contexts/useLanguage';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import {
    format, addMonths, subMonths, startOfMonth, endOfMonth,
    startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth,
    isSameDay, isWithinInterval, parseISO, startOfYear, endOfYear,
    addYears, subYears, eachMonthOfInterval
} from 'date-fns';
import { enUS, zhCN } from 'date-fns/locale';
import { normalizeIterationStatus } from '../../../utils/iterationStatus';

interface ProductRoadmapCalendarProps {
    roadmaps: ProductRoadmap[];
    onRoadmapClick: (roadmap: ProductRoadmap) => void;
    iterations?: ProductIteration[];
    onIterationClick?: (iteration: ProductIteration) => void;
}

type ViewType = 'MONTH' | 'YEAR';

const ProductRoadmapCalendar: React.FC<ProductRoadmapCalendarProps> = ({ roadmaps, onRoadmapClick, iterations = [], onIterationClick }) => {
    const { t, language } = useLanguage();
    const locale = language === 'zh' ? zhCN : enUS;
    
    const [searchParams, setSearchParams] = useSearchParams();
    const view = (searchParams.get('calendarView') as ViewType) || 'MONTH';
    const dateParam = searchParams.get('calendarDate');
    const currentDate = dateParam ? parseISO(dateParam) : new Date();

    const setView = (newView: ViewType) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('calendarView', newView);
            return newParams;
        }, { replace: true });
    };

    const setCurrentDate = (dateOrUpdater: Date | ((prev: Date) => Date)) => {
        const newDate = typeof dateOrUpdater === 'function' 
            ? dateOrUpdater(currentDate)
            : dateOrUpdater;
            
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('calendarDate', newDate.toISOString());
            return newParams;
        }, { replace: true });
    };

    const handlePrevious = () => {
        if (view === 'MONTH') {
            setCurrentDate(prev => subMonths(prev, 1));
        } else {
            setCurrentDate(prev => subYears(prev, 1));
        }
    };

    const handleNext = () => {
        if (view === 'MONTH') {
            setCurrentDate(prev => addMonths(prev, 1));
        } else {
            setCurrentDate(prev => addYears(prev, 1));
        }
    };

    const handleToday = () => {
        setCurrentDate(new Date());
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
            case 'In Progress': return 'bg-blue-100 text-blue-800 border-blue-200';
            case 'Planning': return 'bg-purple-100 text-purple-800 border-purple-200';
            case 'On Hold': return 'bg-amber-100 text-amber-800 border-amber-200';
            case 'Cancelled': return 'bg-red-100 text-red-800 border-red-200';
            default: return 'bg-gray-100 text-gray-800 border-gray-200';
        }
    };

    const getStatusDotColor = (status: string) => {
        switch (status) {
            case 'Completed': return 'bg-green-500';
            case 'In Progress': return 'bg-blue-500';
            case 'Planning': return 'bg-purple-500';
            case 'On Hold': return 'bg-amber-500';
            case 'Cancelled': return 'bg-red-500';
            default: return 'bg-gray-500';
        }
    };

    const getStatusLabel = (status: string) => {
        switch (status) {
            case 'Completed': return t('roadmap.status.completed');
            case 'In Progress': return t('roadmap.status.inProgress');
            case 'Planning': return t('roadmap.status.planning');
            case 'On Hold': return t('roadmap.status.onHold');
            case 'Cancelled': return t('roadmap.status.cancelled');
            default: return status;
        }
    };

    const getIterationStatusColor = (status: string | undefined) => {
        switch (normalizeIterationStatus(status)) {
            case 'InProgress': return 'bg-indigo-100 text-indigo-800 border-indigo-200';
            case 'NotStarted': return 'bg-slate-100 text-slate-700 border-slate-200';
            case 'Paused': return 'bg-amber-100 text-amber-800 border-amber-200';
            case 'PendingRelease':
            case 'Deploying': return 'bg-teal-100 text-teal-800 border-teal-200';
            case 'Published':
            case 'Released':
            case 'Completed': return 'bg-green-100 text-green-800 border-green-200';
            case 'Closed': return 'bg-gray-100 text-gray-600 border-gray-200';
            default: return 'bg-purple-100 text-purple-800 border-purple-200';
        }
    };

    const getIterationStatusDotColor = (status: string | undefined) => {
        switch (normalizeIterationStatus(status)) {
            case 'InProgress': return 'bg-indigo-500';
            case 'NotStarted': return 'bg-slate-400';
            case 'Paused': return 'bg-amber-500';
            case 'PendingRelease':
            case 'Deploying': return 'bg-teal-500';
            case 'Published':
            case 'Released':
            case 'Completed': return 'bg-green-500';
            case 'Closed': return 'bg-gray-400';
            default: return 'bg-purple-500';
        }
    };

    const getIterationStatusLabel = (status: string | undefined) => {
        const key = normalizeIterationStatus(status);
        return t(`iteration.status.${key.charAt(0).toLowerCase() + key.slice(1)}`) || key;
    };

    const renderMonthView = () => {
        const monthStart = startOfMonth(currentDate);
        const monthEnd = endOfMonth(monthStart);
        const startDate = startOfWeek(monthStart);
        const endDate = endOfWeek(monthEnd);

        const days = eachDayOfInterval({ start: startDate, end: endDate });

        const visibleRoadmaps = roadmaps.filter(r => {
            if (!r.startDate || !r.endDate) return false;
            const start = parseISO(r.startDate);
            const end = parseISO(r.endDate);
            return (start <= endDate && end >= startDate);
        });

        const visibleIterations = iterations.filter(it => {
            if (!it.startDate || !it.endDate) return false;
            const start = parseISO(it.startDate);
            const end = parseISO(it.endDate);
            return (start <= endDate && end >= startDate);
        });

        const weeks: Date[][] = [];
        let currentWeek: Date[] = [];
        days.forEach(day => {
            currentWeek.push(day);
            if (currentWeek.length === 7) {
                weeks.push(currentWeek);
                currentWeek = [];
            }
        });

        return (
            <div className="flex flex-col h-full bg-white rounded-lg shadow border border-gray-200">
                {/* Days Header */}
                <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50">
                    {eachDayOfInterval({
                        start: startOfWeek(monthStart, { weekStartsOn: 0 }),
                        end: endOfWeek(startOfWeek(monthStart, { weekStartsOn: 0 }), { weekStartsOn: 0 })
                    }).map(day => (
                        <div key={day.toString()} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                            {format(day, 'eee', { locale })}
                        </div>
                    ))}
                </div>

                {/* Days Grid */}
                <div className="flex-1 grid grid-cols-7 grid-rows-auto auto-rows-fr">
                    {days.map(day => {
                        const isCurrentMonth = isSameMonth(day, monthStart);
                        const dayNorm = new Date(day);
                        dayNorm.setHours(0, 0, 0, 0);

                        const dayRoadmaps = visibleRoadmaps.filter(r => {
                            if (!r.startDate || !r.endDate) return false;
                            const s = new Date(parseISO(r.startDate));
                            s.setHours(0, 0, 0, 0);
                            const e = new Date(parseISO(r.endDate));
                            e.setHours(23, 59, 59, 999);
                            return dayNorm >= s && dayNorm <= e;
                        });

                        const dayIterations = visibleIterations.filter(it => {
                            if (!it.startDate || !it.endDate) return false;
                            const s = new Date(parseISO(it.startDate));
                            s.setHours(0, 0, 0, 0);
                            const e = new Date(parseISO(it.endDate));
                            e.setHours(23, 59, 59, 999);
                            return dayNorm >= s && dayNorm <= e;
                        });

                        return (
                            <div
                                key={day.toString()}
                                className={`min-h-[120px] border-b border-r border-gray-100 p-1 transition-colors hover:bg-gray-50 ${!isCurrentMonth ? 'bg-gray-50/50 text-gray-400' : 'bg-white'}`}
                            >
                                <div className={`text-right text-xs mb-1 ${isSameDay(day, new Date()) ? 'inline-block float-right w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold' : 'font-medium'}`}>
                                    {format(day, 'd')}
                                </div>
                                <div className="space-y-1 overflow-y-auto max-h-[80px] scrollbar-hide clear-both">
                                    {dayRoadmaps.map(roadmap => (
                                        <div
                                            key={`r-${day}-${roadmap.id}`}
                                            onClick={(e) => { e.stopPropagation(); onRoadmapClick(roadmap); }}
                                            className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer truncate border ${getStatusColor(roadmap.status)}`}
                                            title={`${roadmap.name} (${getStatusLabel(roadmap.status)})`}
                                        >
                                            {roadmap.name}
                                        </div>
                                    ))}
                                    {dayIterations.map(iter => (
                                        <div
                                            key={`i-${day}-${iter.id}`}
                                            onClick={(e) => { e.stopPropagation(); onIterationClick?.(iter); }}
                                            className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer truncate border ${getIterationStatusColor(iter.status)}`}
                                            title={`${iter.name} (${getIterationStatusLabel(iter.status)})`}
                                        >
                                            {iter.name}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const renderYearView = () => {
        const yearStart = startOfYear(currentDate);
        const yearEnd = endOfYear(currentDate);
        const months = eachMonthOfInterval({ start: yearStart, end: yearEnd });

        return (
            <div className="grid grid-cols-3 md:grid-cols-4 gap-4 h-full overflow-y-auto p-4">
                {months.map(month => {
                    const monthStart = startOfMonth(month);
                    const monthEnd = endOfMonth(month);
                    const days = eachDayOfInterval({ start: startOfWeek(monthStart), end: endOfWeek(monthEnd) });

                    return (
                        <div key={month.toString()} className="bg-white rounded-lg border border-gray-200 p-3 shadow-sm hover:shadow-md transition-shadow">
                            <h3 className="font-bold text-gray-800 mb-2 text-center">{format(month, 'MMMM', { locale })}</h3>
                            <div className="grid grid-cols-7 gap-0.5">
                                {eachDayOfInterval({
                                    start: startOfWeek(monthStart, { weekStartsOn: 0 }),
                                    end: endOfWeek(startOfWeek(monthStart, { weekStartsOn: 0 }), { weekStartsOn: 0 })
                                }).map(d => (
                                    <div key={d.toString()} className="text-[10px] text-center text-gray-400 font-medium">{format(d, 'ccccc', { locale })}</div>
                                ))}
                                {days.map(day => {
                                    const isCurrentMonth = isSameMonth(day, month);
                                    const dayNorm = new Date(day);
                                    dayNorm.setHours(0, 0, 0, 0);

                                    const activeRoadmaps = roadmaps.filter(r => {
                                        if (!r.startDate || !r.endDate) return false;
                                        const s = new Date(parseISO(r.startDate));
                                        s.setHours(0, 0, 0, 0);
                                        const e = new Date(parseISO(r.endDate));
                                        e.setHours(23, 59, 59, 999);
                                        return dayNorm >= s && dayNorm <= e;
                                    });

                                    const activeIterations = iterations.filter(it => {
                                        if (!it.startDate || !it.endDate) return false;
                                        const s = new Date(parseISO(it.startDate));
                                        s.setHours(0, 0, 0, 0);
                                        const e = new Date(parseISO(it.endDate));
                                        e.setHours(23, 59, 59, 999);
                                        return dayNorm >= s && dayNorm <= e;
                                    });

                                    const hasRoadmap = activeRoadmaps.length > 0 && isCurrentMonth;
                                    const hasIteration = activeIterations.length > 0 && isCurrentMonth;
                                    const roadmapDot = hasRoadmap ? getStatusDotColor(activeRoadmaps[0].status) : '';
                                    const iterationDot = hasIteration ? getIterationStatusDotColor(activeIterations[0].status) : '';

                                    return (
                                        <div
                                            key={day.toString()}
                                            className={`h-6 flex items-center justify-center text-[10px] rounded-full relative
                                                ${!isCurrentMonth ? 'text-gray-300' : 'text-gray-700'}
                                                ${isSameDay(day, new Date()) ? 'font-bold ring-1 ring-blue-500' : ''}
                                            `}
                                        >
                                            <span className="z-10">{format(day, 'd')}</span>
                                            {hasRoadmap && (
                                                <div className={`absolute inset-1 rounded-full opacity-20 ${roadmapDot}`}></div>
                                            )}
                                            <div className="absolute bottom-0.5 flex gap-px justify-center">
                                                {hasRoadmap && (
                                                    <div className={`w-1 h-1 rounded-full ${roadmapDot}`}></div>
                                                )}
                                                {hasIteration && (
                                                    <div className={`w-1 h-1 rounded-full ${iterationDot}`}></div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="flex flex-col h-full bg-white shadow-md border border-gray-200 overflow-hidden">
            {/* Calendar Toolbar */}
            <div className="p-4 border-b border-gray-200 flex flex-col sm:flex-row justify-between items-center gap-4 bg-white">
                <div className="flex items-center gap-4">
                    <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                        <CalendarIcon className="text-blue-600" size={24} />
                        {view === 'MONTH' ? format(currentDate, 'MMMM yyyy', { locale }) : format(currentDate, 'yyyy', { locale })}
                    </h2>
                    <div className="flex bg-gray-100 p-1 rounded-lg">
                        <button
                            onClick={() => setView('MONTH')}
                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${view === 'MONTH' ? 'bg-white shadow text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            {t('roadmap.calendar.month')}
                        </button>
                        <button
                            onClick={() => setView('YEAR')}
                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${view === 'YEAR' ? 'bg-white shadow text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            {t('roadmap.calendar.year')}
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={handlePrevious}
                        className="p-1.5 hover:bg-gray-100 rounded-full text-gray-600 transition-colors"
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <button
                        onClick={handleToday}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                    >
                        {t('roadmap.calendar.today')}
                    </button>
                    <button
                        onClick={handleNext}
                        className="p-1.5 hover:bg-gray-100 rounded-full text-gray-600 transition-colors"
                    >
                        <ChevronRight size={20} />
                    </button>
                </div>
            </div>

            {/* Calendar View */}
            <div className="flex-1 bg-gray-50 overflow-hidden">
                {view === 'MONTH' ? renderMonthView() : renderYearView()}
            </div>
        </div>
    );
};

export default ProductRoadmapCalendar;
