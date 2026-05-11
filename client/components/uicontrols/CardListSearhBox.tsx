import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';

interface CardListSearhBoxProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    className?: string;
    inputClassName?: string;
}

const CardListSearhBox: React.FC<CardListSearhBoxProps> = ({
    value,
    onChange,
    placeholder = 'Search...',
    className = 'relative w-full lg:w-80',
    inputClassName = 'h-10 w-full pl-10 pr-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all bg-white'
}) => {
    const [inputValue, setInputValue] = useState(value);
    const [isComposing, setIsComposing] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setInputValue(value);
    }, [value]);

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const nextValue = event.target.value;
        setInputValue(nextValue);
        if (!isComposing) onChange(nextValue);
    };

    const handleCompositionStart = () => {
        setIsComposing(true);
    };

    const handleCompositionEnd = (event: React.CompositionEvent<HTMLInputElement>) => {
        setIsComposing(false);
        const finalValue = event.currentTarget.value;
        setInputValue(finalValue);
        onChange(finalValue);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && isComposing) {
            event.preventDefault();
            setIsComposing(false);
            onChange(inputValue);
        }
    };

    return (
        <div className={className}>
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <Search className="text-gray-400" size={18} />
            </span>
            <input
                ref={inputRef}
                type="text"
                placeholder={placeholder}
                className={inputClassName}
                value={inputValue}
                onChange={handleChange}
                onCompositionStart={handleCompositionStart}
                onCompositionEnd={handleCompositionEnd}
                onKeyDown={handleKeyDown}
            />
        </div>
    );
};

export default CardListSearhBox;
