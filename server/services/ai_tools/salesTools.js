import pool from '../../db.js';

export const tools = [
    {
        type: "function",
        function: {
            name: "create_quote",
            description: "Create a new quote for a customer.",
            parameters: {
                type: "object",
                properties: {
                    customer_id: {
                        type: "integer",
                        description: "The ID of the customer for this quote.",
                    },
                    title: {
                        type: "string",
                        description: "Title or description of the quote.",
                    },
                    recipient: {
                        type: "string",
                        enum: ["Customer", "Agent"],
                        description: "Who will receive this quote. Defaults to 'Customer'.",
                    },
                    deployment_type: {
                        type: "string",
                        description: "Deployment type (e.g., SaaS, On-Premise). Defaults to 'SaaS'.",
                    },
                    pay_mode: {
                        type: "string",
                        description: "Payment mode (e.g., Annual, Monthly). Defaults to 'Annual'.",
                    },
                    quote_type: {
                        type: "string",
                        enum: ["Standard", "Customized"],
                        description: "Type of quote. Defaults to 'Standard'.",
                    },
                    notes: {
                        type: "string",
                        description: "Additional notes for the quote.",
                    },
                },
                required: ["customer_id", "title"],
            },
        },
    },
];

export const handlers = {
    create_quote: async (args) => {
        try {
            const {
                customer_id, title, recipient = 'Customer',
                deployment_type = 'SaaS', pay_mode = 'Annual',
                quote_type = 'Standard', notes
            } = args;

            const quote_number = `Q-${Date.now().toString().slice(-6)}`;
            const issue_date = new Date().toISOString().split('T')[0];

            const [result] = await pool.query(
                `INSERT INTO quotes (
                    customer_id, title, quote_number, recipient, 
                    deployment_type, pay_mode, quote_type, notes, issue_date, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft')`,
                [customer_id, title, quote_number, recipient, deployment_type, pay_mode, quote_type, notes, issue_date]
            );

            return {
                success: true,
                message: `Quote '${title}' (${quote_number}) created successfully for customer ID ${customer_id}.`,
                quote_id: result.insertId,
                quote_number
            };
        } catch (error) {
            console.error('Tool Execution Error (create_quote):', error);
            return { success: false, error: error.message };
        }
    },
};
