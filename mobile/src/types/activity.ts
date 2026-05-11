/**
 * Activity Feed Types for Mobile Home Page
 */

export type ActivityType =
  | 'ticket_created'
  | 'ticket_updated'
  | 'ticket_comment'
  | 'approval_pending'
  | 'approval_approved'
  | 'approval_rejected';

export type ActivityEntityType = 'ticket' | 'approval' | 'customer';

export interface ActivityItemMetadata {
  eventType?: string;
  status?: string;
  priority?: string;
  customerId?: string;
  workflowType?: string;
  workflowId?: string;
  taskId?: string;
  actionKey?: string;
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  subtitle?: string;
  entityType: ActivityEntityType;
  entityId: string;
  actorName?: string;
  timestamp: string;
  metadata?: ActivityItemMetadata;
}

export interface ActivityFeedResponse {
  items: ActivityItem[];
}
