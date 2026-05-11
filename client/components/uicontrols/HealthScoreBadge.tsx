import React from 'react';

interface HealthScoreBadgeProps {
  score?: number;
  title?: string;
}

const HealthScoreBadge: React.FC<HealthScoreBadgeProps> = ({ score = 100, title }) => {
  const cls = score >= 80
    ? 'bg-emerald-100 text-emerald-700'
    : score >= 60
      ? 'bg-amber-100 text-amber-700'
      : 'bg-red-100 text-red-700';
  return (
    <span title={title} className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${cls}`}>
      {score}
    </span>
  );
};

export default HealthScoreBadge;
