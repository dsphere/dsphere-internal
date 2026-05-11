import codeBranchService from './codeBranch.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

class CodeBranchController {
    async getAll(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { repo_type, search, status, page, limit } = req.query;
            const result = await codeBranchService.getAll({
                repoType: repo_type,
                search,
                status,
                page: page ? parseInt(page) : 1,
                limit: limit ? parseInt(limit) : 20,
                tenantId,
                filterTenantId: tenantId
            });
            res.json(result);
        } catch (error) {
            console.error('Error fetching code branches:', error);
            res.status(500).json({ error: 'Failed to fetch code branches' });
        }
    }

    /**
     * GET /active?repo_type=Frontend
     * Returns all Active branches, optionally filtered by repo_type.
     */
    async getActive(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { repo_type } = req.query;
            const data = await codeBranchService.getActiveByRepoType(repo_type, tenantId);
            res.json(data);
        } catch (error) {
            console.error('Error fetching active branches:', error);
            res.status(500).json({ error: 'Failed to fetch active branches' });
        }
    }

    async getById(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await codeBranchService.getById(req.params.id, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Code branch not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error fetching code branch:', error);
            res.status(500).json({ error: 'Failed to fetch code branch' });
        }
    }

    async create(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { repo_type, repo_name, branch_name } = req.body;

            if (!repo_type || !repo_name || !branch_name) {
                return res.status(400).json({ error: 'repo_type, repo_name, and branch_name are required' });
            }

            const item = await codeBranchService.create({
                ...req.body,
                created_by: userId,
                tenant_id: tenantId
            });
            res.status(201).json(item);
        } catch (error) {
            console.error('Error creating code branch:', error);
            res.status(500).json({ error: 'Failed to create code branch' });
        }
    }

    async update(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await codeBranchService.update(req.params.id, req.body, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Code branch not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error updating code branch:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Code branch not found' });
            }
            res.status(500).json({ error: 'Failed to update code branch' });
        }
    }

    async delete(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            await codeBranchService.delete(req.params.id, tenantId);
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting code branch:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Code branch not found' });
            }
            res.status(500).json({ error: 'Failed to delete code branch' });
        }
    }
}

export default new CodeBranchController();
