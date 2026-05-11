/**
 * feishu.project-weekly-ai.window 单元测试
 */

import { jest } from '@jest/globals';
import {
    addCalendarDaysShanghai,
    fridayYmdOfReportWeek,
    getProjectWeeklyReportWindow,
    saturdayYmdBeforeFriday,
    shanghaiCalendarYmd,
} from './feishu.project-weekly-ai.window.js';

jest.mock('../../../config/index.js');

describe('feishu.project-weekly-ai.window', () => {
    it('Wednesday anchor yields Friday and Saturday of same report week', () => {
        const anchor = new Date('2026-04-08T15:00:00+08:00');
        expect(shanghaiCalendarYmd(anchor)).toBe('2026-04-08');
        expect(fridayYmdOfReportWeek(anchor)).toBe('2026-04-10');
        expect(saturdayYmdBeforeFriday('2026-04-10')).toBe('2026-04-04');
    });

    it('Saturday anchor maps to previous Friday', () => {
        const anchor = new Date('2026-04-11T10:00:00+08:00');
        expect(fridayYmdOfReportWeek(anchor)).toBe('2026-04-10');
    });

    it('Sunday anchor maps to previous Friday', () => {
        const anchor = new Date('2026-04-12T12:00:00+08:00');
        expect(fridayYmdOfReportWeek(anchor)).toBe('2026-04-10');
    });

    it('getProjectWeeklyReportWindow caps effective end at anchor before Friday EOD', () => {
        const anchor = new Date('2026-04-08T15:00:00+08:00');
        const w = getProjectWeeklyReportWindow(anchor);
        expect(w.windowEndEffective.getTime()).toBe(anchor.getTime());
        expect(w.windowEndOfficial.getTime()).toBeGreaterThan(anchor.getTime());
    });

    it('addCalendarDaysShanghai crosses month boundary', () => {
        expect(addCalendarDaysShanghai('2026-03-30', 5)).toBe('2026-04-04');
    });
});
