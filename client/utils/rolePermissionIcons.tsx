/**
 * Icon mapping for UI permission keys in the role permission editor.
 * Uses the same icons as the sidebar navigation.
 */
import React from 'react';
import {
  Home,
  Mail,
  Target,
  Building2,
  ShoppingCart,
  FolderKanban,
  Map,
  Rocket,
  Bug,
  Code2,
  Bot,
  Brain,
  MessageSquare,
  ShieldCheck,
  Cpu,
  Workflow,
  Ticket,
  BookOpen,
  Cloud,
  Briefcase,
  Receipt,
  Users,
  User,
  Settings,
  BarChart2,
  FileText,
  Key,
  CheckCircle,
  ListTodo,
  LayoutDashboard,
  Bell,
  Layers,
  Upload,
  Download,
  type LucideIcon,
} from 'lucide-react';

const UI_NAV_ICON_MAP: Record<string, LucideIcon> = {
  UI_NAV_HOME: Home,
  UI_NAV_PROFILE: User,
  UI_NAV_EMAIL: Mail,
  UI_NAV_OKR: Target,
  UI_NAV_CUSTOMERS: Building2,
  UI_NAV_AGENCIES: Building2,
  UI_NAV_SALES: ShoppingCart,
  UI_NAV_SALES_PROJECTS: FolderKanban,
  UI_NAV_PRODUCT_ROADMAP: Map,
  UI_NAV_RD_PROJECTS: Rocket,
  UI_NAV_QA: Bug,
  UI_NAV_TECHNICAL_CENTER: Code2,
  UI_NAV_SKILL_MARKETPLACE: Bot,
  UI_NAV_AI_LLM: Brain,
  UI_NAV_AI_ASSISTANT: MessageSquare,
  UI_NAV_LLM_SECURITY: ShieldCheck,
  UI_NAV_AGENTIC_WORKSPACE: Cpu,
  UI_NAV_DSPHERE: Workflow,
  UI_NAV_TICKETS: Ticket,
  UI_NAV_KNOWLEDGE: BookOpen,
  UI_NAV_CLOUD_BILLING: Cloud,
  UI_NAV_RECRUITMENT: Briefcase,
  UI_NAV_HR: Users,
  UI_NAV_EXPENSE: Receipt,
  UI_NAV_MEMBERS: Users,
  UI_NAV_SETTINGS: Settings,
  UI_NAV_USAGE: BarChart2,
  UI_NAV_AUDIT: FileText,
  UI_NAV_LICENSE: Key,
  UI_NAV_APPROVAL_CENTER: CheckCircle,
  UI_NAV_TASKS: ListTodo,
  UI_NAV_DASHBOARD: LayoutDashboard,
  UI_SYSTEM_OPS_PAGE_LOGS: FileText,
  UI_TICKETS_PAGE_AUTOMATION_SETTINGS: Settings,
  UI_SHELL_PAGE_APPROVAL_CENTER: CheckCircle,
  UI_SHELL_SECTION_TASKS_DRAWER: ListTodo,
  UI_CUSTOMERS_SECTION_BADGE_NEW: Bell,
  UI_HRM_EMPLOYEES_EXPORT: Download,
  UI_HRM_EMPLOYEES_IMPORT: Upload,
};

export function getUiPermissionIcon(key: string): LucideIcon {
  return UI_NAV_ICON_MAP[key] || Layers;
}

export function UiPermissionIcon({
  permissionKey,
  size = 16,
  className = '',
}: {
  permissionKey: string;
  size?: number;
  className?: string;
}) {
  const Icon = getUiPermissionIcon(permissionKey);
  return <Icon size={size} className={className} />;
}
