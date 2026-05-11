import React from 'react';

interface UiCheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
}

const UiCheckbox: React.FC<UiCheckboxProps> = ({ type = 'checkbox', className = '', ...props }, ref) => (
    <input ref={ref} type={type} className={className} {...props} />
);
UiCheckbox.displayName = 'UiCheckbox';

export default UiCheckbox;
