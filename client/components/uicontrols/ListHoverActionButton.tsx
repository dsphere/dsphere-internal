import React from 'react';

type ListHoverActionButtonVariant = 'primary' | 'danger' | 'neutral';

interface ListHoverActionButtonProps {
    label: React.ReactNode;
    icon?: React.ReactNode;
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
    disabled?: boolean;
    title?: string;
    variant?: ListHoverActionButtonVariant;
    className?: string;
}

const VARIANT_CLASS: Record<ListHoverActionButtonVariant, string> = {
    primary: 'bg-blue-50 text-blue-600 border-blue-100 hover:bg-blue-100 hover:border-blue-200',
    danger: 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100 hover:border-red-300',
    neutral: 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
};

const ListHoverActionButton: React.FC<ListHoverActionButtonProps> = ({
    label,
    icon,
    onClick,
    disabled = false,
    title,
    variant = 'primary',
    className = ''
}) => (
    <button
        type="button"
        disabled={disabled}
        title={title}
        onClick={(event) => {
            event.stopPropagation();
            onClick?.(event);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border shadow-sm transition-opacity duration-200 whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASS[variant]} ${className}`.trim()}
    >
        {icon ? <span className="shrink-0">{icon}</span> : null}
        <span className="whitespace-nowrap">{label}</span>
    </button>
);

export default ListHoverActionButton;
