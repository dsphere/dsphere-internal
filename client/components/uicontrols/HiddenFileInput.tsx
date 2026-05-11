import React from 'react';

export interface HiddenFileInputProps {
    inputRef: React.RefObject<HTMLInputElement | null>;
    accept?: string;
    multiple?: boolean;
    onChange: React.ChangeEventHandler<HTMLInputElement>;
    disabled?: boolean;
    /** Hidden programmatic picker; keep out of the a11y tree unless you expose a labeled control. */
    ariaHidden?: boolean;
}

/**
 * Hidden `<input type="file">` for flows where a separate button triggers `inputRef.current?.click()`.
 * Feature modules must not use raw file inputs (eslint); this lives under uicontrols.
 */
const HiddenFileInput: React.FC<HiddenFileInputProps> = ({
    inputRef,
    accept,
    multiple,
    onChange,
    disabled,
    ariaHidden = true
}) => (
    <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        aria-hidden={ariaHidden}
        disabled={disabled}
        onChange={onChange}
    />
);

export default HiddenFileInput;
