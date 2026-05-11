import {
    exportHrmEmployeeProfiles,
    importHrmEmployeeProfiles,
    parseHrmEmployeeExcel
} from './hrm.service.js';
import { withHrmContext } from './hrm.controller.shared.js';

export const exportEmployeeProfiles = withHrmContext(
    async ({ ctx, req, res }) => {
        const buffer = await exportHrmEmployeeProfiles(ctx, req.query || {});
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=employee_profiles.xlsx');
        res.send(buffer);
    },
    'Failed to export employee profiles'
);

export const parseEmployeeExcel = withHrmContext(
    async ({ ctx, req, res }) => {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }
        return parseHrmEmployeeExcel(ctx, req.file.buffer);
    },
    'Failed to parse employee Excel file'
);

export const importEmployeeProfiles = withHrmContext(
    async ({ ctx, req, res }) => {
        const { employees } = req.body || {};
        if (!Array.isArray(employees)) {
            return res.status(400).json({ error: 'Invalid input: employees must be an array' });
        }
        return importHrmEmployeeProfiles(ctx, employees);
    },
    'Failed to import employee profiles'
);
