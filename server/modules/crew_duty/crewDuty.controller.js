import * as crewDutyService from './crewDuty.service.js';

export const getCrewDuty = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        if (!startDate || !endDate) {
            return res.status(400).json({ error: 'startDate and endDate are required' });
        }
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const items = await crewDutyService.getByDateRange(startDate, endDate, tenantId);
        res.json({ items });
    } catch (error) {
        console.error('Error fetching crew duty:', error);
        res.status(500).json({ error: 'Failed to fetch crew duty' });
    }
};

export const createCrewDuty = async (req, res) => {
    try {
        const { date, memberId, type } = req.body;
        if (!date || !memberId || !type) {
            return res.status(400).json({ error: 'date, memberId, and type are required' });
        }
        if (!['duty', 'day_off'].includes(type)) {
            return res.status(400).json({ error: 'type must be "duty" or "day_off"' });
        }
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const item = await crewDutyService.create({ date, memberId: Number(memberId), type }, tenantId);
        res.status(201).json(item);
    } catch (error) {
        if (error.code === 'P2002') {
            return res.status(409).json({ error: 'This member already has a roster entry for this date' });
        }
        console.error('Error creating crew duty:', error);
        res.status(500).json({ error: 'Failed to create crew duty' });
    }
};

export const batchCreateCrewDuty = async (req, res) => {
    try {
        const { memberIds, startDate, endDate, type } = req.body;
        if (!Array.isArray(memberIds) || memberIds.length === 0) {
            return res.status(400).json({ error: 'memberIds must be a non-empty array' });
        }
        if (!startDate || !endDate) {
            return res.status(400).json({ error: 'startDate and endDate are required' });
        }
        if (!type || !['duty', 'day_off'].includes(type)) {
            return res.status(400).json({ error: 'type must be "duty" or "day_off"' });
        }
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await crewDutyService.batchCreate(
            memberIds.map(Number),
            startDate,
            endDate,
            type,
            tenantId
        );
        res.status(201).json(result);
    } catch (error) {
        console.error('Error batch creating crew duty:', error);
        res.status(500).json({ error: 'Failed to batch create crew duty' });
    }
};

export const deleteCrewDuty = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!id || isNaN(id)) {
            return res.status(400).json({ error: 'Valid id is required' });
        }
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        await crewDutyService.deleteById(id, tenantId);
        res.status(204).send();
    } catch (error) {
        if (error.code === 'P2025') {
            return res.status(404).json({ error: 'Crew duty entry not found' });
        }
        console.error('Error deleting crew duty:', error);
        res.status(500).json({ error: 'Failed to delete crew duty' });
    }
};
