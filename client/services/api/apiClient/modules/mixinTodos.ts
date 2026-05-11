 
import {
  Todo,
  TodoFollowUp
} from '../../../../types';
export function mixinTodos<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Todos
    async getTodos(filters?: { projectId?: string; assignedTo?: string }): Promise<Todo[]> {
      const params = new URLSearchParams();
      if (filters?.projectId) params.append('projectId', filters.projectId);
      if (filters?.assignedTo) params.append('assignedTo', filters.assignedTo);
      const queryString = params.toString();
      return this.request(`/todos${queryString ? `?${queryString}` : ''}`);
    }

    async getTodoCount(filters?: { assignedTo?: string; status?: string }): Promise<number> {
      const params = new URLSearchParams();
      if (filters?.assignedTo) params.append('assignedTo', filters.assignedTo);
      if (filters?.status) params.append('status', filters.status);
      const queryString = params.toString();
      const result = await this.request(`/todos/count${queryString ? `?${queryString}` : ''}`);
      return Number(result?.count || 0);
    }

    async getTodoSummary(filters: { assignedTo: string; todayDate?: string }): Promise<{ totalAssigned: number; todayPending: number }> {
      const params = new URLSearchParams();
      params.append('assignedTo', filters.assignedTo);
      if (filters.todayDate) params.append('todayDate', filters.todayDate);
      const queryString = params.toString();
      const result = await this.request(`/todos/summary${queryString ? `?${queryString}` : ''}`);
      return {
        totalAssigned: Number(result?.totalAssigned || 0),
        todayPending: Number(result?.todayPending || 0)
      };
    }

    async createTodo(todo: Partial<Todo>): Promise<Todo> {
      return this.request('/todos', { method: 'POST', body: JSON.stringify(todo) });
    }

    async updateTodo(toUpdate: Partial<Todo> & { id: string }): Promise<Todo> {
      return this.request(`/todos/${toUpdate.id}`, { method: 'PUT', body: JSON.stringify(toUpdate) });
    }

    async deleteTodo(id: string): Promise<void> {
      return this.request(`/todos/${id}`, { method: 'DELETE' });
    }

    async getTodoFollowUps(todoId: string): Promise<TodoFollowUp[]> {
      return this.request(`/todos/${todoId}/follow-ups`);
    }

    async createTodoFollowUp(todoId: string, content: string): Promise<TodoFollowUp> {
      return this.request(`/todos/${todoId}/follow-ups`, {
        method: 'POST',
        body: JSON.stringify({ content })
      });
    }

    async updateTodoFollowUp(id: string, content: string): Promise<TodoFollowUp> {
      return this.request(`/todos/follow-ups/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ content })
      });
    }

    async deleteTodoFollowUp(id: string): Promise<void> {
      return this.request(`/todos/follow-ups/${id}`, {
        method: 'DELETE'
      });
    }

  };
}
