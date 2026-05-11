import React from 'react';

export interface PlainTextInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
    type?: 'text' | 'search' | 'email' | 'url' | 'password' | 'tel';
}

const PlainTextInput = React.forwardRef<HTMLInputElement, PlainTextInputProps>(
    ({ type = 'text', className = '', ...props }, ref) => (
        <input ref={ref} type={type} className={className} {...props} />
    )
);
PlainTextInput.displayName = 'PlainTextInput';

export default PlainTextInput;
