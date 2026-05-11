
import React, { useMemo } from 'react';
import { Customer, CustomerStatus, Order } from '../types';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    BarChart, Bar, Cell, PieChart, Pie, Legend
} from 'recharts';
import { TrendingUp, Users, AlertCircle, Activity, MapPin, Building2, Wallet, ArrowRight, LayoutDashboard } from 'lucide-react';
import { useLanguage } from '../contexts/useLanguage';
import { formatCurrency } from '../utils/formatters';

interface DashboardProps {
    customers: Customer[];
    orders?: Order[];
}

// Low-poly SVG Paths for China Map
const CHINA_PATHS = {
    mainland: "M260,300 L300,280 L350,300 L400,280 L450,290 L500,250 L550,260 L600,220 L650,230 L700,200 L750,210 L800,180 L850,150 L900,140 L920,180 L900,220 L880,250 L900,280 L880,320 L920,350 L900,400 L880,450 L920,480 L880,520 L850,550 L820,580 L800,620 L780,650 L750,680 L720,670 L700,690 L680,680 L650,700 L620,690 L600,710 L580,690 L550,680 L520,650 L500,620 L480,600 L450,580 L420,550 L400,520 L350,540 L300,520 L250,500 L200,480 L150,450 L120,400 L100,350 L150,320 L200,310 Z M750,210 L780,230 L800,260 L780,300 L750,320 L720,300 L700,280 L720,250 Z", // Approximate simplified path
    taiwan: "M870,620 L890,610 L900,630 L880,650 Z",
    hainan: "M680,720 L700,715 L710,730 L690,740 Z",
    nineDash: "M750,760 L770,780 M780,740 L800,760 M820,700 L840,720 M860,660 L880,680" // Symbolic dashes
};

// More accurate path for visual representation (Mocked High-fidelity feel)
// We use a predefined path set that looks like China for the 1000x800 viewBox
const CHINA_GEO_PATH = "M721.5,694.6l-2.1-4.2l6.4-6.4l12.8,2.1l2.1,6.4L721.5,694.6z M172.1,300.9l23.4,12.8l21.2-4.2l12.8,12.8l21.2,2.1l14.9-8.5l14.9,2.1l12.8,14.9l8.5-2.1l12.8-12.8l17,6.4l12.8-4.2l6.4-12.8l12.8-4.2l4.2-12.8l17-2.1l19.1,12.8l27.6,4.2l23.4-12.8l23.4,4.2l12.8-6.4l12.8,12.8l25.5-2.1l23.4-21.2l17,2.1l12.8-12.8l6.4-14.9l25.5-4.2l8.5-12.8l36.1-6.4l14.9,10.6l34.0-2.1l17-10.6l23.4,2.1l8.5,14.9l-2.1,12.8l-12.8,12.8l-4.2,23.4l12.8,12.8l21.2,6.4l12.8-2.1l17,12.8l6.4,23.4l-8.5,17l-19.1,12.8l-2.1,23.4l10.6,12.8l-2.1,23.4l-14.9,14.9l-19.1,6.4l-14.9,23.4l-25.5,12.8l-2.1,19.1l-23.4,21.2l-14.9,34.0l-12.8,12.8l-34.0,2.1l-25.5-12.8l-12.8-2.1l-14.9,6.4l-23.4-2.1l-14.9-14.9l-12.8,2.1l-25.5-12.8l-8.5-23.4l-23.4-12.8l-25.5,4.2l-17-8.5l-19.1,2.1l-25.5-12.8l-23.4,4.2l-17-8.5l-23.4-2.1l-19.1-17l-17,4.2l-12.8-8.5l-23.4,4.2l-34.0-12.8l-14.9-23.4l-2.1-23.4l14.9-19.1l25.5-14.9l12.8,2.1l19.1-12.8l12.8-23.4l2.1-23.4l-8.5-19.1L172.1,300.9z M872.5,628.7l12.8-6.4l6.4,23.4l-8.5,14.9l-14.9-6.4L872.5,628.7z";

// Calibrated coordinates for major cities on the 1000x800 viewBox
const CITY_COORDINATES: Record<string, { x: number, y: number }> = {
    'Beijing': { x: 745, y: 320 },
    'Shanghai': { x: 840, y: 490 },
    'Guangzhou': { x: 715, y: 670 },
    'Shenzhen': { x: 730, y: 675 },
    'Chengdu': { x: 530, y: 510 },
    'Hangzhou': { x: 820, y: 510 },
    'Wuhan': { x: 710, y: 520 },
    'Xi\'an': { x: 620, y: 430 },
    'Nanjing': { x: 800, y: 470 },
    'Chongqing': { x: 560, y: 540 },
    'Tianjin': { x: 760, y: 330 },
    'Suzhou': { x: 830, y: 485 },
    // Fallbacks
    'North': { x: 700, y: 300 },
    'South': { x: 650, y: 700 },
    'East': { x: 800, y: 500 },
    'West': { x: 300, y: 400 },
};

const Dashboard: React.FC<DashboardProps> = ({ customers: allCustomers, orders = [] }) => {
    const { t } = useLanguage();

    // Filter out Agency Partners from dashboard statistics entirely
    const customers = useMemo(() => allCustomers.filter(c => c.salesChannel !== 'Agency Factor'), [allCustomers]);

    // --- Data Calculations ---

    // 1. KPI Stats
    const activeCount = customers.filter(c => c.status === CustomerStatus.Active).length;
    const prospectCount = customers.filter(c => c.status === CustomerStatus.Prospect).length;
    const totalRevenue = orders.reduce((acc, curr) => acc + (curr.totalPrice || 0), 0);

    // 2. City Distribution (Ranking & Map)
    const cityStats = useMemo(() => {
        const counts: Record<string, number> = {};
        customers.forEach(c => {
            // Try to match specific cities first, then fallbacks
            let key = 'Other';
            if (c.city) key = c.city;
            else if (c.addresses && c.addresses.length > 0) {
                // Simple heuristic to extract city from address string
                const addr = c.addresses[0].address;
                for (const city of Object.keys(CITY_COORDINATES)) {
                    if (addr.includes(city)) {
                        key = city;
                        break;
                    }
                }
            }
            counts[key] = (counts[key] || 0) + 1;
        });

        const sorted = Object.entries(counts)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value);

        return sorted;
    }, [customers]);

    // 3. Dun Payment (Outstanding)
    const dunStats = useMemo(() => {
        let totalReceivable = 0;
        let totalReceived = 0;
        let outstandingCount = 0;

        orders.forEach(o => {
            totalReceivable += (o.totalPrice || 0);
            totalReceived += (o.receivedPayment || 0);
            if ((o.totalPrice || 0) > (o.receivedPayment || 0)) {
                outstandingCount++;
            }
        });

        const outstandingAmount = Math.max(0, totalReceivable - totalReceived);

        const pieData = [
            { name: 'Received', value: totalReceived, color: '#10b981' }, // emerald-500
            { name: 'Outstanding', value: outstandingAmount, color: '#ef4444' } // red-500
        ];

        return { totalReceivable, totalReceived, outstandingAmount, outstandingCount, pieData };
    }, [orders]);

    // 4. Trend Data (Real data from orders)
    const trendData = useMemo(() => {
        // Get the last 12 months
        const now = new Date();
        const monthsData: { [key: string]: { revenue: number; month: string; year: number } } = {};

        // Initialize last 12 months with zero revenue
        for (let i = 11; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            monthsData[monthKey] = {
                revenue: 0,
                month: monthNames[date.getMonth()],
                year: date.getFullYear()
            };
        }

        // Aggregate orders by month based on startDate
        orders.forEach(order => {
            if (order.startDate && order.totalPrice) {
                const orderDate = new Date(order.startDate);
                const monthKey = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, '0')}`;

                if (monthsData[monthKey]) {
                    monthsData[monthKey].revenue += order.totalPrice;
                }
            }
        });

        // Convert to array format for chart
        const chartData = Object.keys(monthsData)
            .sort()
            .map(key => {
                const data = monthsData[key];
                return {
                    name: data.month,
                    revenue: Math.round(data.revenue),
                    // Target is set to 85% of actual revenue as a baseline
                    target: Math.round(data.revenue * 0.85)
                };
            });

        return chartData;
    }, [orders]);

    return (
        <div className="space-y-6 animate-fade-in pb-8">
            <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                    <LayoutDashboard className="text-indigo-600" size={24} />
                    {t('dashboard.title')}
                </h2>
                <span className="text-sm text-gray-500 bg-white px-3 py-1 rounded-full border border-gray-200 shadow-sm">
                    Last updated: {new Date().toLocaleDateString()}
                </span>
            </div>

            {/* Row 1: KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
                    <div>
                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">{t('dashboard.totalRevenue')}</p>
                        <p className="text-2xl font-bold text-gray-800 mt-1">¥{formatCurrency(totalRevenue)}</p>
                    </div>
                    <div className="p-3 bg-blue-50 rounded-xl text-blue-600">
                        <span className="font-bold text-xl">¥</span>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
                    <div>
                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">{t('dashboard.activeClients')}</p>
                        <p className="text-2xl font-bold text-gray-800 mt-1">{activeCount}</p>
                    </div>
                    <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
                        <Users size={24} />
                    </div>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
                    <div>
                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">{t('dashboard.prospects')}</p>
                        <p className="text-2xl font-bold text-gray-800 mt-1">{prospectCount}</p>
                    </div>
                    <div className="p-3 bg-orange-50 rounded-xl text-orange-600">
                        <TrendingUp size={24} />
                    </div>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
                    <div>
                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Outstanding Payment</p>
                        <p className="text-2xl font-bold text-red-600 mt-1">¥{formatCurrency(dunStats.outstandingAmount)}</p>
                    </div>
                    <div className="p-3 bg-red-50 rounded-xl text-red-600">
                        <AlertCircle size={24} />
                    </div>
                </div>
            </div>

            {/* Row 2: Revenue Trend (Full Width) */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className="text-lg font-bold text-gray-800">{t('dashboard.revenueTrend')}</h3>
                        <p className="text-sm text-gray-500">Comparing actual revenue vs targets over the last 12 months</p>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                            <span className="w-3 h-3 rounded-full bg-blue-500"></span> Revenue
                        </div>
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                            <span className="w-3 h-3 rounded-full bg-blue-100 border border-blue-200"></span> Target
                        </div>
                    </div>
                </div>
                <div className="h-80 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <defs>
                                <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 12 }} dy={10} />
                            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 12 }} tickFormatter={(val) => `¥${val / 1000}k`} />
                            <Tooltip
                                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
                                formatter={(value: number) => [`¥${formatCurrency(value)}`, '']}
                            />
                            <Area type="monotone" dataKey="target" stroke="#e5e7eb" strokeWidth={2} fill="transparent" strokeDasharray="5 5" />
                            <Area type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorRevenue)" />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Row 3: Geo Distribution & Dun Payment */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Col 1: China Map & City Ranking (2/3 Width) */}
                <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col">
                    <div className="mb-6">
                        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <MapPin className="text-blue-600" size={20} />
                            Strategic Geography
                        </h3>
                        <p className="text-sm text-gray-500">Customer distribution across key economic regions in China.</p>
                    </div>

                    <div className="flex flex-col md:flex-row gap-8 flex-1">
                        {/* Visual Map Placeholder */}
                        <div className="flex-1 relative min-h-[300px] bg-slate-50 rounded-xl border border-slate-100 overflow-hidden flex items-center justify-center p-4">
                            {/* Simplified China SVG Outline */}
                            <svg viewBox="0 0 1000 800" className="w-full h-full opacity-30 hover:opacity-40 transition-opacity">
                                <path d={CHINA_GEO_PATH} fill="#94a3b8" />
                                <path d={CHINA_PATHS.taiwan} fill="#94a3b8" />
                                <path d={CHINA_PATHS.hainan} fill="#94a3b8" />
                                <path d={CHINA_PATHS.nineDash} stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 2" fill="none" />
                            </svg>

                            {/* Plotting Cities */}
                            {cityStats.map((city) => {
                                const coords = CITY_COORDINATES[city.name] || CITY_COORDINATES['Other'];
                                if (!coords && city.name !== 'Other') return null;

                                // If coordinates exist, plot a dot
                                if (coords) {
                                    return (
                                        <div
                                            key={city.name}
                                            className="absolute transform -translate-x-1/2 -translate-y-1/2 group cursor-pointer"
                                            style={{ left: `${coords.x / 10}%`, top: `${coords.y / 8}%` }}
                                        >
                                            <div className="relative">
                                                <div className="w-3 h-3 bg-blue-500 rounded-full shadow-lg shadow-blue-500/50 animate-pulse"></div>
                                                {/* Tooltip on Hover */}
                                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10 pointer-events-none">
                                                    {city.name}: {city.value}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })}
                            <div className="absolute bottom-4 right-4 text-xs text-gray-400 font-mono">CN-Distribution</div>
                        </div>

                        {/* City Ranking List */}
                        <div className="w-full md:w-64 flex flex-col">
                            <h4 className="text-sm font-semibold text-gray-700 mb-4 uppercase tracking-wider">Top Cities</h4>
                            <div className="flex-1 space-y-3 overflow-y-auto max-h-[300px] pr-2 custom-scrollbar">
                                {cityStats.slice(0, 8).map((city, idx) => (
                                    <div key={city.name} className="flex items-center justify-between group">
                                        <div className="flex items-center gap-3">
                                            <span className={`flex items-center justify-center w-6 h-6 rounded text-xs font-bold ${idx < 3 ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                                                {idx + 1}
                                            </span>
                                            <span className="text-sm font-medium text-gray-700">{city.name}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-blue-500 rounded-full"
                                                    style={{ width: `${(city.value / (cityStats[0]?.value || 1)) * 100}%` }}
                                                ></div>
                                            </div>
                                            <span className="text-xs font-bold text-gray-600">{city.value}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Col 2: Dun Payment & Collections (1/3 Width) */}
                <div className="lg:col-span-1 bg-white rounded-xl shadow-sm border border-gray-100 p-6 flex flex-col">
                    <div className="mb-4">
                        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <Wallet className="text-red-500" size={20} />
                            Collections
                        </h3>
                        <p className="text-sm text-gray-500">Payment recovery status.</p>
                    </div>

                    <div className="flex-1 flex flex-col justify-center items-center relative min-h-[200px] w-full min-w-0">
                        <ResponsiveContainer width="100%" height={220}>
                            <PieChart>
                                <Pie
                                    data={dunStats.pieData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={80}
                                    paddingAngle={5}
                                    dataKey="value"
                                    stroke="none"
                                >
                                    {dunStats.pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <Tooltip formatter={(val) => `¥${formatCurrency(val as number)}`} />
                            </PieChart>
                        </ResponsiveContainer>
                        {/* Center Text */}
                        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center">
                            <p className="text-xs text-gray-400 font-medium">Outstanding</p>
                            <p className="text-lg font-bold text-red-600">{(dunStats.outstandingAmount / (dunStats.totalReceivable || 1) * 100).toFixed(1)}%</p>
                        </div>
                    </div>

                    <div className="mt-4 space-y-4">
                        <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg border border-red-100">
                            <div className="flex items-center gap-2">
                                <AlertCircle size={16} className="text-red-500" />
                                <span className="text-sm font-medium text-red-700">Pending Orders</span>
                            </div>
                            <span className="text-lg font-bold text-red-700">{dunStats.outstandingCount}</span>
                        </div>

                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Total Contract Value</span>
                            <span className="font-medium text-gray-800">¥{formatCurrency(dunStats.totalReceivable)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Total Received</span>
                            <span className="font-medium text-green-600">¥{formatCurrency(dunStats.totalReceived)}</span>
                        </div>

                        <div className="pt-2 border-t border-gray-100">
                            <h5 className="text-xs font-semibold text-gray-400 uppercase mb-2">High Value Pending</h5>
                            <div className="space-y-2">
                                {orders
                                    .filter(o => (o.totalPrice || 0) - (o.receivedPayment || 0) > 0)
                                    .sort((a, b) => ((b.totalPrice || 0) - (b.receivedPayment || 0)) - ((a.totalPrice || 0) - (a.receivedPayment || 0)))
                                    .slice(0, 3)
                                    .map(order => (
                                        <div key={order.id} className="flex justify-between items-center text-sm">
                                            <div className="flex items-center gap-2 truncate max-w-[120px]">
                                                <Building2 size={12} className="text-gray-400" />
                                                <span className="truncate text-gray-700" title={order.companyName}>{order.companyName}</span>
                                            </div>
                                            <span className="text-red-600 font-mono text-xs">¥{formatCurrency((order.totalPrice || 0) - (order.receivedPayment || 0))}</span>
                                        </div>
                                    ))
                                }
                            </div>
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
};

export default Dashboard;
