
import React from 'react';
import { formatCurrency, digitToChinese } from '../../utils/formatters';

interface PriceInputProps {
  label?: string;
  name?: string;
  value?: number | string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  showChinese?: boolean;
  required?: boolean;
  className?: string;
}

const PriceInput: React.FC<PriceInputProps> = ({
  label,
  name,
  value,
  onChange,
  disabled,
  readOnly,
  placeholder = "0.00",
  showChinese = true,
  required,
  className = ""
}) => {
  // Determine if we should show the helper text
  const numValue = typeof value === 'string' ? parseFloat(value) : value;
  // Check if value is a valid number (not empty string, not undefined, not null)
  const hasValue = value !== undefined && value !== null && value !== '' && !isNaN(Number(value));
  const showHelper = showChinese && !disabled && !readOnly && hasValue;

  return (
    <div className={`w-full ${className}`}>
      {label && <label className="block text-sm font-medium text-gray-700 mb-1.5">{label} {required && '*'}</label>}
      <div className={`relative group transition-all duration-200 ${disabled || readOnly ? 'opacity-80' : ''}`}>
        <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none`}>
          <span className={`text-lg font-bold ${disabled ? 'text-gray-400' : 'text-gray-400 group-focus-within:text-blue-600'}`}>¥</span>
        </div>
        <input
          type="number"
          name={name}
          value={value ?? ''}
          onChange={onChange}
          disabled={disabled}
          readOnly={readOnly}
          placeholder={placeholder}
          min="0"
          step="0.01"
          className={`
            block w-full pl-9 pr-4 py-2.5 
            text-gray-900 placeholder-gray-400 
            bg-white border border-gray-300 rounded-xl
            focus:ring-2 focus:ring-blue-100 focus:border-blue-500 
            outline-none transition-all shadow-sm
            disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed disabled:border-gray-200
            ${readOnly ? 'bg-gray-50 cursor-default border-gray-200' : ''}
            font-mono text-base
          `}
        />
        {/* Optional decorative indicator for focus */}
        {!disabled && !readOnly && (
          <div className="absolute inset-0 rounded-xl pointer-events-none border border-transparent group-focus-within:border-blue-500/50 transition-colors" />
        )}
      </div>
      {showHelper && (
        <div className="mt-1.5 flex flex-col items-end gap-0.5 animate-fade-in px-1">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400 font-mono">
              ¥{formatCurrency(Number(value))}
            </span>
            <span className="text-[10px] text-blue-700 font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded-md">
              {digitToChinese(Number(value))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default PriceInput;
