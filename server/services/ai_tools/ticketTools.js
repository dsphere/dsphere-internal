import pool from '../../db.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "create_ticket",
            description: "Create a customer support ticket. Use this when the user reports an issue or problem. The AI should identify the customer and parse the issue description from the user's input.",
            parameters: {
                type: "object",
                properties: {
                    customer_id: {
                        type: "integer",
                        description: "The ID of the customer who is experiencing the issue.",
                    },
                    title: {
                        type: "string",
                        description: "A brief, clear title summarizing the issue.",
                    },
                    description: {
                        type: "string",
                        description: "Detailed description of the issue or problem.",
                    },
                    priority: {
                        type: "string",
                        enum: ["Low", "Medium", "High", "Urgent"],
                        description: "Priority level of the ticket. Default is 'Medium'.",
                    },
                    category: {
                        type: "string",
                        description: "Category of the issue (e.g., Technical, Billing, Feature Request).",
                    },
                    assigned_to: {
                        type: "integer",
                        description: "User ID of the team member to assign this ticket to (optional).",
                    },
                },
                required: ["customer_id", "title", "description"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "list_tickets",
            description: "List recent customer support tickets. Use this to get an overview of tickets or check recent issues.",
            parameters: {
                type: "object",
                properties: {
                    limit: {
                        type: "integer",
                        description: "Number of tickets to return. Default 50, max 500. Set higher to retrieve all tickets for analysis.",
                    },
                    status: {
                        type: "string",
                        enum: ["Open", "In Progress", "Resolved", "Closed"],
                        description: "Filter by ticket status.",
                    },
                    priority: {
                        type: "string",
                        enum: ["Low", "Medium", "High", "Urgent"],
                        description: "Filter by priority level.",
                    },
                },
            },
        },
    },
    {
        type: "function",
        function: {
            name: "search_tickets",
            description: "Search for tickets by customer name, title, or description. Returns matching tickets with details.",
            parameters: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search query - can be customer name, issue description, or keywords.",
                    },
                    customer_id: {
                        type: "integer",
                        description: "Filter by specific customer ID.",
                    },
                    status: {
                        type: "string",
                        enum: ["Open", "In Progress", "Resolved", "Closed"],
                        description: "Filter by ticket status.",
                    },
                    limit: {
                        type: "integer",
                        description: "Number of tickets to return. Default 50, max 500.",
                    },
                },
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_ticket_details",
            description: "Get detailed information about a specific ticket including all fields and metadata.",
            parameters: {
                type: "object",
                properties: {
                    ticket_id: {
                        type: "integer",
                        description: "The ID of the ticket to retrieve.",
                    },
                },
                required: ["ticket_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_ticket_comments",
            description: "Get all progress updates and comments for a specific ticket. Use this to check the latest status updates.",
            parameters: {
                type: "object",
                properties: {
                    ticket_id: {
                        type: "integer",
                        description: "The ID of the ticket to get comments for.",
                    },
                },
                required: ["ticket_id"],
            },
        },
    },
];

export const handlers = {
    create_ticket: async (args) => {
        try {
            const {
                customer_id, title, description,
                priority = 'Medium', category, assigned_to
            } = args;

            const [result] = await pool.query(
                `INSERT INTO tickets (
                    customer_id, title, description, status, priority, category, assigned_to
                ) VALUES (?, ?, ?, 'Open', ?, ?, ?)`,
                [customer_id, title, description, priority, category, assigned_to || null]
            );

            return {
                success: true,
                message: `Ticket '${title}' created successfully for customer ID ${customer_id}.`,
                ticket_id: result.insertId
            };
        } catch (error) {
            console.error('Tool Execution Error (create_ticket):', error);
            return { success: false, error: error.message };
        }
    },

    list_tickets: async (args) => {
        try {
            // Increased limit to support "all tickets" analysis
            const limit = Math.min(args.limit || 50, 500);
            const { status, priority } = args;

            let sql = `
                SELECT 
                    t.id, t.title, t.description, t.status, t.priority, t.category,
                    t.created_at, t.updated_at,
                    c.company_name as customer_name,
                    u.name as assigned_to_name
                FROM tickets t
                LEFT JOIN customers c ON t.customer_id = c.id
                LEFT JOIN users u ON t.assigned_to = u.id
                WHERE 1=1
            `;
            const params = [];

            if (status) {
                sql += ` AND t.status = ?`;
                params.push(status);
            }
            if (priority) {
                sql += ` AND t.priority = ?`;
                params.push(priority);
            }

            sql += ` ORDER BY t.created_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, count: rows.length, tickets: rows };
        } catch (error) {
            console.error('Tool Execution Error (list_tickets):', error);
            return { success: false, error: error.message };
        }
    },

    search_tickets: async (args) => {
        try {
            const { query, customer_id, status } = args;
            const limit = Math.min(args.limit || 50, 500);

            let sql = `
                SELECT 
                    t.id, t.title, t.description, t.status, t.priority, t.category,
                    t.created_at, t.updated_at,
                    c.company_name as customer_name,
                    u.name as assigned_to_name
                FROM tickets t
                LEFT JOIN customers c ON t.customer_id = c.id
                LEFT JOIN users u ON t.assigned_to = u.id
                WHERE 1=1
            `;
            const params = [];

            if (query) {
                sql += ` AND (t.title LIKE ? OR t.description LIKE ? OR c.company_name LIKE ?)`;
                params.push(`%${query}%`, `%${query}%`, `%${query}%`);
            }
            if (customer_id) {
                sql += ` AND t.customer_id = ?`;
                params.push(customer_id);
            }
            if (status) {
                sql += ` AND t.status = ?`;
                params.push(status);
            }

            sql += ` ORDER BY t.created_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, count: rows.length, tickets: rows };
        } catch (error) {
            console.error('Tool Execution Error (search_tickets):', error);
            return { success: false, error: error.message };
        }
    },

    get_ticket_details: async (args) => {
        try {
            const { ticket_id } = args;

            const [rows] = await pool.query(`
                SELECT 
                    t.*,
                    c.company_name as customer_name,
                    c.short_name as customer_short_name,
                    u_assigned.name as assigned_to_name,
                    u_created.name as created_by_name
                FROM tickets t
                LEFT JOIN customers c ON t.customer_id = c.id
                LEFT JOIN users u_assigned ON t.assigned_to = u_assigned.id
                LEFT JOIN users u_created ON t.created_by = u_created.id
                WHERE t.id = ?
            `, [ticket_id]);

            if (rows.length === 0) {
                return { success: false, error: 'Ticket not found' };
            }

            return {
                success: true,
                ticket: rows[0]
            };
        } catch (error) {
            console.error('Tool Execution Error (get_ticket_details):', error);
            return { success: false, error: error.message };
        }
    },

    get_ticket_comments: async (args) => {
        try {
            const { ticket_id } = args;

            const [comments] = await pool.query(`
                SELECT 
                    tc.*,
                    u.name as user_name
                FROM ticket_comments tc
                LEFT JOIN users u ON tc.user_id = u.id
                WHERE tc.ticket_id = ?
                ORDER BY tc.created_at ASC
            `, [ticket_id]);

            return {
                success: true,
                count: comments.length,
                comments: comments
            };
        } catch (error) {
            console.error('Tool Execution Error (get_ticket_comments):', error);
            return { success: false, error: error.message };
        }
    }
};
