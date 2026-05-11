import { jest } from '@jest/globals';

// Mock dependencies
const mockFindMany = jest.fn();
const mockFindFirst = jest.fn();
const mockCount = jest.fn();
const mockCreate = jest.fn();
const mockUpdateMany = jest.fn();
const mockDeleteMany = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    notifications: {
      findMany: mockFindMany,
      findFirst: mockFindFirst,
      count: mockCount,
      create: mockCreate,
      updateMany: mockUpdateMany,
      deleteMany: mockDeleteMany
    }
  }
}));

// Dynamic imports
const { 
    createNotification, 
    getUserNotifications, 
    getUnreadCount,
    getUnreadSummary,
    markAsRead, 
    markAllAsRead, 
    deleteNotification,
    deleteAllNotifications,
    notifyTaskAssignment,
    notifyTodoAssignment,
    notifyInterviewAssignment
} = await import('./notification.service.js');

describe('Notification Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('service', () => {
    test('createNotification should create notification', async () => {
      const input = {
        userId: 1,
        type: 'info',
        title: 'Test',
        message: 'Message',
        link: '/test',
        metadata: { id: 1 }
      };

      mockCreate.mockResolvedValue({ id: 100 });

      const result = await createNotification(input.userId, input.type, input.title, input.message, input.link, input.metadata);

      expect(mockCreate).toHaveBeenCalledWith({
        data: {
          user_id: 1,
          type: 'info',
          title: 'Test',
          message: 'Message',
          link: '/test',
          metadata: '{"id":1}'
        }
      });
      expect(result).toBe(100);
    });

    test('getUserNotifications should return parsed notifications', async () => {
      const mockData = [{
        id: 1,
        user_id: 1,
        is_read: 0, // DB returns 0/1 for tinyint boolean
        metadata: '{"id":1}',
        created_at: new Date()
      }];

      mockFindMany.mockResolvedValue(mockData);

      const result = await getUserNotifications(1);

      expect(mockFindMany).toHaveBeenCalledWith({
        where: { user_id: 1 },
        orderBy: { created_at: 'desc' },
        take: 100
      });
      expect(result[0].is_read).toBe(false);
      expect(result[0].metadata).toEqual({ id: 1 });
    });

    test('getUserNotifications should filter unread', async () => {
      mockFindMany.mockResolvedValue([]);

      await getUserNotifications(1, true);

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { user_id: 1, is_read: false }
      }));
    });

    test('getUnreadCount should return count', async () => {
      mockCount.mockResolvedValue(5);

      const result = await getUnreadCount(1);

      expect(mockCount).toHaveBeenCalledWith({
        where: { user_id: 1, is_read: false }
      });
      expect(result).toBe(5);
    });

    test('getUnreadSummary should return count and latest unread', async () => {
      mockCount.mockResolvedValue(2);
      mockFindFirst.mockResolvedValue({ id: 10, title: 'T', message: 'M' });

      const result = await getUnreadSummary(1);

      expect(mockCount).toHaveBeenCalledWith({
        where: { user_id: 1, is_read: false }
      });
      expect(mockFindFirst).toHaveBeenCalledWith({
        where: { user_id: 1, is_read: false },
        orderBy: { created_at: 'desc' },
        select: { id: true, title: true, message: true }
      });
      expect(result).toEqual({
        count: 2,
        latestUnread: { id: 10, title: 'T', message: 'M' }
      });
    });

    test('getUnreadSummary should return null latest when none', async () => {
      mockCount.mockResolvedValue(0);
      mockFindFirst.mockResolvedValue(null);

      const result = await getUnreadSummary(1);

      expect(result).toEqual({ count: 0, latestUnread: null });
    });

    test('markAsRead should update notification', async () => {
      await markAsRead(100, 1);

      expect(mockUpdateMany).toHaveBeenCalledWith({
        where: { id: 100, user_id: 1 },
        data: expect.objectContaining({
          is_read: true,
          read_at: expect.any(Date)
        })
      });
    });

    test('markAllAsRead should update all user notifications', async () => {
      await markAllAsRead(1);

      expect(mockUpdateMany).toHaveBeenCalledWith({
        where: { user_id: 1, is_read: false },
        data: expect.objectContaining({
          is_read: true,
          read_at: expect.any(Date)
        })
      });
    });

    test('deleteNotification should delete notification', async () => {
        await deleteNotification(100, 1);
        expect(mockDeleteMany).toHaveBeenCalledWith({
            where: { id: 100, user_id: 1 }
        });
    });

    test('deleteAllNotifications should delete all user notifications', async () => {
        await deleteAllNotifications(1);
        expect(mockDeleteMany).toHaveBeenCalledWith({
            where: { user_id: 1 }
        });
    });

    test('notifyTaskAssignment should create task assignment notification', async () => {
        mockCreate.mockResolvedValue({ id: 200 });
        await notifyTaskAssignment(1, 'task-1', 'Task Title', 'Project A');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                user_id: 1,
                type: 'task_assigned',
                title: 'New Task Assigned',
                message: expect.stringContaining('Task Title'),
                metadata: expect.stringContaining('"task_id":"task-1"')
            })
        }));
    });

    test('notifyTodoAssignment should create todo assignment notification', async () => {
        mockCreate.mockResolvedValue({ id: 201 });
        await notifyTodoAssignment(1, 10, 'Todo Title', 'Project B');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                user_id: 1,
                title: 'New Todo Assigned',
                message: expect.stringContaining('Project B'),
                metadata: expect.stringContaining('"todo_id":10')
            })
        }));
    });

    test('notifyTodoAssignment should create todo assignment notification without project', async () => {
        mockCreate.mockResolvedValue({ id: 202 });
        await notifyTodoAssignment(1, 11, 'Personal Todo');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                user_id: 1,
                message: 'You have been assigned to todo "Personal Todo"'
            })
        }));
    });

    test('notifyInterviewAssignment should create interview notification (EN)', async () => {
        mockCreate.mockResolvedValue({ id: 203 });
        await notifyInterviewAssignment(1, 50, 'John Doe', '2023-10-10', '10:00', 'Video', 'en');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                title: 'Interview Assignment',
                message: expect.stringContaining('John Doe')
            })
        }));
    });

    test('notifyInterviewAssignment should create interview notification (ZH - Phone)', async () => {
        mockCreate.mockResolvedValue({ id: 204 });
        await notifyInterviewAssignment(1, 51, 'Jane Doe', '2023-10-11', '11:00', 'Phone', 'zh');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                title: '面试任务分配',
                message: expect.stringContaining('电话')
            })
        }));
    });

    test('notifyInterviewAssignment should create interview notification (ZH - Video)', async () => {
        mockCreate.mockResolvedValue({ id: 205 });
        await notifyInterviewAssignment(1, 52, 'Jim Doe', '2023-10-12', '12:00', 'Video', 'zh');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                message: expect.stringContaining('视频')
            })
        }));
    });

    test('notifyInterviewAssignment should create interview notification (ZH - On-site)', async () => {
        mockCreate.mockResolvedValue({ id: 206 });
        await notifyInterviewAssignment(1, 53, 'Jack Doe', '2023-10-13', '13:00', 'On-site', 'zh');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                message: expect.stringContaining('现场')
            })
        }));
    });
    
    test('getUserNotifications should handle null metadata', async () => {
      const mockData = [{
        id: 2,
        user_id: 1,
        is_read: 1,
        metadata: null,
        created_at: new Date()
      }];

      mockFindMany.mockResolvedValue(mockData);

      const result = await getUserNotifications(1);

      expect(result[0].metadata).toBeNull();
      expect(result[0].is_read).toBe(true);
    });

    test('notifyInterviewAssignment should create interview notification (ZH - On_site)', async () => {
        mockCreate.mockResolvedValue({ id: 207 });
        await notifyInterviewAssignment(1, 54, 'Jill Doe', '2023-10-14', '14:00', 'On_site', 'zh');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                message: expect.stringContaining('现场')
            })
        }));
    });

    test('createNotification should handle errors', async () => {
        const error = new Error('DB Error');
        mockCreate.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        
        await expect(createNotification(1, 'info', 'Title', 'Msg')).rejects.toThrow('DB Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error creating notification:', error);
        consoleSpy.mockRestore();
    });

    test('getUserNotifications should handle errors', async () => {
        const error = new Error('Fetch Error');
        mockFindMany.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(getUserNotifications(1)).rejects.toThrow('Fetch Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error fetching notifications:', error);
        consoleSpy.mockRestore();
    });

    test('getUnreadCount should handle errors', async () => {
        const error = new Error('Count Error');
        mockCount.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(getUnreadCount(1)).rejects.toThrow('Count Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error fetching unread count:', error);
        consoleSpy.mockRestore();
    });

    test('markAsRead should handle errors', async () => {
        const error = new Error('Update Error');
        mockUpdateMany.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(markAsRead(1, 1)).rejects.toThrow('Update Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error marking notification as read:', error);
        consoleSpy.mockRestore();
    });

    test('markAllAsRead should handle errors', async () => {
        const error = new Error('Update All Error');
        mockUpdateMany.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(markAllAsRead(1)).rejects.toThrow('Update All Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error marking all notifications as read:', error);
        consoleSpy.mockRestore();
    });

    test('deleteNotification should handle errors', async () => {
        const error = new Error('Delete Error');
        mockDeleteMany.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(deleteNotification(1, 1)).rejects.toThrow('Delete Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error deleting notification:', error);
        consoleSpy.mockRestore();
    });

    test('deleteAllNotifications should handle errors', async () => {
        const error = new Error('Delete All Error');
        mockDeleteMany.mockRejectedValue(error);
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(deleteAllNotifications(1)).rejects.toThrow('Delete All Error');
        expect(consoleSpy).toHaveBeenCalledWith('Error deleting all notifications:', error);
        consoleSpy.mockRestore();
    });
  });
});
