import React from 'react';

interface RiskBadgeProps {
  risk?: string;
  size?: 'xs' | 'sm';
}

const RiskBadge: React.FC<RiskBadgeProps> = ({ risk, size = 'sm' }) => {
  const value = (risk || '').toLowerCase();
  const cls = value.includes('high') || value.includes('高')
    ? 'bg-red-100 text-red-700 border-red-200'
    : value.includes('medium') || value.includes('中')
      ? 'bg-amber-100 text-amber-700 border-amber-200'
      : value.includes('low') || value.includes('低')
        ? 'bg-green-100 text-green-700 border-green-200'
        : 'bg-gray-100 text-gray-600 border-gray-200';
  const sizeClass = size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs';
  return (
    <span className={`inline-flex items-center rounded-full border font-semibold ${sizeClass} ${cls}`}>
      {risk || 'N/A'}
    </span>
  );
};

export default RiskBadge;
