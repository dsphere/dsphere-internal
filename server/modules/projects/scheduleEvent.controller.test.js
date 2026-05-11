
import { jest } from '@jest/globals';

const mockService = {
    getScheduleEventsByProject: jest.fn(),
    getScheduleEventById: jest.fn(),
    createScheduleEvent: jest.fn(),
    updateScheduleEvent: jest.fn(),
    deleteScheduleEvent: jest.fn(),
};

jest.unstable_mockModule('./scheduleEvent.service.js', () => mockService);

const {
    getScheduleEvents,
    getScheduleEvent,
    createScheduleEvent,
    updateScheduleEvent,
    deleteScheduleEvent
} = await import('./scheduleEvent.controller.js');

describe('Schedule Event Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: {},
            body: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getScheduleEvents', () => {
        it('should return events', async () => {
            req.params.projectId = '1';
            mockService.getScheduleEventsByProject.mockResolvedValue([{ id: 1 }]);
            await getScheduleEvents(req, res);
            expect(mockService.getScheduleEventsByProject).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.getScheduleEventsByProject.mockRejectedValue(new Error('DB Error'));
            await getScheduleEvents(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch schedule events' });
        });
    });

    describe('getScheduleEvent', () => {
        it('should return event', async () => {
            req.params.id = '1';
            mockService.getScheduleEventById.mockResolvedValue({ id: 1 });
            await getScheduleEvent(req, res);
            expect(mockService.getScheduleEventById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle 404 error', async () => {
            req.params.id = '1';
            mockService.getScheduleEventById.mockRejectedValue(new Error('Schedule event not found'));
            await getScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Schedule event not found' });
        });

        it('should handle other errors', async () => {
            req.params.id = '1';
            mockService.getScheduleEventById.mockRejectedValue(new Error('DB Error'));
            await getScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch schedule event' });
        });
    });

    describe('createScheduleEvent', () => {
        it('should create event', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Event' };
            mockService.createScheduleEvent.mockResolvedValue({ id: 1 });

            await createScheduleEvent(req, res);

            expect(mockService.createScheduleEvent).toHaveBeenCalledWith({ name: 'Event', projectId: '1' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createScheduleEvent.mockRejectedValue(new Error('DB Error'));
            await createScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create schedule event' });
        });
    });

    describe('updateScheduleEvent', () => {
        it('should update event', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockService.updateScheduleEvent.mockResolvedValue({ id: 1 });

            await updateScheduleEvent(req, res);

            expect(mockService.updateScheduleEvent).toHaveBeenCalledWith('1', { name: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle 404 error', async () => {
            req.params.id = '1';
            mockService.updateScheduleEvent.mockRejectedValue(new Error('Schedule event not found'));
            await updateScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Schedule event not found' });
        });

        it('should handle other errors', async () => {
            req.params.id = '1';
            mockService.updateScheduleEvent.mockRejectedValue(new Error('DB Error'));
            await updateScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update schedule event' });
        });
    });

    describe('deleteScheduleEvent', () => {
        it('should delete event', async () => {
            req.params.id = '1';
            mockService.deleteScheduleEvent.mockResolvedValue({ success: true });

            await deleteScheduleEvent(req, res);

            expect(mockService.deleteScheduleEvent).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should handle 404 error', async () => {
            req.params.id = '1';
            mockService.deleteScheduleEvent.mockRejectedValue(new Error('Schedule event not found'));
            await deleteScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Schedule event not found' });
        });

        it('should handle other errors', async () => {
            req.params.id = '1';
            mockService.deleteScheduleEvent.mockRejectedValue(new Error('DB Error'));
            await deleteScheduleEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete schedule event' });
        });
    });
});
