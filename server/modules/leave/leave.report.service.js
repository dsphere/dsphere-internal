/**
 * leave.report.service.js
 * 假勤模块 Excel 导出报表
 *
 * 职责：
 * - 余额报表导出（exportBalanceReport）
 * - 使用明细报表导出（exportUsageReport）
 */

import XLSX from 'xlsx';
import * as leaveRepository from './leave.repository.js';
import { requireTenantId } from '../../utils/tenantScope.js';

// ============================================================
// 余额报表
// ============================================================

export const exportBalanceReport = async ({ userId, leaveTypeId }) => {
    const balances = await leaveRepository.getLeaveBalances({
        userId,
        leaveTypeId,
        page: 1,
        limit: 100000
    });

    const data = balances.items.map((item) => ({
        员工ID: item.user_id,
        员工姓名: item.user?.name || '',
        员工邮箱: item.user?.email || '',
        假期类型: item.leave_type?.name || '',
        总额度: Number(item.total_amount),
        已使用: Number(item.used_amount || 0),
        已冻结: Number(item.frozen_amount || 0),
        可用额度:
            Number(item.total_amount) -
            Number(item.used_amount || 0) -
            Number(item.frozen_amount || 0),
        生效日期: item.valid_from ? new Date(item.valid_from).toLocaleDateString() : '',
        过期日期: item.valid_to ? new Date(item.valid_to).toLocaleDateString() : '',
        发放类型: item.issue_type
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Leave Balances');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};

// ============================================================
// 使用明细报表
// ============================================================

export const exportUsageReport = async ({ tenantId, year, month, userId, leaveTypeId }) => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const tid = requireTenantId(tenantId, 'exportUsageReport');

    let where = { tenant_id: tid };
    if (userId) where.user_id = Number(userId);
    if (leaveTypeId) where.leave_type_id = leaveTypeId;

    if (year) {
        const start = new Date(year, 0, 1);
        const end = new Date(year, 11, 31, 23, 59, 59);
        where.start_time = { gte: start, lte: end };
    }

    if (month && year) {
        const start = new Date(year, month - 1, 1);
        const end = new Date(year, month, 0, 23, 59, 59);
        where.start_time = { gte: start, lte: end };
    }

    const requests = await prisma.leave_requests.findMany({
        where,
        include: {
            user: { select: { id: true, name: true, email: true } },
            leave_type: true
        },
        orderBy: { created_at: 'desc' }
    });

    const data = requests.map((req) => ({
        申请ID: req.id,
        员工ID: req.user_id,
        员工姓名: req.user?.name || '',
        员工邮箱: req.user?.email || '',
        假期类型: req.leave_type?.name || '',
        开始时间: new Date(req.start_time).toLocaleString(),
        结束时间: new Date(req.end_time).toLocaleString(),
        '时长(小时)': Number(req.duration_hours),
        状态: req.status,
        请假原因: req.reason || '',
        创建时间: new Date(req.created_at).toLocaleString()
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Leave Usage');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
};
