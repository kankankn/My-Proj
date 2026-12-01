import React, { useMemo } from 'react';
import {
  Briefcase,
  CalendarDays,
  Users,
  Clock,
} from 'lucide-react';
import { BusinessTrip, Department, Employee } from '../../types/trip';
import { formatDateKey, getDatesBetween, NAMA_BULAN } from '../../utils/dateUtils';

interface StatsSummaryProps {
  currentDate: Date;
  trips: BusinessTrip[];
  departments: Department[];
  employees: Employee[];
}

export const StatsSummary: React.FC<StatsSummaryProps> = ({
  currentDate,
  trips,
  departments,
  employees,
}) => {
  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();
  const todayKey = formatDateKey(new Date());

  const { monthTripsCount, yearTripsCount, todayBusyCount, monthPersonDays, activeDeptCount } = useMemo(() => {
    let mTrips = 0;
    let yTrips = 0;
    let personDays = 0;
    const todayStaff = new Set<string>();
    const activeDepts = new Set<string>();

    for (const trip of trips) {
      const dates = getDatesBetween(trip.tanggalMulai, trip.tanggalSelesai);
      let touchesMonth = false;
      let touchesYear = false;
      let daysInMonth = 0;

      for (const d of dates) {
        const [y, m] = d.split('-').map(Number);
        if (y === currentYear) {
          touchesYear = true;
          if (m === currentMonth + 1) {
            touchesMonth = true;
            daysInMonth++;
          }
        }
        if (d === todayKey) {
          trip.karyawanIds.forEach((id) => todayStaff.add(id));
        }
      }

      if (touchesYear) yTrips++;
      if (touchesMonth) {
        mTrips++;
        activeDepts.add(trip.bidangId);
        personDays += daysInMonth * trip.karyawanIds.length;
      }
    }

    return {
      monthTripsCount: mTrips,
      yearTripsCount: yTrips,
      todayBusyCount: todayStaff.size,
      monthPersonDays: personDays,
      activeDeptCount: activeDepts.size,
    };
  }, [trips, currentMonth, currentYear, todayKey]);

  const availableTodayCount = Math.max(0, employees.length - todayBusyCount);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3 print:hidden">
      {/* 1. Total Bulan Ini */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 transition-colors">
        <div className="min-w-0">
          <p className="text-xs text-slate-600 dark:text-slate-400 font-medium truncate">
            Perjalanan {NAMA_BULAN[currentMonth]}
          </p>
          <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
            <span className="text-xl font-bold text-slate-900 dark:text-white">{monthTripsCount}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Kegiatan</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
            {activeDeptCount} / {departments.length} bidang aktif
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
          <Briefcase className="w-4 h-4" />
        </div>
      </div>

      {/* 2. Total Kegiatan Per Tahun */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 transition-colors">
        <div className="min-w-0">
          <p className="text-xs text-slate-600 dark:text-slate-400 font-medium truncate">
            Total Tahun {currentYear}
          </p>
          <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
            <span className="text-xl font-bold text-sky-600 dark:text-sky-400">{yearTripsCount}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Kegiatan / Thn</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Akumulasi agenda tahunan
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
          <CalendarDays className="w-4 h-4" />
        </div>
      </div>

      {/* 3. Pegawai Sedang Bertugas Hari Ini */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 transition-colors">
        <div className="min-w-0">
          <p className="text-xs text-slate-600 dark:text-slate-400 font-medium truncate">
            Sedang Dinas Hari Ini
          </p>
          <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
            <span className="text-xl font-bold text-amber-600 dark:text-amber-400">{todayBusyCount}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">/ {employees.length} Pegawai</span>
          </div>
          <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 truncate tabular-nums font-medium">
            {availableTodayCount} pegawai luang di kantor
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Users className="w-4 h-4" />
        </div>
      </div>

      {/* 4. Total Hari-Orang Dinas Bulan Ini (Metrik Dinamis) */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 transition-colors">
        <div className="min-w-0">
          <p className="text-xs text-slate-600 dark:text-slate-400 font-medium truncate">
            Beban Hari-Orang ({NAMA_BULAN[currentMonth].slice(0, 3)})
          </p>
          <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
            <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{monthPersonDays}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Hari-Orang</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Total hari tugas seluruh pelaksana
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Clock className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
};
