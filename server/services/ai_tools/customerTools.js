import pool from '../../db.js';
import { encrypt, decrypt } from '../../encryption.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "create_customer",
            description: "Create a new customer in the CRM system. Use this when the user wants to add a new customer/company.",
            parameters: {
                type: "object",
                properties: {
                    company_name: {
                        type: "string",
                        description: "The full legal name of the company.",
                    },
                    short_name: {
                        type: "string",
                        description: "A shorter, more common name for the company.",
                    },
                    status: {
                        type: "string",
                        enum: ["Active", "Prospect", "Churned", "InActive"],
                        description: "The current status of the customer. Defaults to 'Prospect'.",
                    },
                    sales_channel: {
                        type: "string",
                        enum: ["Direct Selling", "Agency Factor"],
                        description: "How the customer was acquired. Defaults to 'Direct Selling'.",
                    },
                    industry: {
                        type: "string",
                        description: "The industry the company operates in.",
                    },
                    region: {
                        type: "string",
                        description: "The geographical region of the customer.",
                    },
                    country: {
                        type: "string",
                        description: "Country where the customer is located.",
                    },
                    city: {
                        type: "string",
                        description: "City where the customer is located.",
                    },
                    employee_count: {
                        type: "integer",
                        description: "Number of employees in the company.",
                    },
                    phone_number: {
                        type: "string",
                        description: "Contact phone number.",
                    },
                    website: {
                        type: "string",
                        description: "Company website URL.",
                    },
                    following_sales_member: {
                        type: "string",
                        description: "Name of the following sales member assigned to this customer.",
                    },
                },
                required: ["company_name"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "list_customers",
            description: "List recent customers from the database. Use this to check if a customer exists or to get an overview.",
            parameters: {
                type: "object",
                properties: {
                    limit: {
                        type: "integer",
                        description: "Number of customers to return. Default 5.",
                    },
                },
            },
        },
    },
    {
        type: "function",
        function: {
            name: "search_customers",
            description: "Search for customers by name, industry, or status. Returns matching customers.",
            parameters: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search query - can be company name or partial name.",
                    },
                    status: {
                        type: "string",
                        enum: ["Active", "Prospect", "Churned", "InActive"],
                        description: "Filter by customer status.",
                    },
                    industry: {
                        type: "string",
                        description: "Filter by industry.",
                    },
                },
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_customer_details",
            description: "Get detailed information about a specific customer by ID.",
            parameters: {
                type: "object",
                properties: {
                    customer_id: {
                        type: "integer",
                        description: "The ID of the customer to retrieve.",
                    },
                },
                required: ["customer_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "add_customer_contact",
            description: "Add a contact person to a customer.",
            parameters: {
                type: "object",
                properties: {
                    customer_id: {
                        type: "integer",
                        description: "The ID of the customer.",
                    },
                    name: {
                        type: "string",
                        description: "Name of the contact person.",
                    },
                    role: {
                        type: "string",
                        description: "Role/title of the contact person.",
                    },
                    email: {
                        type: "string",
                        description: "Email address of the contact.",
                    },
                    phone: {
                        type: "string",
                        description: "Phone number of the contact.",
                    },
                    gender: {
                        type: "string",
                        enum: ["Male", "Female"],
                        description: "Gender of the contact person.",
                    },
                },
                required: ["customer_id", "name"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "add_interaction",
            description: "Log an interaction (call, meeting, email, note) with a customer.",
            parameters: {
                type: "object",
                properties: {
                    customer_id: {
                        type: "integer",
                        description: "The ID of the customer.",
                    },
                    type: {
                        type: "string",
                        enum: ["Email", "Call", "Meeting", "Note"],
                        description: "Type of interaction.",
                    },
                    summary: {
                        type: "string",
                        description: "Brief summary of the interaction.",
                    },
                    details: {
                        type: "string",
                        description: "Detailed notes about the interaction.",
                    },
                    sentiment: {
                        type: "string",
                        enum: ["Positive", "Neutral", "Negative"],
                        description: "Sentiment of the interaction. Defaults to 'Neutral'.",
                    },
                },
                required: ["customer_id", "type", "summary"],
            },
        },
    },
];

export const handlers = {
    create_customer: async (args) => {
        try {
            const {
                company_name, short_name, status = 'Prospect',
                sales_channel = 'Direct Selling', industry, region,
                country, city, employee_count, phone_number,
                website, following_sales_member
            } = args;

            const encryptedPhone = encrypt(phone_number);

            const [result] = await pool.query(
                `INSERT INTO customers (
                    company_name, short_name, status, sales_channel, 
                    industry, region, country, city, employee_count, 
                    phone_number, website, following_sales_member
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    company_name, short_name, status, sales_channel,
                    industry, region, country, city, employee_count,
                    encryptedPhone, website, following_sales_member
                ]
            );

            return {
                success: true,
                message: `Customer '${company_name}' created successfully with ID ${result.insertId}.`,
                customer_id: result.insertId
            };
        } catch (error) {
            console.error('Tool Execution Error (create_customer):', error);
            return { success: false, error: error.message };
        }
    },

    list_customers: async (args) => {
        try {
            // 强制限制：默认10条，最大20条
            const limit = Math.min(Number(args.limit) || 10, 20);
            const [rows] = await pool.query(
                `SELECT id, company_name, status, region, industry FROM customers ORDER BY created_at DESC LIMIT ?`,
                [limit]
            );
            return { success: true, customers: rows };
        } catch (error) {
            console.error('Tool Execution Error (list_customers):', error);
            return { success: false, error: error.message };
        }
    },

    search_customers: async (args) => {
        try {
            const { query, status, industry } = args;
            // 强制限制：默认10条，最大20条
            const limit = Math.min(Number(args.limit) || 10, 20);
            let sql = `SELECT id, company_name, status, region, industry FROM customers WHERE 1=1`;
            const params = [];

            if (query) {
                sql += ` AND (company_name LIKE ? OR short_name LIKE ?)`;
                params.push(`%${query}%`, `%${query}%`);
            }
            if (status) {
                sql += ` AND status = ?`;
                params.push(status);
            }
            if (industry) {
                sql += ` AND industry LIKE ?`;
                params.push(`%${industry}%`);
            }

            sql += ` ORDER BY created_at DESC LIMIT ?`;
            params.push(limit);

            const [rows] = await pool.query(sql, params);
            return { success: true, customers: rows };
        } catch (error) {
            console.error('Tool Execution Error (search_customers):', error);
            return { success: false, error: error.message };
        }
    },

    get_customer_details: async (args) => {
        try {
            const { customer_id } = args;
            const [rows] = await pool.query(`SELECT * FROM customers WHERE id = ?`, [customer_id]);

            if (rows.length === 0) {
                return { success: false, error: 'Customer not found' };
            }

            // Decrypt customer phone
            if (rows[0].phone_number) {
                rows[0].phone_number = decrypt(rows[0].phone_number);
            }

            // Also get contacts and interactions
            const [contacts] = await pool.query(`SELECT * FROM contacts WHERE customer_id = ?`, [customer_id]);
            const [interactions] = await pool.query(`SELECT * FROM interactions WHERE customer_id = ? ORDER BY date DESC LIMIT 5`, [customer_id]);

            // Decrypt contacts
            contacts.forEach(c => {
                if (c.email) c.email = decrypt(c.email);
                if (c.phone) c.phone = decrypt(c.phone);
            });

            return {
                success: true,
                customer: rows[0],
                contacts,
                recent_interactions: interactions
            };
        } catch (error) {
            console.error('Tool Execution Error (get_customer_details):', error);
            return { success: false, error: error.message };
        }
    },

    add_customer_contact: async (args) => {
        try {
            const { customer_id, name, role, email, phone, gender } = args;

            const encryptedEmail = encrypt(email);
            const encryptedPhone = encrypt(phone);

            const [result] = await pool.query(
                `INSERT INTO contacts (customer_id, name, role, email, phone, gender) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [customer_id, name, role, encryptedEmail, encryptedPhone, gender]
            );

            return {
                success: true,
                message: `Contact '${name}' added successfully to customer ID ${customer_id}.`,
                contact_id: result.insertId
            };
        } catch (error) {
            console.error('Tool Execution Error (add_customer_contact):', error);
            return { success: false, error: error.message };
        }
    },

    add_interaction: async (args) => {
        try {
            const { customer_id, type, summary, details, sentiment = 'Neutral' } = args;
            const date = args.date || new Date().toISOString().split('T')[0];

            const [result] = await pool.query(
                `INSERT INTO interactions (customer_id, type, summary, details, sentiment, date) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [customer_id, type, summary, details, sentiment, date]
            );

            return {
                success: true,
                message: `Interaction recorded successfully for customer ID ${customer_id}.`,
                interaction_id: result.insertId
            };
        } catch (error) {
            console.error('Tool Execution Error (add_interaction):', error);
            return { success: false, error: error.message };
        }
    },
};
