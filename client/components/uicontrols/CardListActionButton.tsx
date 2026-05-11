import React from 'react';

type CardListActionButtonVariant = 'primary' | 'secondary' | 'destructive' | 'purple';

interface CardListActionButtonProps {
    label: React.ReactNode;
    icon?: React.ReactNode;
    onClick?: () => void;
    type?: 'button' | 'submit' | 'reset';
    variant?: CardListActionButtonVariant;
    disabled?: boolean;
    className?: string;
    'aria-label'?: string;
    /** Playwright / E2E hook */
    dataTestId?: string;
}

const variantClassMap: Record<CardListActionButtonVariant, string> = {
    primary: 'bg-blue-600 hover:bg-blue-700 text-white border border-transparent',
    secondary: 'bg-white hover:bg-gray-50 text-gray-700 border border-gray-200',
    destructive: 'bg-white hover:bg-red-50 text-red-600 border border-red-200',
    purple: 'bg-purple-600 hover:bg-purple-700 text-white border border-transparent'
};

const CardListActionButton: React.FC<CardListActionButtonProps> = ({
    label,
    icon,
    onClick,
    type = 'button',
    variant = 'primary',
    disabled = false,
    className = '',
    'aria-label': ariaLabel,
    dataTestId,
}) => {
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            aria-label={ariaLabel}
            data-testid={dataTestId}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed ${variantClassMap[variant]} ${className}`.trim()}
        >
            {icon}
            {label}
        </button>
    );
};

export default CardListActionButton;
