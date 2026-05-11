import * as brainstormService from './brainstorm.service.js';

export const getIdeas = async (req, res, _next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const ideas = await brainstormService.getIdeas(tenantId);
        res.json(ideas);
    } catch (error) {
        console.error('Error fetching ideas:', error);
        res.status(500).json({ error: 'Failed to fetch ideas' });
    }
};

export const createIdea = async (req, res, _next) => {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;

        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body is required' });
        }

        const data = {
            ...req.body,
            author_id: userId ? parseInt(userId) : null,
            author_name: userName || 'Anonymous'
        };

        const idea = await brainstormService.createIdea(data, tenantId);
        res.status(201).json(idea);
    } catch (error) {
        console.error('Error creating idea:', error);
        res.status(500).json({ error: 'Failed to create idea' });
    }
};

export const updateIdea = async (req, res, _next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        if (!id) {
            return res.status(400).json({ error: 'Idea ID is required' });
        }
        const updated = await brainstormService.updateIdea(id, req.body, userId ? parseInt(userId) : null);
        res.json(updated);
    } catch (error) {
        console.error('Error updating idea:', error);
        res.status(500).json({ error: 'Failed to update idea' });
    }
};

export const voteIdea = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];

        if (!userId) {
            return res.status(401).json({ error: 'User ID required for voting' });
        }

        const result = await brainstormService.voteIdea(id, parseInt(userId));
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const deleteIdea = async (req, res, _next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];

        if (!id) {
            return res.status(400).json({ error: 'Idea ID is required' });
        }

        await brainstormService.deleteIdea(id, userId ? parseInt(userId) : null);
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting idea:', error);
        res.status(500).json({ error: 'Failed to delete idea' });
    }
};
