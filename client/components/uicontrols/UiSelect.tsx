import React from 'react';

interface UiSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
}

const UiSelect: React.FC<UiSelectProps> = ({ className = '', ...props }, ref) => (
    <select ref={ref} className={className} {...props} />
);
UiSelect.displayName = 'UiSelect';

export default UiSelect;
