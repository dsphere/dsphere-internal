import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { api } from '../services/api';
import { Announcement, ViewState } from '../types';
import Calendar from './Calendar';
import RichTextEditor from './uicontrols/RichTextEditor';
import { Lunar, Solar } from 'lunar-javascript';
import { useDialog } from '../hooks/useDialog';
import ConfirmDialog from './uicontrols/ConfirmDialog';
import { RD_TASK_NON_TERMINAL_STATUSES } from './rdproject/RDTaskPage/TaskTableConstants';
import {
    Sun,
    Moon,
    Sunset,
    CheckCircle2,
    Circle,
    Calendar as CalendarIcon,
    Star,
    FolderKanban,
    Megaphone,
    Loader2,
    Clock,
    ArrowRight,
    Mail,
    Users,
    FolderGit2,
    Ticket,
    Receipt,
    Smile,
    Edit2,
    Check,
    X,
    Building2,
    Target
} from 'lucide-react';

interface HomeProps {}
interface ProjectTaskStat {
    projectId: string;
    projectName: string;
    count: number;
}

const Home: React.FC<HomeProps> = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { t } = useLanguage();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [myTaskCount, setMyTaskCount] = useState(0);
    const [mySalesTaskCount, setMySalesTaskCount] = useState(0);
    const [mySalesTaskProjectStats, setMySalesTaskProjectStats] = useState<ProjectTaskStat[]>([]);
    const [todayTaskCount, setTodayTaskCount] = useState(0);
    const [myActiveProjectCount, setMyActiveProjectCount] = useState(0);
    const [myActiveRDProjectCount, setMyActiveRDProjectCount] = useState(0);
    const [announcements, setAnnouncements] = useState<Announcement[]>([]);
    const [openTicketCount, setOpenTicketCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [showCalendar, setShowCalendar] = useState(false);
    const [signature, setSignature] = useState('');
    const [isEditingSignature, setIsEditingSignature] = useState(false);
    const [tempSignature, setTempSignature] = useState('');
    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        loadUserData();
        // Load signature from user object (already fetched from database during login)
        if (user?.signature) {
            setSignature(user.signature);
        } else {
            setSignature(t('home.signature.default'));
        }
    }, [user]);

    // Update time every second
    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const loadUserData = async () => {
        if (!user) return;

        try {
            setLoading(true);
            const today = new Date();
            const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            const [activeProjectCount, activeRDProjectCount, activeAnnouncements, openTickets, todoSummary, myRdTaskStats, myTodos] = await Promise.all([
                api.getMyActiveProjectCount(),
                api.getMyActiveRDProjectCount(),
                api.getActiveAnnouncements(),
                api.getOpenTicketCount(),
                api.getTodoSummary({ assignedTo: String(user.id), todayDate }),
                api.getMyRDTaskProjectStats(),
                api.getTodos({ assignedTo: String(user.id) })
            ]);
            const salesProjectIds = Array.from(new Set((Array.isArray(myTodos) ? myTodos : [])
                .map((todo) => String(todo.projectId || '').trim())
                .filter(Boolean)));
            const [salesProjectNames] = await Promise.all([
                api.getProjectNames(salesProjectIds)
            ]);
            const salesProjectNameMap = new Map(
                (Array.isArray(salesProjectNames) ? salesProjectNames : []).map((project) => [String(project.id), project.name || ''])
            );
            const salesTaskStatsMap = new Map<string, ProjectTaskStat>();
            const pendingSalesTasks = (Array.isArray(myTodos) ? myTodos : []).filter((todo) => {
                const projectId = String(todo.projectId || '').trim();
                const status = String(todo.status || '').trim().toLowerCase();
                return Boolean(projectId) && status === 'pending';
            });
            pendingSalesTasks.forEach((todo) => {
                const projectId = String(todo.projectId || '').trim();
                if (!projectId) return;
                const projectName = salesProjectNameMap.get(projectId) || t('home.stats.unknownSalesProject');
                const existing = salesTaskStatsMap.get(projectId);
                if (existing) {
                    existing.count += 1;
                    return;
                }
                salesTaskStatsMap.set(projectId, { projectId, projectName, count: 1 });
            });
            const salesProjectStats = Array.from(salesTaskStatsMap.values()).sort((a, b) => {
                if (b.count !== a.count) return b.count - a.count;
                return a.projectName.localeCompare(b.projectName);
            });
            setMyActiveProjectCount(Number(activeProjectCount || 0));
            setMyActiveRDProjectCount(Number(activeRDProjectCount || 0));
            setMyTaskCount(Number(myRdTaskStats?.total || 0));
            setMySalesTaskCount(pendingSalesTasks.length);
            setMySalesTaskProjectStats(salesProjectStats);
            setTodayTaskCount(Number(todoSummary?.todayPending || 0));
            setAnnouncements(activeAnnouncements);
            setOpenTicketCount(Number(openTickets || 0));
        } catch (error) {
            console.error('Failed to load user data', error);
        } finally {
            setLoading(false);
        }
    };

    const handleEditSignature = () => {
        setTempSignature(signature);
        setIsEditingSignature(true);
    };

    const handleSaveSignature = async () => {
        try {
            await api.updateSignature(tempSignature);
            setSignature(tempSignature);
            setIsEditingSignature(false);

            // Update user object in localStorage to reflect the change
            const storedUser = localStorage.getItem('dsphere_user');
            if (storedUser) {
                const userObj = JSON.parse(storedUser);
                userObj.signature = tempSignature;
                localStorage.setItem('dsphere_user', JSON.stringify(userObj));
            }
        } catch (error) {
            console.error('Failed to save signature', error);
            showError(t('home.error.saveSignature'));
        }
    };

    const handleCancelSignature = () => {
        setTempSignature('');
        setIsEditingSignature(false);
    };

    const handleOpenMyRDTasks = (_projectId?: string) => {
        if (user?.id != null && String(user.id) !== '') {
            const qs = new URLSearchParams();
            qs.set('quick', 'my');
            qs.set('assignee', String(user.id));
            qs.set('status', RD_TASK_NON_TERMINAL_STATUSES.join(','));
            navigate(`/rdprojects?${qs.toString()}`);
        } else {
            navigate('/rdprojects?quick=my');
        }
    };

    const handleOpenMySalesProjectTasks = (projectId?: string) => {
        const targetProjectId = String(projectId || '').trim() || mySalesTaskProjectStats[0]?.projectId;
        if (targetProjectId) {
            navigate(`/salesprojects/${targetProjectId}?tab=TASKS`);
            return;
        }
        navigate('/salesprojects');
    };


    const formatTime = (date: Date) => {
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const seconds = date.getSeconds();
        return {
            hours: hours.toString().padStart(2, '0'),
            minutes: minutes.toString().padStart(2, '0'),
            seconds: seconds.toString().padStart(2, '0'),
            hoursDecimal: hours,
            minutesDecimal: minutes,
            secondsDecimal: seconds
        };
    };

    const formatDate = (date: Date) => {
        const year = date.getFullYear();
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const day = date.getDate().toString().padStart(2, '0');
        const weekdays = [t('home.weekday.sunday'), t('home.weekday.monday'), t('home.weekday.tuesday'), t('home.weekday.wednesday'), t('home.weekday.thursday'), t('home.weekday.friday'), t('home.weekday.saturday')];
        return {
            dateString: `${year}-${month}-${day}`,
            weekday: weekdays[date.getDay()],
            year,
            month,
            day: day
        };
    };

    const getLunarDate = (date: Date) => {
        try {
            const solar = Solar.fromDate(date);
            const lunar = solar.getLunar();
            return {
                year: lunar.getYearInChinese(),
                month: lunar.getMonthInChinese(),
                day: lunar.getDayInChinese(),
                zodiac: lunar.getYearShengXiao(),
                festival: lunar.getFestivals().join(' ') || lunar.getJieQi() || '',
                ganZhi: `${lunar.getYearInGanZhi()}${t('app.year')}`
            };
        } catch (error) {
            console.error('Error getting lunar date:', error);
            return {
                year: '',
                month: '',
                day: '',
                zodiac: '',
                festival: '',
                ganZhi: ''
            };
        }
    };

    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) return { text: t('home.greeting.morning') || 'Good morning', icon: <Sun className="text-yellow-500" size={20} /> };
        if (hour < 18) return { text: t('home.greeting.afternoon') || 'Good afternoon', icon: <Sunset className="text-orange-500" size={20} /> };
        return { text: t('home.greeting.evening') || 'Good evening', icon: <Moon className="text-indigo-500" size={20} /> };
    };

    const greeting = getGreeting();
    if (loading) {
        return (
            <div className="flex items-center justify-center h-full min-h-[500px]">
                <Loader2 className="animate-spin text-indigo-600" size={48} />
            </div>
        );
    }

    const dateInfo = formatDate(currentTime);
    const lunarInfo = getLunarDate(currentTime);

    return (
        <div className="bg-slate-50 min-h-screen">
            <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
                {/* Header/Greeting */}
                <header className="mb-8">
                    <h1 className="text-3xl font-light text-slate-900">
                        {greeting.text}, <span className="font-semibold text-indigo-600">{user?.name}</span>.
                    </h1>
                    <p className="text-slate-500 mt-2">
                        {t('home.subtitle.youHave')} {myTaskCount} {myTaskCount === 1 ? t('home.subtitle.priorityTask') : t('home.subtitle.priorityTasks')} {t('home.subtitle.and')} {myActiveProjectCount + myActiveRDProjectCount} {(myActiveProjectCount + myActiveRDProjectCount) === 1 ? t('home.subtitle.activeProject') : t('home.subtitle.activeProjects')}. {t('home.subtitle.readyToDiveIn')}
                    </p>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Main Content - Left Side */}
                    <div className="lg:col-span-8 space-y-8">
                        {/* Quick Actions Glass Panel */}
                        <div className="bg-white/70 backdrop-blur-md border border-white/50 p-6 rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.05)]">
                            <div className="flex gap-6 overflow-x-auto pb-2 md:pb-0 pt-4 px-2 -mx-2">
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/customers')}
                                >
                                    <div className="w-14 h-14 bg-cyan-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Building2 className="w-7 h-7 text-cyan-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">{t('home.quickAction.customers')}</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/salesprojects')}
                                >
                                    <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <FolderKanban className="w-7 h-7 text-blue-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">Sales</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/product')}
                                >
                                    <div className="w-14 h-14 bg-lime-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Star className="w-7 h-7 text-lime-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">Product</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/hr-okr')}
                                >
                                    <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Target className="w-7 h-7 text-indigo-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">OKR</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/members')}
                                >
                                    <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Users className="w-7 h-7 text-emerald-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">{t('home.quickAction.team')}</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/rdprojects')}
                                >
                                    <div className="w-14 h-14 bg-violet-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <FolderGit2 className="w-7 h-7 text-violet-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">R&D</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/tickets')}
                                >
                                    <div className="w-14 h-14 bg-pink-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Ticket className="w-7 h-7 text-pink-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">{t('home.quickAction.tickets')}</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => navigate('/expense/claims')}
                                >
                                    <div className="w-14 h-14 bg-amber-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                        <Receipt className="w-7 h-7 text-amber-600" />
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">{t('home.quickAction.expense')}</span>
                                </div>
                                <div
                                    className="text-center group cursor-pointer"
                                    onClick={() => setShowCalendar(true)}
                                >
                                    <div className="w-14 h-14 bg-orange-50 rounded-2xl flex items-center justify-center mb-2 group-hover:scale-105 transition-transform relative">
                                        <CalendarIcon className="w-7 h-7 text-orange-600" />
                                        {todayTaskCount > 0 && (
                                            <div className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-white shadow-sm z-10">
                                                {todayTaskCount}
                                            </div>
                                        )}
                                    </div>
                                    <span className="text-xs font-medium text-slate-600">{t('home.quickAction.calendar')}</span>
                                </div>
                            </div>
                        </div>

                        {/* Statistics Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                            {/* Tasks Statistics */}
                            <div
                                role="button"
                                tabIndex={0}
                                onClick={() => handleOpenMyRDTasks()}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleOpenMyRDTasks();
                                    }
                                }}
                                className="bg-gradient-to-br from-blue-500 to-blue-600 p-5 rounded-2xl text-white shadow-lg transition-all group cursor-pointer hover:shadow-xl"
                            >
                                <div className="flex items-center justify-between mb-3">
                                    <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm group-hover:scale-110 transition-transform">
                                        <CheckCircle2 className="w-6 h-6" />
                                    </div>
                                    <ArrowRight className="w-5 h-5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm text-blue-100 font-medium">{t('home.stats.myTasks')}</p>
                                    <p className="text-3xl font-bold">{myTaskCount}</p>
                                    <p className="text-xs text-blue-100/80">{t('home.stats.unclosedAssignedRDTasks')}</p>
                                    {myTaskCount === 0 && (
                                        <p className="text-xs text-blue-100/80 mt-2">{t('home.stats.noAssignedRDTasks')}</p>
                                    )}
                                </div>
                            </div>

                            {/* Tickets Statistics */}
                            <div
                                onClick={() => {
                                    if (user?.id) {
                                        const params = new URLSearchParams({
                                            tab: 'tickets',
                                            assignee: String(user.id)
                                        });
                                        navigate(`/tickets?${params.toString()}`);
                                        return;
                                    }
                                    navigate('/tickets');
                                }}
                                className="bg-gradient-to-br from-purple-500 to-purple-600 p-5 rounded-2xl text-white shadow-lg hover:shadow-xl transition-all cursor-pointer group"
                            >
                                <div className="flex items-center justify-between mb-3">
                                    <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm group-hover:scale-110 transition-transform">
                                        <Mail className="w-6 h-6" />
                                    </div>
                                    <ArrowRight className="w-5 h-5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm text-purple-100 font-medium">{t('home.stats.supportTickets')}</p>
                                    <p className="text-3xl font-bold">{openTicketCount}</p>
                                    <p className="text-xs text-purple-100/80">{t('home.stats.openTickets')}</p>
                                </div>
                            </div>

                            {/* Sales Project Tasks Statistics */}
                            <div
                                className="bg-gradient-to-br from-emerald-500 to-emerald-600 p-5 rounded-2xl text-white shadow-lg transition-all group"
                            >
                                <div className="flex items-center justify-between mb-3">
                                    <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm group-hover:scale-110 transition-transform">
                                        <FolderKanban className="w-6 h-6" />
                                    </div>
                                    <ArrowRight className="w-5 h-5 opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm text-emerald-100 font-medium">{t('home.stats.salesProjectTasks')}</p>
                                    <p className="text-3xl font-bold">{mySalesTaskCount}</p>
                                    <p className="text-xs text-emerald-100/80">{t('home.stats.unclosedAssignedSalesTasks')}</p>
                                    <div className="mt-2 space-y-1 max-h-24 overflow-y-auto pr-1">
                                        {mySalesTaskProjectStats.length > 0 ? (
                                            mySalesTaskProjectStats.map((item) => (
                                                <button
                                                    key={item.projectId}
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        handleOpenMySalesProjectTasks(item.projectId);
                                                    }}
                                                    className="w-full flex items-center justify-between text-xs text-emerald-50/95 hover:bg-white/10 rounded px-1 py-0.5 transition-colors"
                                                    title={item.projectName}
                                                >
                                                    <span className="truncate pr-2">{item.projectName}</span>
                                                    <span className="shrink-0 bg-white/20 rounded-full px-2 py-0.5 font-semibold">{item.count}</span>
                                                </button>
                                            ))
                                        ) : (
                                            <p className="text-xs text-emerald-100/80">{t('home.stats.noAssignedSalesTasks')}</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Signature Area */}
                        <div className="mt-6 bg-gradient-to-br from-slate-50 to-slate-100 p-6 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group">
                            {/* Decorative elements */}
                            <div className="absolute -right-8 -top-8 w-32 h-32 bg-gradient-to-br from-indigo-200/30 to-purple-200/30 rounded-full blur-3xl"></div>
                            <div className="absolute -left-8 -bottom-8 w-32 h-32 bg-gradient-to-br from-blue-200/30 to-cyan-200/30 rounded-full blur-3xl"></div>

                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-3">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-lg flex items-center justify-center">
                                            <Star className="w-4 h-4 text-white" fill="white" />
                                        </div>
                                        <h3 className="font-semibold text-slate-700">{t('home.signature.title')}</h3>
                                    </div>
                                    {!isEditingSignature && (
                                        <button
                                            onClick={handleEditSignature}
                                            className="p-1.5 rounded-lg hover:bg-white/60 text-slate-500 hover:text-indigo-600 transition-all opacity-0 group-hover:opacity-100"
                                            title={t('home.signature.edit')}
                                        >
                                            <Edit2 size={16} />
                                        </button>
                                    )}
                                </div>

                                {isEditingSignature ? (
                                    <div className="space-y-3">
                                        <RichTextEditor
                                            value={tempSignature}
                                            onChange={setTempSignature}
                                            placeholder={t('home.signature.placeholder')}
                                        />
                                        <div className="flex gap-2 justify-end">
                                            <button
                                                onClick={handleCancelSignature}
                                                className="px-3 py-1.5 rounded-lg bg-white/60 hover:bg-white text-slate-600 text-sm font-medium transition-all flex items-center gap-1"
                                            >
                                                <X size={14} />
                                                {t('common.cancel')}
                                            </button>
                                            <button
                                                onClick={handleSaveSignature}
                                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white text-sm font-medium transition-all flex items-center gap-1 shadow-sm"
                                            >
                                                <Check size={14} />
                                                {t('common.save')}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="relative">
                                        <div className="absolute -left-2 top-0 text-6xl text-indigo-200/40 font-serif leading-none">"</div>
                                        <div
                                            className="text-sm text-slate-600 leading-relaxed pl-6 pr-4 prose prose-sm max-w-none"
                                            dangerouslySetInnerHTML={{ __html: signature || t('home.signature.default') }}
                                        />
                                        <div className="absolute -right-2 bottom-0 text-6xl text-indigo-200/40 font-serif leading-none">"</div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Sidebar - Right Side */}
                    <div className="lg:col-span-4 space-y-6">
                        {/* Date Display */}
                        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 rounded-2xl border border-slate-700/50 shadow-2xl relative overflow-hidden flex flex-col">
                            {/* Animated background grid */}
                            <div className="absolute inset-0 opacity-10">
                                <div className="absolute inset-0" style={{
                                    backgroundImage: 'linear-gradient(rgba(96, 165, 250, 0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(96, 165, 250, 0.3) 1px, transparent 1px)',
                                    backgroundSize: '20px 20px'
                                }}></div>
                            </div>

                            {/* Glow effects */}
                            <div className="absolute -top-20 -right-20 w-40 h-40 bg-blue-500/20 rounded-full blur-3xl"></div>
                            <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-purple-500/20 rounded-full blur-3xl"></div>

                            <div className="relative z-10">
                                {/* Compact Header */}
                                <div className="flex items-center justify-between mb-3 border-b border-slate-700/50 pb-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 bg-cyan-400 rounded-full animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.8)]"></div>
                                        <span className="text-slate-400 text-xs font-mono uppercase tracking-wider">
                                            {dateInfo.weekday}
                                        </span>
                                    </div>
                                    <div className="text-slate-500 text-xs font-mono">UTC+8</div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    {/* Left: Gregorian Date */}
                                    <div className="flex flex-col justify-center">
                                        <div className="text-4xl font-bold bg-gradient-to-br from-cyan-300 via-blue-400 to-indigo-500 bg-clip-text text-transparent font-mono leading-none">
                                            {dateInfo.day}
                                        </div>
                                        <div className="flex items-baseline gap-1.5 mt-1">
                                            <span className="text-lg font-semibold text-slate-300 font-mono">{dateInfo.year}</span>
                                            <span className="text-xs text-slate-400 font-mono">{dateInfo.month}</span>
                                        </div>
                                    </div>

                                    {/* Right: Lunar Date */}
                                    <div className="bg-slate-800/40 rounded-xl p-2.5 border border-slate-700/30 flex flex-col justify-between">
                                        <div className="flex items-center justify-between">
                                            <span className="text-base font-bold text-pink-300">
                                                {lunarInfo.month}{lunarInfo.day}
                                            </span>
                                            <span className="text-base">{lunarInfo.zodiac === '鼠' ? '🐭' : lunarInfo.zodiac === '牛' ? '🐮' : lunarInfo.zodiac === '虎' ? '🐯' : lunarInfo.zodiac === '兔' ? '🐰' : lunarInfo.zodiac === '龙' ? '🐲' : lunarInfo.zodiac === '蛇' ? '🐍' : lunarInfo.zodiac === '马' ? '🐴' : lunarInfo.zodiac === '羊' ? '🐑' : lunarInfo.zodiac === '猴' ? '🐵' : lunarInfo.zodiac === '鸡' ? '🐔' : lunarInfo.zodiac === '狗' ? '🐶' : '🐷'}</span>
                                        </div>

                                        <div className="space-y-0.5">
                                            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                                <div className="w-1 h-1 bg-purple-400 rounded-full"></div>
                                                {lunarInfo.ganZhi} {lunarInfo.zodiac}年
                                            </div>
                                            {lunarInfo.festival && (
                                                <div className="text-[10px] text-red-300 font-medium truncate">
                                                    {lunarInfo.festival}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Announcements */}
                        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                            <h3 className="font-semibold text-slate-800 mb-4 flex items-center gap-2">
                                <Megaphone size={18} className="text-indigo-600" />
                                {t('home.announcements.title')}
                            </h3>
                            <div className="space-y-3 max-h-[600px] overflow-y-auto">
                                {announcements.length === 0 ? (
                                    <div className="text-center py-8 px-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                        <div className="inline-flex p-3 bg-indigo-50 rounded-full mb-3">
                                            <Star size={20} className="text-indigo-400" />
                                        </div>
                                        <h4 className="font-semibold text-slate-800 mb-1 text-sm">
                                            {t('home.announcements.welcome.title') || 'Welcome to DSphere'}
                                        </h4>
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                            {t('home.announcements.welcome.message') || 'Stay tuned for the latest updates and news.'}
                                        </p>
                                    </div>
                                ) : (
                                    announcements.map((announcement, idx) => {
                                        const typeColors = {
                                            info: 'bg-blue-500',
                                            success: 'bg-green-500',
                                            warning: 'bg-amber-500',
                                            error: 'bg-red-500'
                                        };
                                        return (
                                            <div key={announcement.id} className="bg-slate-50 rounded-xl p-5 border border-slate-100 relative group hover:shadow-md transition-all">
                                                <div className={`absolute left-0 top-5 bottom-5 w-1 rounded-r-full ${typeColors[announcement.type] || 'bg-blue-500'}`} />
                                                <div className="pl-4">
                                                    <div className="flex items-start justify-between mb-3">
                                                        <div className="flex-1 pr-4">
                                                            <h4 className="font-semibold text-slate-800 text-base mb-1">{announcement.title}</h4>
                                                            {announcement.createdAt && (
                                                                <div className="text-xs text-slate-400 flex items-center gap-1">
                                                                    <Clock size={10} />
                                                                    {new Date(announcement.createdAt).toLocaleDateString()}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {idx === 0 && (
                                                            <span className="text-[10px] uppercase font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full whitespace-nowrap shadow-sm border border-indigo-200">
                                                                {t('home.announcements.new')}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="border-t border-slate-200/60 my-3 w-full"></div>
                                                    <div
                                                        className="text-sm text-slate-600 prose prose-sm max-w-none prose-p:my-2 prose-headings:my-2 prose-a:text-indigo-600 leading-relaxed"
                                                        dangerouslySetInnerHTML={{ __html: announcement.content }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            {/* Calendar Modal */}
            {showCalendar && <Calendar onClose={() => setShowCalendar(false)} />}

            {/* Confirm Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default Home;
