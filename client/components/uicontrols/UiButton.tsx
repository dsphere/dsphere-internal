import React from 'react';

interface UiButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
}

const UiButton: React.FC<UiButtonProps> = ({ type = 'button', className = '', ...props }, ref) => (
    <button ref={ref} type={type} className={className} {...props} />
);
UiButton.displayName = 'UiButton';

export default UiButton;
