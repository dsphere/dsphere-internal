interface StatusCardProps {
  title: string;
  value: number;
  type: 'info' | 'warning' | 'success' | 'danger';
  onClick?: () => void;
}

export default function StatusCard({ title, value, type, onClick }: StatusCardProps) {
  const colors = {
    info: 'text-blue-600',
    warning: 'text-amber-600',
    success: 'text-green-600',
    danger: 'text-red-600'
  };
  return (
    <div
      onClick={onClick}
      className="bg-white rounded-lg border border-gray-200 p-5 cursor-pointer transition-shadow hover:shadow-md min-w-[140px]"
    >
      <div className="text-sm text-gray-500">{title}</div>
      <div className={`text-3xl font-semibold mt-2 ${colors[type]}`}>{value}</div>
    </div>
  );
}
