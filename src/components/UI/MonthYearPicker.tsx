import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, CalendarDays } from 'lucide-react';
import { NAMA_BULAN } from '../../utils/dateUtils';

interface MonthYearPickerProps {
  currentDate: Date;
  displayLabel: string;
  onSelectMonthYear: (date: Date) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  todayLabel: string;
  prevTitle: string;
  nextTitle: string;
}

export const MonthYearPicker: React.FC<MonthYearPickerProps> = ({
  currentDate,
  displayLabel,
  onSelectMonthYear,
  onPrev,
  onNext,
  onToday,
  todayLabel,
  prevTitle,
  nextTitle,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(currentDate.getFullYear());
  const containerRef = useRef<HTMLDivElement>(null);

  const activeMonth = currentDate.getMonth();
  const activeYear = currentDate.getFullYear();

  const now = new Date();
  const realMonth = now.getMonth();
  const realYear = now.getFullYear();

  useEffect(() => {
    setPickerYear(currentDate.getFullYear());
  }, [currentDate, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleChooseMonth = (monthIndex: number) => {
    onSelectMonthYear(new Date(pickerYear, monthIndex, 1));
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex items-center bg-slate-100/80 dark:bg-slate-800/80 rounded-xl p-1 border border-slate-200 dark:border-slate-700">
      <button
        type="button"
        onClick={onPrev}
        aria-label={prevTitle}
        title={prevTitle}
        className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:shadow-xs transition-all cursor-pointer shrink-0"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Klik untuk langsung memilih bulan & tahun"
        className="mx-1 px-3 py-1 text-xs sm:text-sm font-bold text-indigo-800 dark:text-indigo-200 bg-indigo-100/90 dark:bg-indigo-900/60 hover:bg-indigo-200/80 dark:hover:bg-indigo-800/70 border border-indigo-200/90 dark:border-indigo-700/80 rounded-lg shadow-2xs min-w-36 inline-flex items-center justify-center gap-1.5 select-none tabular-nums whitespace-nowrap transition-colors cursor-pointer"
      >
        <span>{displayLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 opacity-75 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <button
        type="button"
        onClick={onNext}
        aria-label={nextTitle}
        title={nextTitle}
        className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:shadow-xs transition-all cursor-pointer shrink-0"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToday}
        className="ml-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-700/80 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-600/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        {todayLabel}
      </button>

      {/* Popover Month & Year Picker */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Pilih Bulan dan Tahun"
          className="absolute left-0 top-full mt-2 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-3.5 z-50"
        >
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPickerYear((y) => y - 1)}
              aria-label="Tahun sebelumnya"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              <CalendarDays className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Tahun {pickerYear}</span>
            </div>
            <button
              type="button"
              onClick={() => setPickerYear((y) => y + 1)}
              aria-label="Tahun berikutnya"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {NAMA_BULAN.map((monthName, idx) => {
              const isSelected = pickerYear === activeYear && idx === activeMonth;
              const isRealNow = pickerYear === realYear && idx === realMonth;

              return (
                <button
                  key={monthName}
                  type="button"
                  onClick={() => handleChooseMonth(idx)}
                  className={`px-2 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    isSelected
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : isRealNow
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{monthName.slice(0, 3)}</span>
                  {isRealNow && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              {NAMA_BULAN[activeMonth].slice(0, 3)} {activeYear} aktif
            </span>
            <button
              type="button"
              onClick={() => {
                onToday();
                setIsOpen(false);
              }}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Ke Bulan Sekarang
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
