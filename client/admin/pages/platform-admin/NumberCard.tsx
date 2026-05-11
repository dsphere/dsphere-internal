import React from 'react';

type Props = {
  icon: React.ReactNode;
  label: string;
  value: number;
};

export function NumberCard({ icon, label, value }: Props) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 flex flex-col">
      <div className="text-blue-600">{icon}</div>
      <div className="mt-3 text-3xl font-bold text-gray-900 tracking-tight">{value.toLocaleString()}</div>
      <div className="mt-1.5 text-sm text-gray-500">{label}</div>
    </div>
  );
}
