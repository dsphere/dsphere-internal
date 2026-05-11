/**
 * 工作日 / 法定节假日判断服务
 * 供飞书自动化推送（PRD 055/056/057）的定时任务使用。
 *
 * 判断优先级：
 *   1. work_calendar_exceptions 表（手动配置的例外，如调休上班 / 法定节假日）
 *   2. 默认周一至周五为工作日
 *
 * 提供在线同步能力：从 https://api.apihubs.cn/holiday/get 拉取
 * 法定节假日与调休数据并写入 work_calendar_exceptions 表。
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-holiday');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

const APIHUBS_HOLIDAY_URL = 'https://api.apihubs.cn/holiday/get';
const DEFAULT_TIMEZONE = 'Asia/Shanghai';

/**
 * 获取指定日期在 Asia/Shanghai 时区的 Date 对象（零时化）
 */
function toShanghaiDate(date = new Date()) {
    const str = date.toLocaleDateString('en-CA', { timeZone: DEFAULT_TIMEZONE });
    return new Date(str + 'T00:00:00');
}

/**
 * 格式化日期为 YYYY-MM-DD
 */
export function formatDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * 判断指定日期是否为工作日
 * @param {Date} [date] 默认当前时间（按上海时区取日期）
 * @returns {Promise<boolean>}
 */
export async function isWorkday(date = new Date(), tenantId = null) {
    const shanghaiDate = toShanghaiDate(date);
    const dateStr = formatDate(shanghaiDate);

    try {
        const exception = await prisma.work_calendar_exceptions.findUnique({
            where: {
                calendar_date: new Date(dateStr),
                ...(tenantId ? { tenant_id: tenantId } : {}),
            },
        });

        if (exception) {
            return exception.is_workday;
        }
    } catch (err) {
        logger.warn('[HOLIDAY] work_calendar_exceptions 查询失败，回退到星期判断', err?.message);
    }

    const weekday = shanghaiDate.getDay();
    return weekday >= 1 && weekday <= 5;
}

/**
 * 计算两个日期之间的工作日数（不含起始日，含结束日）
 * @param {Date} fromDate 起始日期
 * @param {Date} toDate 结束日期
 * @returns {Promise<number>}
 */
export async function countWorkdaysBetween(fromDate, toDate) {
    const from = toShanghaiDate(fromDate);
    const to = toShanghaiDate(toDate);
    let count = 0;
    const cursor = new Date(from);
    cursor.setDate(cursor.getDate() + 1);

    while (cursor <= to) {
        if (await isWorkday(cursor)) {
            count++;
        }
        cursor.setDate(cursor.getDate() + 1);
    }
    return count;
}

/**
 * 计算从 startDate 起第 N 个工作日的日期（不含 startDate 当天）
 * @param {Date} startDate 起始日期
 * @param {number} n 第几个工作日
 * @returns {Promise<Date>}
 */
export async function nthWorkdayAfter(startDate, n) {
    const cursor = toShanghaiDate(startDate);
    let found = 0;
    while (found < n) {
        cursor.setDate(cursor.getDate() + 1);
        if (await isWorkday(cursor)) {
            found++;
        }
    }
    return cursor;
}

/**
 * 从 endDate 时刻起向过去连续回退 n 个工作日后的同一时刻（PRD 055 v1.1 §3.2.2：T−2W / T−4W）。
 * 保留 endDate 的时分秒；仅日历日按工作日规则回退。
 * @param {Date} endDate 一般为「本次通知时刻 T」
 * @param {number} n 工作日个数（如 2 或 4）
 * @returns {Promise<Date>}
 */
export async function nthWorkdayBefore(endDate, n) {
    const cursor = new Date(endDate.getTime());
    let found = 0;
    while (found < n) {
        cursor.setDate(cursor.getDate() - 1);
        if (await isWorkday(cursor)) {
            found++;
        }
    }
    return cursor;
}

/**
 * 计算当天是从 startDate 起第几个工作日（不含 startDate 当天，当天算 Day 0）
 * @param {Date} startDate 起始日期（如迭代进入进行中的时刻）
 * @param {Date} [today] 默认今天
 * @returns {Promise<number>} 工作日序号（1-based）
 */
export async function workdayIndexSince(startDate, today = new Date()) {
    return countWorkdaysBetween(startDate, today);
}

/**
 * 从 apihubs.cn 拉取指定月份的法定节假日并同步到 work_calendar_exceptions 表。
 * API 返回 workday=1 为工作日, workday=2 为非工作日;
 * holiday>10 表示有特殊节假日标记。
 *
 * @param {number} year 年份，如 2026
 * @param {number} month 月份，1-12
 * @returns {Promise<{ synced: number, errors: number }>}
 */
export async function syncHolidaysFromApi(year, month) {
    const monthStr = `${year}${String(month).padStart(2, '0')}`;
    const url = `${APIHUBS_HOLIDAY_URL}?month=${monthStr}&cn=1&size=31`;

    logger.info(`[HOLIDAY] 开始同步 ${monthStr} 节假日数据`);

    let data;
    try {
        const resp = await fetch(url);
        if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
        }
        data = await resp.json();
    } catch (err) {
        logger.error(`[HOLIDAY] API 请求失败: ${url}`, err);
        throw err;
    }

    if (data?.code !== 0 || !data?.data?.list) {
        logger.error('[HOLIDAY] API 返回异常', data);
        throw new Error(`apihubs API 返回异常: code=${data?.code}, msg=${data?.msg}`);
    }

    let synced = 0;
    let errors = 0;

    for (const item of data.data.list) {
        const dateNum = item.date;
        const dateStr = `${String(dateNum).slice(0, 4)}-${String(dateNum).slice(4, 6)}-${String(dateNum).slice(6, 8)}`;
        const weekday = item.week;
        const isWeekend = item.weekend === 1;
        const apiWorkday = item.workday === 1;
        const defaultWorkday = weekday >= 1 && weekday <= 5;

        const isException = apiWorkday !== defaultWorkday;
        const isHoliday = item.holiday > 10;

        if (!isException && !isHoliday) {
            continue;
        }

        let label = null;
        if (isHoliday && !apiWorkday) {
            label = '法定节假日';
        } else if (isWeekend && apiWorkday) {
            label = '调休上班';
        } else if (!apiWorkday && defaultWorkday) {
            label = '节假日';
        }

        try {
            await prisma.work_calendar_exceptions.upsert({
                where: { calendar_date: new Date(dateStr) },
                update: {
                    is_workday: apiWorkday,
                    label,
                    updated_at: new Date(),
                },
                create: {
                    calendar_date: new Date(dateStr),
                    is_workday: apiWorkday,
                    label,
                },
            });
            synced++;
        } catch (err) {
            logger.error(`[HOLIDAY] 写入 ${dateStr} 失败`, err);
            errors++;
        }
    }

    logger.info(`[HOLIDAY] ${monthStr} 同步完成: synced=${synced}, errors=${errors}`);
    return { synced, errors };
}

/**
 * 同步未来 N 个月的节假日数据（批量）
 * @param {number} [months=3] 同步未来几个月
 * @returns {Promise<{ total: { synced: number, errors: number } }>}
 */
export async function syncUpcomingHolidays(months = 3) {
    const now = new Date();
    const shanghaiNow = toShanghaiDate(now);
    let totalSynced = 0;
    let totalErrors = 0;

    for (let i = 0; i < months; i++) {
        const target = new Date(shanghaiNow);
        target.setMonth(target.getMonth() + i);
        const y = target.getFullYear();
        const m = target.getMonth() + 1;

        try {
            const result = await syncHolidaysFromApi(y, m);
            totalSynced += result.synced;
            totalErrors += result.errors;
        } catch (err) {
            logger.error(`[HOLIDAY] 同步 ${y}-${m} 失败，跳过`, err);
            totalErrors++;
        }
    }

    return { total: { synced: totalSynced, errors: totalErrors } };
}

/**
 * 获取指定日期范围的工作日历例外列表
 * @param {Date} from 开始日期
 * @param {Date} to 结束日期
 * @returns {Promise<Array>}
 */
export async function getExceptions(from, to, tenantId = null) {
    return prisma.work_calendar_exceptions.findMany({
        where: {
            calendar_date: {
                gte: new Date(formatDate(from)),
                lte: new Date(formatDate(to)),
            },
            ...(tenantId ? { tenant_id: tenantId } : {}),
        },
        orderBy: { calendar_date: 'asc' },
    });
}

export default {
    isWorkday,
    countWorkdaysBetween,
    nthWorkdayAfter,
    nthWorkdayBefore,
    workdayIndexSince,
    syncHolidaysFromApi,
    syncUpcomingHolidays,
    getExceptions,
    formatDate,
};
