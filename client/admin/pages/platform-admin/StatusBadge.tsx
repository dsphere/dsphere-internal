import React from 'react';

interface StatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const normalized = String(status || 'unknown').toLowerCase();
  const colorMap: Record<string, string> = {
    active: 'bg-green-100 text-green-700',
    admin: 'bg-blue-100 text-blue-700',
    approved: 'bg-indigo-100 text-indigo-700',
    issued: 'bg-emerald-100 text-emerald-700',
    requested: 'bg-sky-100 text-sky-700',
    rejected: 'bg-red-100 text-red-700',
    void: 'bg-gray-100 text-gray-500',
    trial: 'bg-sky-100 text-sky-700',
    suspended: 'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-500',
    past_due: 'bg-amber-100 text-amber-700',
    user: 'bg-gray-100 text-gray-500',
  };
  const color = colorMap[normalized] ?? 'bg-gray-100 text-gray-500';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${color}`}
    >
      {normalized}
    </span>
  );
}
