import { useCallback, useState } from 'react';
import { api } from '../../../services/api';
import { Todo } from '../../../types';

interface UseMainLayoutTasksParams {
  userId?: string | number;
  t: (key: string) => string;
  showError: (message: string) => void;
}

export function useMainLayoutTasks({ userId, t, showError }: UseMainLayoutTasksParams) {
  const [taskDrawerTab, setTaskDrawerTab] = useState<'PENDING' | 'FINISHED'>('PENDING');
  const [myAssignedTasks, setMyAssignedTasks] = useState<Todo[]>([]);
  const [loadingMyAssignedTasks, setLoadingMyAssignedTasks] = useState(false);
  const [completingTaskIds, setCompletingTaskIds] = useState<Record<string, boolean>>({});

  const fetchMyAssignedTasks = useCallback(async (showLoading: boolean = false) => {
    if (!userId) {
      setMyAssignedTasks([]);
      return;
    }
    try {
      if (showLoading) setLoadingMyAssignedTasks(true);
      const todos = await api.getTodos({ assignedTo: String(userId) });
      setMyAssignedTasks(Array.isArray(todos) ? todos : []);
    } catch (e) {
      console.error(e);
      setMyAssignedTasks([]);
    } finally {
      if (showLoading) setLoadingMyAssignedTasks(false);
    }
  }, [userId]);

  const handleToggleTaskStatus = async (task: Todo, nextStatus: 'Pending' | 'Completed') => {
    if (task.status === nextStatus) return;
    setCompletingTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      await api.updateTodo({ id: task.id, status: nextStatus });
      await fetchMyAssignedTasks(false);
    } catch (error) {
      console.error('Failed to update task status', error);
      showError(t('app.tasks.completeError') || 'Failed to update task status');
    } finally {
      setCompletingTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  };

  const pendingAssignedTaskCount = myAssignedTasks.filter((task) => task.status !== 'Completed').length;
  const finishedAssignedTaskCount = myAssignedTasks.filter((task) => task.status === 'Completed').length;
  const displayedTasks = taskDrawerTab === 'FINISHED'
    ? myAssignedTasks.filter((task) => task.status === 'Completed')
    : myAssignedTasks.filter((task) => task.status !== 'Completed');

  return {
    taskDrawerTab,
    setTaskDrawerTab,
    myAssignedTasks,
    loadingMyAssignedTasks,
    completingTaskIds,
    pendingAssignedTaskCount,
    finishedAssignedTaskCount,
    displayedTasks,
    fetchMyAssignedTasks,
    handleToggleTaskStatus,
  };
}
