import pool from '../../db.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "get_audit_logs",
            description: "Retrieve system audit logs for reporting and security analysis.",
            parameters: {
                type: "object",
                properties: {
                    limit: {
                        type: "integer",
                        description: "Number of logs to retrieve. Default 20. Max 100.",
                    },
                    user_id: {
                        type: "string",
                        description: "Filter by User ID.",
                    },
                    action: {
                        type: "string",
                        description: "Filter by action type (e.g., 'Login', 'Update', 'Delete').",
                    },
                    entity_type: {
                        type: "string",
                        description: "Filter by entity type (e.g., 'Customer', 'Order', 'User').",
                    },
                },
            },
        },
    },
];

export const handlers = {
    get_audit_logs: async (args, context = {}) => {
        try {
            const limit = Math.min(args.limit || 20, 100);
            const { user_id, action, entity_type } = args;

            // Tenant must be provided by caller; fail if missing
            const tenantId = context?.tenantId;
            if (!tenantId) {
                return { success: false, error: 'Tenant context is required for audit logs' };
            }

            let sql = `SELECT id, user_name, action, entity_type, entity_id, details, created_at, ip_address FROM audit_logs WHERE tenant_id <=> ?`;
            const params = [tenantId];

            if (user_id) {
                sql += ` AND user_id = ?`;
                params.push(user_id);
            }
            if (action) {
                sql += ` AND action = ?`;
                params.push(action);
            }
            if (entity_type) {
                sql += ` AND entity_type = ?`;
                params.push(entity_type);
            }

            sql += ` ORDER BY created_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, count: rows.length, logs: rows };
        } catch (error) {
            console.error('Tool Execution Error (get_audit_logs):', error);
            return { success: false, error: error.message };
        }
    },
};
