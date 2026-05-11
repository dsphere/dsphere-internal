import React from 'react';
import { CheckCircle2, Clock, AlertCircle, Calendar, FileSignature, Send, XCircle, Pause, Rocket, Loader2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface StatusBadgeProps {
  status?: string;
  size?: 'xs' | 'sm';
}

const STATUS_STYLE_MAP: Record<string, string> = {
  Completed: 'bg-green-100 text-green-700 border-green-200',
  Canceled: 'bg-red-100 text-red-700 border-red-200',
  Cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
  'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
  InProgress: 'bg-blue-100 text-blue-700 border-blue-200',
  Planning: 'bg-gray-100 text-gray-700 border-gray-200',
  Pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  NotStarted: 'bg-gray-100 text-gray-600 border-gray-200',
  Paused: 'bg-amber-100 text-amber-700 border-amber-200',
  PendingRelease: 'bg-teal-100 text-teal-700 border-teal-200',
  Deploying: 'bg-blue-100 text-blue-700 border-blue-200',
  Closed: 'bg-gray-100 text-gray-600 border-gray-200',
  Published: 'bg-green-100 text-green-700 border-green-200',
  Released: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Approved: 'bg-green-100 text-green-700 border-green-200',
  Rejected: 'bg-red-100 text-red-700 border-red-200',
  // Sales phase
  Initiating: 'bg-slate-100 text-slate-700 border-slate-200',
  Initiated: 'bg-sky-100 text-sky-700 border-sky-200',
  Quoting: 'bg-amber-100 text-amber-700 border-amber-200',
  Contracted: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  // Delivery status
  'Not Started': 'bg-gray-100 text-gray-600 border-gray-200',
  Delivering: 'bg-blue-100 text-blue-700 border-blue-200',
  'On Hold': 'bg-amber-100 text-amber-700 border-amber-200',
};

const getStatusIcon = (status?: string) => {
  if (status === 'Completed' || status === 'Approved' || status === 'Published' || status === 'Released') return <CheckCircle2 size={12} />;
  if (status === 'In Progress' || status === 'Pending' || status === 'Delivering') return <Clock size={12} />;
  if (status === 'Canceled' || status === 'Cancelled') return <XCircle size={12} />;
  if (status === 'Rejected') return <AlertCircle size={12} />;
  if (status === 'Initiating' || status === 'Planning') return <Calendar size={12} />;
  if (status === 'Deploying') return <Loader2 size={12} className="animate-spin" />;
  if (status === 'Initiated' || status === 'PendingRelease') return <Rocket size={12} />;
  if (status === 'Quoting') return <Send size={12} />;
  if (status === 'Contracted') return <FileSignature size={12} />;
  if (status === 'Not Started' || status === 'NotStarted') return <Calendar size={12} />;
  if (status === 'On Hold' || status === 'Paused') return <Pause size={12} />;
  if (status === 'Closed') return <XCircle size={12} />;
  return <Calendar size={12} />;
};

const getStatusTranslationKey = (status?: string) => {
  const iterationStatusKeys = new Set(['NotStarted', 'InProgress', 'Paused', 'PendingRelease', 'Deploying', 'Published', 'Released', 'Completed', 'Closed']);
  if (status && iterationStatusKeys.has(status)) return `iteration.status.${status.charAt(0).toLowerCase() + status.slice(1)}`;
  if (status === 'In Progress') return 'status.InProgress';
  if (status === 'On Hold') return 'status.OnHold';
  if (status === 'Not Started') return 'deliveryStatus.NotStarted';
  const salesPhaseKeys = new Set(['Initiating', 'Initiated', 'Quoting', 'Contracted', 'Cancelled']);
  if (status && salesPhaseKeys.has(status)) return `salesPhase.${status}`;
  const deliveryKeys = new Set(['Delivering', 'Completed']);
  if (status && deliveryKeys.has(status)) return `deliveryStatus.${status}`;
  return `status.${status || 'Unknown'}`;
};

const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'sm' }) => {
  const { t } = useLanguage();
  const value = status || 'Pending';
  const styleClass = STATUS_STYLE_MAP[value] || 'bg-gray-100 text-gray-700 border-gray-200';
  const sizeClass = size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs';
  const label = t(getStatusTranslationKey(value)) || value;

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-medium ${sizeClass} ${styleClass}`}>
      {getStatusIcon(value)}
      {label}
    </span>
  );
};

export default StatusBadge;
