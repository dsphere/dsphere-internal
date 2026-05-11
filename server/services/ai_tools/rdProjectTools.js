import pool from '../../db.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "list_rd_projects",
            description: "List R&D projects. Use this to get an overview of ongoing development projects, their status, and priority.",
            parameters: {
                type: "object",
                properties: {
                    limit: {
                        type: "integer",
                        description: "Number of projects to return. Default 20.",
                    },
                    status: {
                        type: "string",
                        description: "Filter by status (e.g., 'Planning', 'In Progress', 'Testing', 'Completed').",
                    },
                },
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_rd_project_details",
            description: "Get detailed information about a specific R&D project, including description, team members, and dates.",
            parameters: {
                type: "object",
                properties: {
                    project_id: {
                        type: "string",
                        description: "The ID of the project to retrieve.",
                    },
                },
                required: ["project_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "list_rd_project_tasks",
            description: "List tasks belonging to a specific R&D project. Returns task titles, statuses, priorities, and assignees.",
            parameters: {
                type: "object",
                properties: {
                    project_id: {
                        type: "string",
                        description: "The ID of the project.",
                    },
                    status: {
                        type: "string",
                        description: "Filter by task status.",
                    },
                    limit: {
                        type: "integer",
                        description: "Limit number of tasks. Default 50.",
                    },
                },
                required: ["project_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_rd_task_details",
            description: "Get detailed information about a specific R&D task, including description, updates, and follow-ups.",
            parameters: {
                type: "object",
                properties: {
                    task_id: {
                        type: "string",
                        description: "The ID of the task.",
                    },
                },
                required: ["task_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "search_rd_tasks",
            description: "Search for R&D tasks across all projects by keyword.",
            parameters: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search keyword for task title or description.",
                    },
                    limit: {
                        type: "integer",
                        description: "Limit results. Default 20.",
                    },
                },
                required: ["query"],
            },
        },
    },
];

export const handlers = {
    list_rd_projects: async (args) => {
        try {
            const limit = Math.min(args.limit || 20, 100);
            const { status } = args;

            let sql = `
                SELECT 
                    p.id, p.name, p.status, p.priority, p.progress, 
                    p.start_date, p.target_date, 
                    u.name as team_lead_name,
                    (SELECT COUNT(*) FROM rd_tasks t WHERE t.project_id = p.id AND t.status NOT IN ('Closed', 'Rejected', 'Deployed', 'Online', 'Tested')) as unfinished_task_count
                FROM rd_projects p
                LEFT JOIN users u ON p.team_lead_id = u.id
                WHERE 1=1
            `;
            const params = [];

            if (status) {
                sql += ` AND p.status = ?`;
                params.push(status);
            }

            sql += ` ORDER BY p.updated_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, count: rows.length, projects: rows };
        } catch (error) {
            console.error('Tool Execution Error (list_rd_projects):', error);
            return { success: false, error: error.message };
        }
    },

    get_rd_project_details: async (args) => {
        try {
            const { project_id } = args;
            const [rows] = await pool.query(`
                SELECT 
                    p.*, 
                    u.name as team_lead_name,
                    u2.name as created_by_name
                FROM rd_projects p
                LEFT JOIN users u ON p.team_lead_id = u.id
                LEFT JOIN users u2 ON p.created_by = u2.id
                WHERE p.id = ?
            `, [project_id]);

            if (rows.length === 0) {
                return { success: false, error: 'Project not found' };
            }

            const project = rows[0];
            // Safe parse members and tags
            try {
                if (typeof project.members === 'string') project.members = JSON.parse(project.members);
                if (typeof project.tags === 'string') project.tags = JSON.parse(project.tags);
            } catch {
                // ignore parse errors
            }

            return { success: true, project };
        } catch (error) {
            console.error('Tool Execution Error (get_rd_project_details):', error);
            return { success: false, error: error.message };
        }
    },

    list_rd_project_tasks: async (args) => {
        try {
            const { project_id, status } = args;
            const limit = Math.min(args.limit || 50, 200);

            let sql = `
                SELECT 
                    t.id, t.title, t.status, t.priority, t.due_date, t.category,
                    u.name as assigned_to_name
                FROM rd_tasks t
                LEFT JOIN users u ON t.assigned_to = u.id
                WHERE t.project_id = ?
            `;
            const params = [project_id];

            if (status) {
                sql += ` AND t.status = ?`;
                params.push(status);
            }

            sql += ` ORDER BY t.created_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, count: rows.length, tasks: rows };
        } catch (error) {
            console.error('Tool Execution Error (list_rd_project_tasks):', error);
            return { success: false, error: error.message };
        }
    },

    get_rd_task_details: async (args) => {
        try {
            const { task_id } = args;

            // Get Task
            const [rows] = await pool.query(`
                SELECT 
                    t.*, 
                    u.name as assigned_to_name,
                    p.name as project_name
                FROM rd_tasks t
                LEFT JOIN users u ON t.assigned_to = u.id
                LEFT JOIN rd_projects p ON t.project_id = p.id
                WHERE t.id = ?
            `, [task_id]);

            if (rows.length === 0) {
                return { success: false, error: 'Task not found' };
            }

            const task = rows[0];

            // Get Follow-ups
            const [followUps] = await pool.query(`
                SELECT tf.content, tf.created_at, u.name as user_name
                FROM rd_task_followups tf
                LEFT JOIN users u ON tf.user_id = u.id
                WHERE tf.task_id = ?
                ORDER BY tf.created_at DESC
            `, [task_id]);

            // Parse Customer IDs to names if possible (simplified for AI)
            if (task.customer_ids) {
                try {
                    const ids = typeof task.customer_ids === 'string' ? JSON.parse(task.customer_ids) : task.customer_ids;
                    if (Array.isArray(ids) && ids.length > 0) {
                        const placeholders = ids.map(() => '?').join(',');
                        const [customers] = await pool.query(
                            `SELECT company_name FROM customers WHERE id IN (${placeholders})`,
                            ids
                        );
                        task.customer_names = customers.map(c => c.company_name);
                    }
                } catch {
                    // ignore
                }
            }

            return { success: true, task, follow_ups: followUps };
        } catch (error) {
            console.error('Tool Execution Error (get_rd_task_details):', error);
            return { success: false, error: error.message };
        }
    },

    search_rd_tasks: async (args) => {
        try {
            const { query } = args;
            const limit = Math.min(args.limit || 20, 50);

            if (!query) return { success: false, error: "Query is required" };

            const [rows] = await pool.query(`
                SELECT 
                    t.id, t.title, t.status, t.priority, 
                    p.name as project_name,
                    u.name as assigned_to_name
                FROM rd_tasks t
                JOIN rd_projects p ON t.project_id = p.id
                LEFT JOIN users u ON t.assigned_to = u.id
                WHERE t.title LIKE ? OR t.description LIKE ?
                ORDER BY t.created_at DESC
                LIMIT ?
            `, [`%${query}%`, `%${query}%`, limit]);

            return { success: true, count: rows.length, matches: rows };
        } catch (error) {
            console.error('Tool Execution Error (search_rd_tasks):', error);
            return { success: false, error: error.message };
        }
    }
};
