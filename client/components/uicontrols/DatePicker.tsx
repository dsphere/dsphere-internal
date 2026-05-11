
import React, { useState, useRef, useEffect } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

interface DatePickerProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  min?: string;
  className?: string;
  placeholder?: string;
  formatDisplay?: (value: string) => string;
  /** Replaces default trigger row classes (e.g. `h-10 px-3 py-0` for alignment with form selects). */
  triggerClassName?: string;
}

type ViewMode = 'day' | 'month' | 'year';

const DatePicker: React.FC<DatePickerProps> = ({ label, value, onChange, disabled, min, className = '', placeholder, formatDisplay, triggerClassName }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<ViewMode>('day');
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const parseYmd = (input: string | undefined | null) => {
    const raw = String(input || '').trim();
    if (!raw) return null;
    const match = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
    const probe = new Date(year, month - 1, day);
    if (
      probe.getFullYear() !== year
      || probe.getMonth() !== month - 1
      || probe.getDate() !== day
    ) {
      return null;
    }
    return {
      year,
      month,
      day,
      ymd: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    };
  };
  const valueParts = parseYmd(value);
  const minYmd = parseYmd(min)?.ymd || '';
  const displayYmd = valueParts?.ymd || '';

  useEffect(() => {
    if (valueParts) {
      setCurrentDate(new Date(valueParts.year, valueParts.month - 1, 1));
    } else if (isOpen) {
      setCurrentDate(new Date());
    }
  }, [valueParts?.ymd, isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setView('day');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const updatePopupAlignment = () => {
      if (!containerRef.current || typeof window === 'undefined') return;
      const rect = containerRef.current.getBoundingClientRect();
      const popupWidth = 288; // w-72
      const wouldOverflowRight = rect.left + popupWidth > window.innerWidth - 8;
      const wouldOverflowLeft = rect.right - popupWidth < 8;

      if (wouldOverflowRight && !wouldOverflowLeft) {
        setAlignRight(true);
      } else {
        setAlignRight(false);
      }
    };

    updatePopupAlignment();
    window.addEventListener('resize', updatePopupAlignment);
    return () => window.removeEventListener('resize', updatePopupAlignment);
  }, [isOpen]);

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

  const locale = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';
  const monthNames = Array.from({ length: 12 }, (_, index) => (
    new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2020, index, 1))
  ));
  const monthShortNames = Array.from({ length: 12 }, (_, index) => (
    new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2020, index, 1))
  ));
  const weekdayNames = Array.from({ length: 7 }, (_, index) => (
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2023, 0, 1 + index))
  ));

  const handlePrev = () => {
    if (view === 'day') {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
    } else if (view === 'month') {
        setCurrentDate(new Date(currentDate.getFullYear() - 1, currentDate.getMonth(), 1));
    } else if (view === 'year') {
        setCurrentDate(new Date(currentDate.getFullYear() - 12, currentDate.getMonth(), 1));
    }
  };

  const handleNext = () => {
    if (view === 'day') {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
    } else if (view === 'month') {
        setCurrentDate(new Date(currentDate.getFullYear() + 1, currentDate.getMonth(), 1));
    } else if (view === 'year') {
        setCurrentDate(new Date(currentDate.getFullYear() + 12, currentDate.getMonth(), 1));
    }
  };

  const handleDateClick = (day: number) => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const formatted = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onChange(formatted);
    setIsOpen(false);
    setView('day');
  };

  const handleMonthClick = (monthIndex: number) => {
      setCurrentDate(new Date(currentDate.getFullYear(), monthIndex, 1));
      setView('day');
  };

  const handleYearClick = (year: number) => {
      setCurrentDate(new Date(year, currentDate.getMonth(), 1));
      setView('month');
  };

  const renderCalendar = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const totalDays = daysInMonth(year, month);
    const startDay = firstDayOfMonth(year, month);
    
    const days = [];
    for (let i = 0; i < startDay; i++) {
      days.push(<div key={`empty-${i}`} className="h-8 w-8" />);
    }

    const today = new Date();
    const isToday = (d: number) => today.getDate() === d && today.getMonth() === month && today.getFullYear() === year;
    const isSelected = (d: number) => {
      if (!valueParts) return false;
      return valueParts.day === d && (valueParts.month - 1) === month && valueParts.year === year;
    };

    for (let i = 1; i <= totalDays; i++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const isDisabled = !!minYmd && dateStr < minYmd;

      days.push(
        <button
          key={i}
          type="button"
          disabled={!!isDisabled}
          onClick={() => !isDisabled && handleDateClick(i)}
          className={`h-8 w-8 rounded-full flex items-center justify-center text-sm transition-all
            ${isSelected(i) ? 'bg-blue-600 text-white font-medium shadow-md hover:bg-blue-700' : ''}
            ${!isSelected(i) && isToday(i) ? 'text-blue-600 font-bold bg-blue-50 hover:bg-blue-100' : ''}
            ${!isSelected(i) && !isToday(i) && !isDisabled ? 'hover:bg-gray-100 text-gray-700' : ''}
            ${isDisabled ? 'text-gray-300 cursor-not-allowed' : ''}
          `}
        >
          {i}
        </button>
      );
    }
    return days;
  };

  const renderMonths = () => {
      const currentMonth = currentDate.getMonth();
      return monthNames.map((name, index) => (
          <button
            key={name}
            onClick={() => handleMonthClick(index)}
            className={`p-2 rounded-lg text-sm font-medium transition-colors h-10
                ${index === currentMonth ? 'bg-blue-100 text-blue-700' : 'hover:bg-gray-100 text-gray-700'}
            `}
          >
              {monthShortNames[index]}
          </button>
      ));
  };

  const renderYears = () => {
      const currentYear = currentDate.getFullYear();
      // Show a 12-year grid
      const startYear = Math.floor(currentYear / 12) * 12;
      const years = [];
      for(let i = 0; i < 12; i++) {
          const y = startYear + i;
          years.push(
              <button
                key={y}
                onClick={() => handleYearClick(y)}
                className={`p-2 rounded-lg text-sm font-medium transition-colors h-10
                    ${y === currentYear ? 'bg-blue-100 text-blue-700' : 'hover:bg-gray-100 text-gray-700'}
                `}
              >
                  {y}
              </button>
          )
      }
      return years;
  };

  const getHeaderContent = () => {
      if (view === 'day') {
          return (
              <div className="flex gap-1 items-center">
                  <span onClick={() => setView('month')} className="cursor-pointer hover:bg-gray-100 px-2 py-1 rounded transition-colors font-bold text-gray-800">
                      {monthNames[currentDate.getMonth()]}
                  </span>
                  <span onClick={() => setView('year')} className="cursor-pointer hover:bg-gray-100 px-2 py-1 rounded transition-colors font-bold text-gray-800">
                      {currentDate.getFullYear()}
                  </span>
              </div>
          );
      }
      if (view === 'month') {
          return (
              <span onClick={() => setView('year')} className="cursor-pointer hover:bg-gray-100 px-2 py-1 rounded transition-colors font-bold text-gray-800">
                  {currentDate.getFullYear()}
              </span>
          );
      }
      if (view === 'year') {
          const startYear = Math.floor(currentDate.getFullYear() / 12) * 12;
          return <span className="font-bold text-gray-800 cursor-default">{startYear} - {startYear + 11}</span>;
      }
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <div 
        className={
            triggerClassName
                ? `${triggerClassName} border rounded-lg transition-all bg-white group ${
                    disabled ? 'bg-gray-50 text-gray-400 cursor-not-allowed border-gray-200' : 'cursor-pointer hover:border-blue-400 border-gray-300 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent'
                }`
                : `flex items-center gap-2 w-full px-3 py-2 border rounded-lg transition-all bg-white group
            ${disabled ? 'bg-gray-50 text-gray-400 cursor-not-allowed border-gray-200' : 'cursor-pointer hover:border-blue-400 border-gray-300 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent'}
        `
        }
        onClick={() => !disabled && setIsOpen(!isOpen)}
      >
        <CalendarIcon size={16} className={disabled ? "text-gray-400" : "text-gray-500 group-hover:text-blue-500 transition-colors"} />
        <span className={`flex-1 text-sm ${!displayYmd ? 'text-gray-400' : 'text-gray-700'}`}>
            {displayYmd ? (formatDisplay ? formatDisplay(displayYmd) : displayYmd) : (placeholder || 'YYYY-MM-DD')}
        </span>
      </div>

      {isOpen && (
        <div
          className={`absolute top-full mt-2 z-50 bg-white rounded-xl shadow-xl border border-gray-100 p-4 w-72 animate-fade-in select-none ${alignRight ? 'right-0' : 'left-0'}`}
        >
          <div className="flex justify-between items-center mb-4">
            <button type="button" onClick={handlePrev} className="p-1.5 hover:bg-gray-100 rounded-full text-gray-600 transition-colors">
                <ChevronLeft size={18} />
            </button>
            
            {getHeaderContent()}

            <button type="button" onClick={handleNext} className="p-1.5 hover:bg-gray-100 rounded-full text-gray-600 transition-colors">
                <ChevronRight size={18} />
            </button>
          </div>
          
          {view === 'day' && (
            <>
                <div className="grid grid-cols-7 gap-1 text-center mb-2">
                    {weekdayNames.map((d) => (
                        <div key={d} className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">{d}</div>
                    ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                    {renderCalendar()}
                </div>
            </>
          )}

          {view === 'month' && (
              <div className="grid grid-cols-3 gap-2">
                  {renderMonths()}
              </div>
          )}

          {view === 'year' && (
              <div className="grid grid-cols-3 gap-2">
                  {renderYears()}
              </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DatePicker;
