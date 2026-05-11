import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';

export interface ComboBoxOption {
    value: string;
    label: string;
    icon?: React.ReactNode;
    meta?: string; // Optional metadata to display (e.g. count)
}

interface ComboBoxProps {
    value: string;
    onChange: (value: string) => void;
    options: ComboBoxOption[];
    /** When set, opening the list while `value` matches the selected option's label shows all options (not only labels containing that substring). */
    selectedOptionValue?: string;
    placeholder?: string;
    className?: string;
    disabled?: boolean;
    required?: boolean;
    allowCustom?: boolean; // Allow entering custom values not in the list
    emptyMessage?: string;
    name?: string;
    /** Passed to the internal text input so a `<label htmlFor>` can reference this control. */
    inputId?: string;
    /** Optional description element id(s) for `aria-describedby` on the input. */
    ariaDescribedBy?: string;
    /** Tailwind max-height + overflow for the options panel (default compact list). */
    listMaxHeightClass?: string;
    /** Render the list in a fixed portal (use inside overflow-hidden / scroll areas, e.g. table cells). */
    portalList?: boolean;
    /**
     * When `allowCustom` is false: keep `value` as the selected option's `value` (e.g. id) for the parent,
     * but show the matching option's `label` in the input. Typing filters by label/value without changing
     * the committed value until the user picks an option.
     */
    displaySelectedOptionLabel?: boolean;
    /** Hide clear (X) action to preserve input space in compact controls. */
    showClearButton?: boolean;
    /** Show full options list on open until user types. */
    showAllOptionsOnFocus?: boolean;
    /** Controls helper text shown when allowCustom=true. */
    showCustomInputHint?: boolean;
}

const ComboBox: React.FC<ComboBoxProps> = ({
    value,
    onChange,
    options,
    selectedOptionValue,
    placeholder = 'Select or type...',
    className = '',
    disabled = false,
    required = false,
    allowCustom = true,
    emptyMessage = 'No matching options',
    name,
    inputId,
    ariaDescribedBy,
    listMaxHeightClass = 'max-h-60',
    portalList = false,
    displaySelectedOptionLabel = false,
    showClearButton = true,
    showAllOptionsOnFocus = false,
    showCustomInputHint = true
}) => {
    const useLabelForDisplay = Boolean(displaySelectedOptionLabel && !allowCustom);
    const [isOpen, setIsOpen] = useState(false);
    /** Text shown in the input when `useLabelForDisplay` (committed `value` stays as option id). */
    const [inputText, setInputText] = useState(value);
    const [hasTypedSinceOpen, setHasTypedSinceOpen] = useState(false);

    useEffect(() => {
        if (!useLabelForDisplay) {
            setInputText(value);
            return;
        }
        const o = options.find((x) => x.value === value);
        setInputText(o ? o.label : value);
    }, [value, options, useLabelForDisplay]);
    const containerRef = useRef<HTMLDivElement>(null);
    const anchorRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [portalListStyle, setPortalListStyle] = useState<React.CSSProperties | null>(null);

    useLayoutEffect(() => {
        if (!isOpen || !portalList || disabled) {
            setPortalListStyle(null);
            return;
        }
        let cancelled = false;
        let rafId = 0;
        const update = () => {
            if (cancelled) return;
            const el = anchorRef.current;
            if (!el) {
                rafId = requestAnimationFrame(() => {
                    rafId = 0;
                    update();
                });
                return;
            }
            const rect = el.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            const spaceAbove = rect.top;
            const openUp = spaceBelow < 280 && spaceAbove > spaceBelow;
            const menuWidth = Math.min(Math.max(rect.width, 200), window.innerWidth - 16);
            let left = rect.left;
            if (left + menuWidth > window.innerWidth - 8) {
                left = Math.max(8, window.innerWidth - 8 - menuWidth);
            }
            const maxH = Math.min(320, openUp ? spaceAbove - 12 : spaceBelow - 12);
            if (openUp) {
                setPortalListStyle({
                    position: 'fixed',
                    left,
                    width: menuWidth,
                    bottom: window.innerHeight - rect.top + 4,
                    maxHeight: Math.max(120, maxH),
                    zIndex: 9999,
                    overflowY: 'auto'
                });
            } else {
                setPortalListStyle({
                    position: 'fixed',
                    left,
                    top: rect.bottom + 4,
                    width: menuWidth,
                    maxHeight: Math.max(120, maxH),
                    zIndex: 9999,
                    overflowY: 'auto'
                });
            }
        };
        update();
        window.addEventListener('scroll', update, true);
        window.addEventListener('resize', update);
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
        };
    }, [isOpen, portalList, disabled]);

    // Close dropdown on outside pointerdown (include portaled list).
    // Capture phase makes this robust inside drawer/portal stacks.
    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDownOutside = (event: PointerEvent) => {
            const t = event.target as Node;
            if (containerRef.current?.contains(t)) return;
            if (menuRef.current?.contains(t)) return;
            setIsOpen(false);
        };
        document.addEventListener('pointerdown', handlePointerDownOutside, true);
        return () => document.removeEventListener('pointerdown', handlePointerDownOutside, true);
    }, [isOpen]);
    useEffect(() => {
        if (!isOpen) setHasTypedSinceOpen(false);
    }, [isOpen]);

    // Filter options based on current input value. When the input is exactly the selected
    // option's label (common case), do not treat it as a substring filter — otherwise only
    // options whose names contain the current selection's full label would appear.
    const selectedOption =
        selectedOptionValue !== undefined && selectedOptionValue !== ''
            ? options.find((o) => o.value === selectedOptionValue)
            : undefined;
    const displayValue = useLabelForDisplay ? inputText : value;
    const committedOptionForValue = options.find((o) => o.value === value);
    /** In label-display mode, user may type while `value` (id) is unchanged — only treat as "no filter" when input still matches the label. */
    const inputMatchesCommittedSelection =
        !useLabelForDisplay ||
        (committedOptionForValue != null && inputText === committedOptionForValue.label) ||
        (String(value).trim() === '' && String(inputText).trim() === '');
    const inputIsExactSelectedLabel =
        isOpen &&
        Boolean(selectedOption && displayValue === selectedOption.label);
    const inputIsExactSomeLabel =
        isOpen &&
        !selectedOption &&
        options.some((o) => o.label === displayValue);
    /** Input often holds option `value` (e.g. provider::model); show full list on open, not a substring filter. */
    const inputIsExactSelectedValue =
        isOpen &&
        selectedOptionValue !== undefined &&
        String(selectedOptionValue).trim() !== '' &&
        value === selectedOptionValue &&
        inputMatchesCommittedSelection;
    const shouldShowAllOnOpen = showAllOptionsOnFocus && isOpen && !hasTypedSinceOpen;
    const filterText =
        shouldShowAllOnOpen || inputIsExactSelectedLabel || inputIsExactSomeLabel || inputIsExactSelectedValue
            ? ''
            : displayValue;
    const ft = filterText.toLowerCase();
    const filteredOptions = options.filter((option) => {
        if (!filterText) return true;
        return (
            option.label.toLowerCase().includes(ft) ||
            String(option.value).toLowerCase().includes(ft)
        );
    });

    const handleSelect = (selectedValue: string) => {
        onChange(selectedValue);
        if (useLabelForDisplay) {
            const o = options.find((x) => x.value === selectedValue);
            setInputText(o ? o.label : '');
        }
        setIsOpen(false);
    };

    const handleClear = () => {
        onChange('');
        if (useLabelForDisplay) setInputText('');
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const next = e.target.value;
        setHasTypedSinceOpen(true);
        if (useLabelForDisplay) {
            setInputText(next);
        } else {
            onChange(next);
        }
        if (!isOpen) setIsOpen(true);
    };

    const listShellClass = portalList
        ? 'bg-white border border-gray-200 rounded-lg shadow-lg'
        : `absolute z-[100] w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg overflow-auto ${listMaxHeightClass}`;

    const listInner = (
        <>
            {filteredOptions.length > 0 ? (
                filteredOptions.map(option => (
                    <button
                        key={option.value}
                        type="button"
                        onClick={() => handleSelect(option.value)}
                        className="w-full px-4 py-2.5 text-left hover:bg-blue-50 transition-colors flex items-center gap-2 group"
                    >
                        {option.icon && (
                            <span className="text-gray-400 group-hover:text-blue-600 flex-shrink-0">
                                {option.icon}
                            </span>
                        )}
                        <span className="text-gray-700 group-hover:text-blue-900 font-medium flex-1">
                            {option.label}
                        </span>
                        {option.meta && (
                            <span className="text-xs text-gray-400 group-hover:text-blue-600 flex-shrink-0">
                                {option.meta}
                            </span>
                        )}
                    </button>
                ))
            ) : (
                <div className="px-4 py-3 text-sm text-gray-500 text-center">
                    {emptyMessage}
                </div>
            )}
        </>
    );

    const disabledDisplayValue =
        useLabelForDisplay && value
            ? options.find((x) => x.value === value)?.label ?? value
            : value;

    if (disabled) {
        return (
            <div className={className}>
                <input
                    id={inputId}
                    type="text"
                    value={disabledDisplayValue}
                    disabled
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg bg-gray-50 text-gray-500"
                    placeholder={placeholder}
                    aria-describedby={ariaDescribedBy}
                />
            </div>
        );
    }

    return (
        <div className={`relative ${className}`} ref={containerRef}>
            <div className="relative" ref={anchorRef}>
                <input
                    id={inputId}
                    type="text"
                    value={displayValue}
                    onChange={handleInputChange}
                    onFocus={() => {
                        setHasTypedSinceOpen(false);
                        setIsOpen(true);
                    }}
                    className={`w-full px-4 py-2.5 ${showClearButton ? 'pr-20' : 'pr-10'} border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all`}
                    placeholder={placeholder}
                    disabled={disabled}
                    required={required}
                    name={name}
                    aria-describedby={ariaDescribedBy}
                />

                {/* Clear Button */}
                {showClearButton && value && (
                    <button
                        type="button"
                        onClick={handleClear}
                        className="absolute right-10 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors p-1 hover:bg-gray-100 rounded"
                    >
                        <X size={16} />
                    </button>
                )}

                {/* Dropdown Toggle Button */}
                {options.length > 0 && (
                    <button
                        type="button"
                        onClick={() => {
                            if (!isOpen) setHasTypedSinceOpen(false);
                            setIsOpen(!isOpen);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                        <ChevronDown size={18} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                )}

                {/* Custom Dropdown — inline when not portaled */}
                {isOpen && options.length > 0 && !portalList && (
                    <div ref={menuRef} className={listShellClass}>
                        {listInner}
                    </div>
                )}
            </div>

            {isOpen && options.length > 0 && portalList && portalListStyle && typeof document !== 'undefined'
                ? createPortal(
                    <div
                        ref={menuRef}
                        className={listShellClass}
                        style={portalListStyle}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {listInner}
                    </div>,
                    document.body
                )
                : null}

            {/* Helper text for custom input */}
            {showCustomInputHint && allowCustom && options.length > 0 && (
                <p className="mt-1.5 text-xs text-gray-500">
                    Select an existing option or enter a new one
                </p>
            )}
        </div>
    );
};

export default ComboBox;
