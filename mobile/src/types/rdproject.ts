/**
 * RD Projects and Tasks Types for Mobile
 */

export type RDProjectStatus = 'Planning' | 'In Progress' | 'Testing' | 'Completed' | 'On Hold' | 'Cancelled';
export type RDPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export interface RDProject {
  id: string;
  name: string;
  description?: string;
  status: RDProjectStatus;
  priority: RDPriority;
  progress: number;
  startDate?: string;
  targetDate?: string;
  teamLeadId?: number;
  teamLeadName?: string;
  unfinishedTaskCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RDProjectUpsertPayload {
  name: string;
  description?: string;
  status?: RDProjectStatus;
  priority?: RDPriority;
  startDate?: string;
  targetDate?: string;
  teamLeadId?: number;
}

export interface RDTask {
  id: string;
  taskNo?: number;
  projectId?: string;
  projectName?: string;
  title: string;
  description?: string;
  expectation?: string;
  status: string;
  priority: RDPriority;
  assignedTo?: number;
  assignedToName?: string;
  dueDate?: string;
  completedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  category?: string;
  customerId?: number;
  customerName?: string;
}

export interface RDTaskUpsertPayload {
  title: string;
  description?: string;
  expectation?: string;
  status?: string;
  priority?: RDPriority;
  projectId?: string;
  assignedTo?: number;
  dueDate?: string;
  category?: string;
}

export interface RDTasksResponse {
  data: RDTask[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface RDProjectsResponse {
  data?: RDProject[];
  items?: RDProject[];
}
