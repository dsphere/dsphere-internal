import React, { useState, useEffect, useCallback, Fragment } from 'react';
import ComboBox, { ComboBoxOption } from './ComboBox';

export type { ComboBoxOption };

export interface SearchableComboBoxProps {
    options: ComboBoxOption[];
    placeholder?: string;
    disabled?: boolean;
    emptyMessage?: string;
    className?: string;
    name?: string;
    required?: boolean;
    /**
     * `single` — controlled selection: `value` is the selected option id; typing filters the list.
     * `pickAdd` — no persistent selection (e.g. add many invoices): `value` is ignored; each pick calls `onSelect` then clears the input.
     */
    variant?: 'single' | 'pickAdd';
    /** Selected option `value` (id). Ignored when `variant === 'pickAdd'`. */
    value?: string;
    /** Called with selected option `value` when user picks from the list (or clears selection in single mode). */
    onValueChange: (optionValue: string) => void;
}

/**
 * Wraps {@link ComboBox} so the input can be used for **search** while a selection is shown:
 * the inner text is decoupled from the selected id (fixes controlled `value={label}` blocking typing).
 *
 * Use for single-select fields (e.g. counterparty). For “pick one, then pick another” flows, use `variant="pickAdd"`.
 */
const SearchableComboBox: React.FC<SearchableComboBoxProps> = ({
    options,
    placeholder,
    disabled,
    emptyMessage,
    className,
    name,
    required,
    variant = 'single',
    value = '',
    onValueChange
}) => {
    const [inputDisplay, setInputDisplay] = useState('');
    const [resetKey, setResetKey] = useState(0);

    useEffect(() => {
        if (variant === 'pickAdd') return;
        if (!value) {
            setInputDisplay('');
            return;
        }
        const opt = options.find((o) => o.value === value);
        setInputDisplay(opt?.label ?? '');
    }, [value, options, variant]);

    const handleComboChange = useCallback(
        (v: string) => {
            if (v === '') {
                onValueChange('');
                setInputDisplay('');
                return;
            }
            const opt = options.find((o) => o.value === v);
            if (opt) {
                onValueChange(opt.value);
                if (variant === 'pickAdd') {
                    setInputDisplay('');
                    setResetKey((k) => k + 1);
                } else {
                    setInputDisplay(opt.label);
                }
                return;
            }
            setInputDisplay(v);
        },
        [options, onValueChange, variant]
    );

    const combo = (
        <ComboBox
            value={inputDisplay}
            selectedOptionValue={variant === 'single' ? value : ''}
            onChange={handleComboChange}
            options={options}
            allowCustom={false}
            placeholder={placeholder}
            disabled={disabled}
            emptyMessage={emptyMessage}
            className={className}
            name={name}
            required={required}
        />
    );

    return variant === 'pickAdd' ? <Fragment key={`pick-${resetKey}`}>{combo}</Fragment> : combo;
};

export default SearchableComboBox;
