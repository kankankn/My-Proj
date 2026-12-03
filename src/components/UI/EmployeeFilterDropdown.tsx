import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Users, ChevronDown, Search, Check, X } from 'lucide-react';
import { Department, Employee } from '../../types/trip';
import { getAsnBadgeClass } from '../../utils/asnUtils';
import { getDeptBadgeStyle } from '../../utils/colorUtils';

interface EmployeeFilterDropdownProps {
  employees: Employee[];
  departments: Department[];
  selectedEmployeeId: string;
  onSelectEmployeeId: (id: string) => void;
}

export const EmployeeFilterDropdown: React.FC<EmployeeFilterDropdownProps> = ({
  employees,
  departments,
  selectedEmployeeId,
  onSelectEmployeeId,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const deptsMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || null,
    [employees, selectedEmployeeId]
  );

  const filteredEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return employees.filter((emp) => {
      if (!q) return true;
      const dept = deptsMap.get(emp.bidangId);
      return (
        emp.nama.toLowerCase().includes(q) ||
        emp.jabatan.toLowerCase().includes(q) ||
        (emp.nip && emp.nip.toLowerCase().includes(q)) ||
        (emp.statusAsn || 'PNS').toLowerCase().includes(q) ||
        (dept?.inisial.toLowerCase().includes(q) ?? false) ||
        (dept?.nama.toLowerCase().includes(q) ?? false)
      );
    });
  }, [employees, deptsMap, query]);

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => searchInputRef.current?.focus(), 20);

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

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label="Filter berdasarkan pegawai"
          className={`inline-flex items-center gap-1.5 text-xs rounded-lg py-1.5 px-2.5 border transition-all cursor-pointer max-w-52 whitespace-nowrap ${
            selectedEmployee
              ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 font-semibold pr-7'
              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0 opacity-70" />
          <span className="truncate">
            {selectedEmployee ? selectedEmployee.nama : 'Semua Pegawai'}
          </span>
          {!selectedEmployee && <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
        </button>

        {selectedEmployee && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectEmployeeId('ALL');
              setIsOpen(false);
            }}
            aria-label="Hapus filter pegawai"
            title="Tampilkan semua pegawai"
            className="absolute right-1.5 p-0.5 rounded text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 sm:right-0 sm:left-auto top-full mt-1.5 w-72 sm:w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50"
        >
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama, NIP, bidang, jabatan..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onSelectEmployeeId('ALL');
                setIsOpen(false);
                setQuery('');
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                selectedEmployeeId === 'ALL'
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>Semua Pegawai (A–Z)</span>
              {selectedEmployeeId === 'ALL' && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
            </button>

            {filteredEmployees.length === 0 ? (
              <div className="py-6 px-3 text-center text-xs text-slate-400 dark:text-slate-500">
                Tidak ada pegawai yang cocok dengan &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredEmployees.map((emp) => {
                const dept = deptsMap.get(emp.bidangId);
                const isSelected = emp.id === selectedEmployeeId;

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      onSelectEmployeeId(emp.id);
                      setIsOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs truncate ${isSelected ? 'font-bold' : 'font-semibold'}`}>
                          {emp.nama}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded shrink-0 ${getAsnBadgeClass(emp.statusAsn)}`}>
                          {emp.statusAsn || 'PNS'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {dept && (
                          <span
                            style={getDeptBadgeStyle(dept)}
                            className={`px-1 py-0.1 rounded text-[9px] font-bold shrink-0 ${dept.color?.badgeBg || 'bg-slate-700 text-white'}`}
                          >
                            {dept.inisial}
                          </span>
                        )}
                        <span className="truncate">{emp.jabatan}</span>
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
