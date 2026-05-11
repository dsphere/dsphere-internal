
import { jest } from '@jest/globals';

const mockPool = {
    query: jest.fn(),
};

jest.unstable_mockModule('../../db.js', () => ({
    default: mockPool,
}));

const { handlers } = await import('./ticketTools.js');

describe('Ticket Tools', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('create_ticket', () => {
        it('should create a ticket', async () => {
            mockPool.query.mockResolvedValue([{ insertId: 1 }]);
            const args = {
                customer_id: 1,
                title: 'Issue',
                description: 'Desc',
                category: 'Tech'
            };

            const result = await handlers.create_ticket(args);

            expect(result.success).toBe(true);
            expect(result.ticket_id).toBe(1);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO tickets'),
                [1, 'Issue', 'Desc', 'Medium', 'Tech', null]
            );
        });

        it('should create a ticket with custom priority and assignee', async () => {
            mockPool.query.mockResolvedValue([{ insertId: 1 }]);
            const args = {
                customer_id: 1,
                title: 'Issue',
                description: 'Desc',
                priority: 'High',
                category: 'Tech',
                assigned_to: 2
            };

            const result = await handlers.create_ticket(args);

            expect(result.success).toBe(true);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO tickets'),
                [1, 'Issue', 'Desc', 'High', 'Tech', 2]
            );
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.create_ticket({});

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('list_tickets', () => {
        it('should list tickets with default limit', async () => {
            const mockTickets = [{ id: 1, title: 'Ticket 1' }];
            mockPool.query.mockResolvedValue([mockTickets]);

            const result = await handlers.list_tickets({});

            expect(result.success).toBe(true);
            expect(result.tickets).toEqual(mockTickets);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('LIMIT ?'),
                [50]
            );
        });

        it('should filter by status and priority', async () => {
            mockPool.query.mockResolvedValue([[]]);

            await handlers.list_tickets({ status: 'Open', priority: 'High', limit: 100 });

            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND t.status = ?'),
                expect.arrayContaining(['Open'])
            );
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND t.priority = ?'),
                expect.arrayContaining(['High'])
            );
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.list_tickets({});

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('search_tickets', () => {
        it('should search tickets by query', async () => {
            const mockTickets = [{ id: 1, title: 'Match' }];
            mockPool.query.mockResolvedValue([mockTickets]);

            const result = await handlers.search_tickets({ query: 'bug' });

            expect(result.success).toBe(true);
            expect(result.tickets).toEqual(mockTickets);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('LIKE ?'),
                ['%bug%', '%bug%', '%bug%', 50]
            );
        });

        it('should filter by customer_id and status', async () => {
            mockPool.query.mockResolvedValue([[]]);

            await handlers.search_tickets({ customer_id: 1, status: 'Open' });

            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND t.customer_id = ?'),
                expect.arrayContaining([1])
            );
             expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND t.status = ?'),
                expect.arrayContaining(['Open'])
            );
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.search_tickets({});

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('get_ticket_details', () => {
        it('should return ticket details', async () => {
            const mockTicket = { id: 1, title: 'Ticket 1' };
            mockPool.query.mockResolvedValue([[mockTicket]]);

            const result = await handlers.get_ticket_details({ ticket_id: 1 });

            expect(result.success).toBe(true);
            expect(result.ticket).toEqual(mockTicket);
        });

        it('should return error if ticket not found', async () => {
            mockPool.query.mockResolvedValue([[]]);

            const result = await handlers.get_ticket_details({ ticket_id: 999 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('Ticket not found');
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.get_ticket_details({ ticket_id: 1 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('get_ticket_comments', () => {
        it('should return ticket comments', async () => {
            const mockComments = [{ id: 1, content: 'Comment' }];
            mockPool.query.mockResolvedValue([mockComments]);

            const result = await handlers.get_ticket_comments({ ticket_id: 1 });

            expect(result.success).toBe(true);
            expect(result.comments).toEqual(mockComments);
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.get_ticket_comments({ ticket_id: 1 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });
});
