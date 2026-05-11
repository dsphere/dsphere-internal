/**
 * AI 周报时间窗（PRD 055 v1.2 §4.1）
 * 自然周：上周六 00:00 ～ 本周五 23:59:59（Asia/Shanghai）。
 * 指令触发时统计结束时刻取 min(anchor, 本周五 23:59:59)。
 */

const TZ = 'Asia/Shanghai';

/** @param {Date} [date] */
export function shanghaiCalendarYmd(date = new Date()) {
    return date.toLocaleDateString('en-CA', { timeZone: TZ });
}

/** 周日=0 … 周六=6（按上海日历日） */
export function getShanghaiWeekdaySun0(date = new Date()) {
    const w = date.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' });
    const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return map[w];
}

/**
 * @param {string} ymd YYYY-MM-DD（上海日历）
 * @param {number} deltaDays
 */
export function addCalendarDaysShanghai(ymd, deltaDays) {
    const t = new Date(`${ymd}T12:00:00+08:00`);
    t.setTime(t.getTime() + deltaDays * 86400000);
    return t.toLocaleDateString('en-CA', { timeZone: TZ });
}

/**
 * 含 anchor 的「总结周」的周五（上海日期 YYYY-MM-DD）
 * 周一至周五：当周周五；周六：前一天周五；周日：前两天周五。
 */
export function fridayYmdOfReportWeek(anchor = new Date()) {
    const ymd = shanghaiCalendarYmd(anchor);
    const w = getShanghaiWeekdaySun0(anchor);
    if (w >= 1 && w <= 5) {
        return addCalendarDaysShanghai(ymd, 5 - w);
    }
    if (w === 6) {
        return addCalendarDaysShanghai(ymd, -1);
    }
    return addCalendarDaysShanghai(ymd, -2);
}

/** 该周窗口起始周六（上海日期） */
export function saturdayYmdBeforeFriday(fridayYmd) {
    return addCalendarDaysShanghai(fridayYmd, -6);
}

export function ymdAtShanghaiStart(ymd) {
    return new Date(`${ymd}T00:00:00.000+08:00`);
}

export function ymdAtShanghaiEndOfDay(ymd) {
    return new Date(`${ymd}T23:59:59.999+08:00`);
}

/**
 * @param {Date} [anchor]
 * @returns {{ fridayYmd: string, saturdayYmd: string, windowStart: Date, windowEndOfficial: Date, windowEndEffective: Date }}
 */
/** 当前 instant 在上海日历是否为周五 */
export function isFridayShanghai(date = new Date()) {
    return date.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' }) === 'Fri';
}

export function getProjectWeeklyReportWindow(anchor = new Date()) {
    const fridayYmd = fridayYmdOfReportWeek(anchor);
    const saturdayYmd = saturdayYmdBeforeFriday(fridayYmd);
    const windowStart = ymdAtShanghaiStart(saturdayYmd);
    const windowEndOfficial = ymdAtShanghaiEndOfDay(fridayYmd);
    const windowEndEffective = anchor.getTime() < windowEndOfficial.getTime() ? anchor : windowEndOfficial;
    return {
        fridayYmd,
        saturdayYmd,
        windowStart,
        windowEndOfficial,
        windowEndEffective,
    };
}
