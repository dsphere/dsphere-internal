import React from 'react';

export interface UiTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const UiTextarea = React.forwardRef<HTMLTextAreaElement, UiTextareaProps>(
    ({ className = '', ...props }, ref) => (
        <textarea ref={ref} className={className} {...props} />
    )
);

UiTextarea.displayName = 'UiTextarea';

export default UiTextarea;
