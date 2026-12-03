/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ActivityLogAction,
  ActivityLogCategory,
  ActivityLogEntry,
  AuthUser,
  BusinessTrip,
  Department,
  Employee,
  ExpenseRegionCategory,
  HolidayEntry,
} from './types/trip';
import { 
  INITIAL_DEPARTMENTS, 
  INITIAL_EMPLOYEES, 
  INITIAL_TRIPS,
  INITIAL_EXPENSE_STANDARDS,
} from './data/initialData';
import { CalendarHeader } from './components/Calendar/CalendarHeader';
import { CalendarView } from './components/Calendar/CalendarView';
import { StatsSummary } from './components/Stats/StatsSummary';
import { TripFormModal } from './components/Modals/TripFormModal';
import { DayDetailsModal } from './components/Modals/DayDetailsModal';
import { TripDetailModal } from './components/Modals/TripDetailModal';
import { QuickAvailabilityCheckerModal } from './components/Modals/QuickAvailabilityCheckerModal';
import { PrintReportModal } from './components/Modals/PrintReportModal';
import { HolidayManagementModal } from './components/Modals/HolidayManagementModal';
import { BackupRestoreModal, AppBackupPayload } from './components/Modals/BackupRestoreModal';
import { Sidebar, NavTab } from './components/Sidebar/Sidebar';
import { EmployeeView } from './components/Views/EmployeeView';
import { DepartmentView } from './components/Views/DepartmentView';
import { MatrixView } from './components/Views/MatrixView';
import { OperatorView } from './components/Views/OperatorView';
import { LogView } from './components/Views/LogView';
import { StandarBelanjaView } from './components/Views/StandarBelanjaView';
import { LoginPage } from './components/Auth/LoginPage';
import { formatDateKey } from './utils/dateUtils';
import { getDeptBadgeStyle } from './utils/colorUtils';
import { useFeedback } from './components/UI/FeedbackProvider';

const STORAGE_KEYS = {
  THEME: 'sim_sppd_theme',
};

const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 jam tanpa aktivitas

export default function App() {
  const { toast } = useFeedback();

  // Authentication State (held in memory only)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Navigation State (Dashboard, Matriks, Pegawai, Bidang, Operator)
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  // Theme State (Light / Dark)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved === 'dark' || saved === 'light') return saved;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  // 1. Server-Synced State (hydrated from MySQL / server store after login)
  const [departments, setDepartments] = useState<Department[]>(INITIAL_DEPARTMENTS);
  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [trips, setTrips] = useState<BusinessTrip[]>(INITIAL_TRIPS);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [holidays, setHolidays] = useState<HolidayEntry[]>([]);
  const [expenseStandards, setExpenseStandards] = useState<ExpenseRegionCategory[]>(INITIAL_EXPENSE_STANDARDS);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // 2. Calendar View & Date State
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'list'>('month');

  // Filters & Search
  const [selectedBidangId, setSelectedBidangId] = useState<string>('ALL');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('ALL');
  const [selectedAsnStatus, setSelectedAsnStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 3. Modal States
  const [isTripFormOpen, setIsTripFormOpen] = useState(false);
  const [tripToEdit, setTripToEdit] = useState<BusinessTrip | null>(null);
  const [initialDateForTrip, setInitialDateForTrip] = useState<string>(formatDateKey(new Date()));

  const [isDayDetailsOpen, setIsDayDetailsOpen] = useState(false);
  const [selectedDayDateKey, setSelectedDayDateKey] = useState<string | null>(null);

  const [isTripDetailOpen, setIsTripDetailOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<BusinessTrip | null>(null);

  const [isCheckerOpen, setIsCheckerOpen] = useState(false);
  const [isPrintReportOpen, setIsPrintReportOpen] = useState(false);
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [isBackupRestoreOpen, setIsBackupRestoreOpen] = useState(false);

  // Month / Week Navigation
  const handlePrevMonth = () => {
    if (viewMode === 'week') {
      setCurrentDate(prev => {
        const d = new Date(prev);
        d.setDate(d.getDate() - 7);
        return d;
      });
    } else {
      setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    }
  };

  const handleNextMonth = () => {
    if (viewMode === 'week') {
      setCurrentDate(prev => {
        const d = new Date(prev);
        d.setDate(d.getDate() + 7);
        return d;
      });
    } else {
      setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    }
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const employeesMap = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const departmentsMap = useMemo(() => new Map(departments.map(d => [d.id, d])), [departments]);
  const holidaysMap = useMemo(() => new Map(holidays.map(h => [h.tanggal, h])), [holidays]);

  // Filtered trips (O(1) employee & department lookup via Map)
  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter(trip => {
      if (selectedBidangId !== 'ALL' && trip.bidangId !== selectedBidangId) {
        return false;
      }
      if (selectedEmployeeId !== 'ALL' && !trip.karyawanIds.includes(selectedEmployeeId)) {
        return false;
      }
      if (selectedAsnStatus !== 'ALL') {
        const hasMatchingAsn = trip.karyawanIds.some(id => {
          const emp = employeesMap.get(id);
          return (emp?.statusAsn || 'PNS') === selectedAsnStatus;
        });
        if (!hasMatchingAsn) return false;
      }
      if (q) {
        const dept = departmentsMap.get(trip.bidangId);
        const matchTitle = trip.namaKegiatan.toLowerCase().includes(q);
        const matchTujuan = trip.tujuan.toLowerCase().includes(q);
        const matchSurat = trip.nomorSurat.toLowerCase().includes(q);
        const matchDeptInisial = dept ? dept.inisial.toLowerCase().includes(q) : false;
        const matchEmpName = trip.karyawanIds.some(id => {
          const emp = employeesMap.get(id);
          return emp ? emp.nama.toLowerCase().includes(q) : false;
        });

        if (!matchTitle && !matchTujuan && !matchSurat && !matchDeptInisial && !matchEmpName) {
          return false;
        }
      }
      return true;
    });
  }, [trips, selectedBidangId, selectedEmployeeId, selectedAsnStatus, searchQuery, departmentsMap, employeesMap]);

  const isAdmin = currentUser?.role === 'admin';
  const operatorBidangId = currentUser?.role === 'operator' ? currentUser.bidangId : undefined;
  const effectiveTab: NavTab =
    !isAdmin && (activeTab === 'pegawai' || activeTab === 'bidang' || activeTab === 'operator')
      ? 'dashboard'
      : activeTab;

  const clearSessionState = useCallback((notice?: string) => {
    setAuthToken(null);
    setCurrentUser(null);
    setSessionNotice(notice || null);
    setActiveTab('dashboard');
    setIsTripFormOpen(false);
    setIsDayDetailsOpen(false);
    setIsTripDetailOpen(false);
    setIsCheckerOpen(false);
    setIsPrintReportOpen(false);
    setIsHolidayModalOpen(false);
    setIsBackupRestoreOpen(false);
  }, []);

  const handleLogout = useCallback(
    (notice?: string, customTitle?: string) => {
      if (authToken && currentUser) {
        fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            title: customTitle || `Logout akun (${currentUser.username})`,
          }),
        }).catch(() => {
          // ignore logout audit failures
        });
      }
      clearSessionState(notice);
    },
    [authToken, currentUser, clearSessionState]
  );

  const handleLogoutRef = useRef(handleLogout);
  handleLogoutRef.current = handleLogout;

  const apiRequest = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      options: RequestInit = {}
    ): Promise<(T & { success: boolean; error?: string }) | null> => {
      if (!authToken) return null;
      try {
        const res = await fetch(url, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            ...(options.headers || {}),
          },
        });

        if (res.status === 401) {
          handleLogoutRef.current('Sesi login telah berakhir. Silakan masuk kembali.');
          return null;
        }

        const data = (await res.json()) as T & { success: boolean; error?: string };
        if (!res.ok || !data.success) {
          toast({
            type: 'error',
            title: data.error || 'Terjadi kesalahan saat menyimpan data ke server.',
          });
          return null;
        }
        return data;
      } catch {
        toast({
          type: 'error',
          title: 'Gagal terhubung ke server database. Pastikan server sedang berjalan.',
        });
        return null;
      }
    },
    [authToken, toast]
  );

  const loadBootstrapData = useCallback(
    async (tokenOverride?: string, showLoader = false) => {
      const tokenToUse = tokenOverride || authToken;
      if (!tokenToUse) return;
      if (showLoader) setIsLoadingData(true);
      try {
        const res = await fetch('/api/bootstrap', {
          headers: { Authorization: `Bearer ${tokenToUse}` },
        });
        if (res.status === 401) {
          handleLogoutRef.current('Sesi login telah berakhir. Silakan masuk kembali.');
          return;
        }
        const data = await res.json();
        if (res.ok && data.success) {
          setDepartments(data.departments || []);
          setEmployees(data.employees || []);
          setTrips(data.trips || []);
          setHolidays(data.holidays || []);
          setExpenseStandards(data.expenseStandards || []);
          setActivityLogs(data.activityLogs || []);
        }
      } catch {
        toast({
          type: 'error',
          title: 'Gagal memuat data dari server database.',
        });
      } finally {
        if (showLoader) setIsLoadingData(false);
      }
    },
    [authToken, toast]
  );

  useEffect(() => {
    if (!authToken || !currentUser) return;
    loadBootstrapData(authToken, true);

    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        loadBootstrapData(authToken, false);
      }
    };

    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [authToken, currentUser, loadBootstrapData]);

  const appendActivityLog = async (payload: {
    category: ActivityLogCategory;
    action: ActivityLogAction;
    title: string;
    details?: string;
    bidangId?: string;
    bidangInisial?: string;
    bidangNama?: string;
  }) => {
    const data = await apiRequest<{ log?: ActivityLogEntry }>('/api/logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data?.log) {
      setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    }
  };

  const handleLoginSuccess = (token: string, user: AuthUser) => {
    lastActivityRef.current = Date.now();
    setAuthToken(token);
    setCurrentUser(user);
    setSessionNotice(null);
    setActiveTab('dashboard');
  };

  // Auto-logout if no user activity for 1 hour
  useEffect(() => {
    if (!currentUser || !authToken) return;

    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        handleLogoutRef.current(
          'Sesi berakhir otomatis karena tidak ada aktivitas selama 1 jam. Silakan login kembali.',
          `Auto-logout karena tidak aktif 1 jam (${currentUser.username})`
        );
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
      'pointerdown',
    ];

    for (const evt of activityEvents) {
      window.addEventListener(evt, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalId = window.setInterval(checkIdle, 15000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, markActive);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [currentUser, authToken]);

  // Trip Actions (Server-synced + Operator Bidang ownership + Server Anti-Bentrok)
  const handleSaveTrip = async (tripData: Omit<BusinessTrip, 'id' | 'createdAt'>, existingId?: string) => {
    const enforcedBidangId = operatorBidangId || tripData.bidangId;
    const payload = { ...tripData, bidangId: enforcedBidangId };

    if (existingId) {
      const data = await apiRequest<{ trip: BusinessTrip; log?: ActivityLogEntry }>(
        `/api/trips/${encodeURIComponent(existingId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
      if (!data) return;
      setTrips((prev) => prev.map((t) => (t.id === existingId ? data.trip : t)));
      if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
      toast({ type: 'success', title: `SPPD "${data.trip.namaKegiatan}" berhasil diperbarui.` });
    } else {
      const data = await apiRequest<{ trip: BusinessTrip; log?: ActivityLogEntry }>('/api/trips', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!data) return;
      setTrips((prev) => [...prev, data.trip]);
      if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
      toast({ type: 'success', title: `SPPD "${data.trip.namaKegiatan}" berhasil disimpan.` });
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    const targetTrip = trips.find((t) => t.id === tripId);
    const data = await apiRequest<{ log?: ActivityLogEntry }>(
      `/api/trips/${encodeURIComponent(tripId)}`,
      { method: 'DELETE' }
    );
    if (!data) return;

    setTrips((prev) => prev.filter((t) => t.id !== tripId));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    if (targetTrip) {
      toast({ type: 'info', title: `SPPD "${targetTrip.namaKegiatan}" telah dihapus.` });
    }
  };

  // Employee Master Handlers (Admin Only)
  const handleAddEmployee = async (empData: Omit<Employee, 'id'>) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ employee: Employee; log?: ActivityLogEntry }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(empData),
    });
    if (!data) return;
    setEmployees((prev) => [...prev, data.employee]);
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Pegawai "${data.employee.nama}" ditambahkan.` });
  };

  const handleUpdateEmployee = async (updatedEmp: Employee) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ employee: Employee; log?: ActivityLogEntry }>(
      `/api/employees/${encodeURIComponent(updatedEmp.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(updatedEmp),
      }
    );
    if (!data) return;
    setEmployees((prev) => prev.map((e) => (e.id === updatedEmp.id ? data.employee : e)));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Data pegawai "${data.employee.nama}" diperbarui.` });
  };

  const handleDeleteEmployee = async (empId: string) => {
    if (!isAdmin) return;
    const target = employees.find((e) => e.id === empId);
    const data = await apiRequest<{ log?: ActivityLogEntry }>(
      `/api/employees/${encodeURIComponent(empId)}`,
      { method: 'DELETE' }
    );
    if (!data) return;
    setEmployees((prev) => prev.filter((e) => e.id !== empId));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    if (target) {
      toast({ type: 'info', title: `Pegawai "${target.nama}" telah dihapus.` });
    }
  };

  const handleBulkImportEmployees = async (importedEmployees: Employee[]) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ employees: Employee[]; log?: ActivityLogEntry }>(
      '/api/employees/bulk',
      {
        method: 'POST',
        body: JSON.stringify({ employees: importedEmployees }),
      }
    );
    if (!data) return;
    setEmployees(data.employees);
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Data pegawai diperbarui (${data.employees.length} pegawai).` });
  };

  const handleBulkImportTrips = async (importedTrips: BusinessTrip[]) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ trips: BusinessTrip[]; log?: ActivityLogEntry }>(
      '/api/trips/bulk',
      {
        method: 'POST',
        body: JSON.stringify({ trips: importedTrips }),
      }
    );
    if (!data) return;
    setTrips(data.trips);
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Impor SPPD selesai (${data.trips.length} agenda tersimpan).` });
  };

  // Department Master Handlers (Admin Only)
  const handleAddDepartment = async (deptData: Omit<Department, 'id'>) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ department: Department; log?: ActivityLogEntry }>(
      '/api/departments',
      {
        method: 'POST',
        body: JSON.stringify(deptData),
      }
    );
    if (!data) return;
    setDepartments((prev) => [...prev, data.department]);
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Bidang "${data.department.nama}" ditambahkan.` });
  };

  const handleUpdateDepartment = async (updatedDept: Department) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ department: Department; log?: ActivityLogEntry }>(
      `/api/departments/${encodeURIComponent(updatedDept.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(updatedDept),
      }
    );
    if (!data) return;
    setDepartments((prev) => prev.map((d) => (d.id === updatedDept.id ? data.department : d)));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Bidang "${data.department.nama}" diperbarui.` });
  };

  const handleDeleteDepartment = async (deptId: string) => {
    if (!isAdmin) return;
    const target = departments.find((d) => d.id === deptId);
    const data = await apiRequest<{ log?: ActivityLogEntry }>(
      `/api/departments/${encodeURIComponent(deptId)}`,
      { method: 'DELETE' }
    );
    if (!data) return;
    setDepartments((prev) => prev.filter((d) => d.id !== deptId));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    if (target) {
      toast({ type: 'info', title: `Bidang "${target.nama}" telah dihapus.` });
    }
  };

  // Holiday Management Handlers (Admin Only)
  const handleSaveHoliday = async (entry: Omit<HolidayEntry, 'id'>) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ holiday: HolidayEntry; updated: boolean; log?: ActivityLogEntry }>(
      '/api/holidays',
      {
        method: 'POST',
        body: JSON.stringify(entry),
      }
    );
    if (!data) return;

    if (data.updated) {
      setHolidays((prev) =>
        prev.map((h) => (h.tanggal === data.holiday.tanggal ? data.holiday : h))
      );
      toast({ type: 'success', title: `Penanda tanggal merah (${data.holiday.tanggal}) diperbarui.` });
    } else {
      setHolidays((prev) => [...prev, data.holiday]);
      toast({ type: 'success', title: `Penanda tanggal merah (${data.holiday.tanggal}) ditambahkan.` });
    }
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
  };

  const handleDeleteHoliday = async (id: string) => {
    if (!isAdmin) return;
    const target = holidays.find((h) => h.id === id);
    const data = await apiRequest<{ log?: ActivityLogEntry }>(
      `/api/holidays/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!data) return;
    setHolidays((prev) => prev.filter((h) => h.id !== id));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    if (target) {
      toast({ type: 'info', title: `Penanda tanggal (${target.tanggal}) dihapus.` });
    }
  };

  // Standar Belanja Handlers (Admin Only)
  const handleAddExpenseStandard = async (item: Omit<ExpenseRegionCategory, 'id' | 'updatedAt'>) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ standard: ExpenseRegionCategory; log?: ActivityLogEntry }>(
      '/api/expense-standards',
      {
        method: 'POST',
        body: JSON.stringify(item),
      }
    );
    if (!data) return;
    setExpenseStandards((prev) => [...prev, data.standard]);
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Kategori wilayah "${data.standard.namaWilayah}" ditambahkan.` });
  };

  const handleUpdateExpenseStandard = async (updatedItem: ExpenseRegionCategory) => {
    if (!isAdmin) return;
    const data = await apiRequest<{ standard: ExpenseRegionCategory; log?: ActivityLogEntry }>(
      `/api/expense-standards/${encodeURIComponent(updatedItem.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(updatedItem),
      }
    );
    if (!data) return;
    setExpenseStandards((prev) =>
      prev.map((item) => (item.id === updatedItem.id ? data.standard : item))
    );
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    toast({ type: 'success', title: `Kategori wilayah "${data.standard.namaWilayah}" diperbarui.` });
  };

  const handleDeleteExpenseStandard = async (id: string) => {
    if (!isAdmin) return;
    const target = expenseStandards.find((item) => item.id === id);
    const data = await apiRequest<{ log?: ActivityLogEntry }>(
      `/api/expense-standards/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!data) return;
    setExpenseStandards((prev) => prev.filter((item) => item.id !== id));
    if (data.log) setActivityLogs((prev) => [data.log!, ...prev].slice(0, 500));
    if (target) {
      toast({ type: 'info', title: `Kategori wilayah "${target.namaWilayah}" telah dihapus.` });
    }
  };

  // Backup & Restore Handlers (Admin Only)
  const handleRecordBackup = async (fileName: string) => {
    if (!isAdmin) return;
    await appendActivityLog({
      category: 'sistem',
      action: 'Backup',
      title: `Mengunduh backup data (${fileName})`,
      details: `${departments.length} Bidang · ${employees.length} Pegawai · ${trips.length} SPPD · ${holidays.length} Tgl Merah · ${expenseStandards.length} Standar Belanja`,
    });
    toast({ type: 'success', title: `Backup "${fileName}" berhasil diunduh.` });
  };

  const handleRestoreBackup = async (payloadData: AppBackupPayload['data'], fileName: string) => {
    if (!isAdmin) return;
    const data = await apiRequest<{
      departments: Department[];
      employees: Employee[];
      trips: BusinessTrip[];
      holidays: HolidayEntry[];
      expenseStandards: ExpenseRegionCategory[];
      activityLogs: ActivityLogEntry[];
    }>('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ data: payloadData, fileName }),
    });
    if (!data) return;

    setDepartments(data.departments || []);
    setEmployees(data.employees || []);
    setTrips(data.trips || []);
    setHolidays(data.holidays || []);
    setExpenseStandards(data.expenseStandards || []);
    setActivityLogs(data.activityLogs || []);
    toast({ type: 'success', title: `Data berhasil dipulihkan dari "${fileName}".` });
  };

  const handleClearLogs = async () => {
    if (!isAdmin) return;
    const data = await apiRequest('/api/logs', { method: 'DELETE' });
    if (!data) return;
    setActivityLogs([]);
    toast({ type: 'info', title: 'Riwayat log aktivitas telah dibersihkan.' });
  };

  // Interactive Calendar Cell Click Handlers
  const handleSelectDate = (dateKey: string) => {
    setSelectedDayDateKey(dateKey);
    setIsDayDetailsOpen(true);
  };

  const handleAddTripToDate = (dateKey: string) => {
    setInitialDateForTrip(dateKey);
    setTripToEdit(null);
    setIsTripFormOpen(true);
  };

  const handleSelectTrip = (trip: BusinessTrip) => {
    setSelectedTrip(trip);
    setIsTripDetailOpen(true);
  };

  const handleEditTrip = (trip: BusinessTrip) => {
    if (operatorBidangId && trip.bidangId !== operatorBidangId) return;
    setTripToEdit(trip);
    setIsTripFormOpen(true);
  };

  const handleQuickAssignFromChecker = (employeeId: string, date: string) => {
    setInitialDateForTrip(date);
    setTripToEdit(null);
    setIsTripFormOpen(true);
  };

  if (!currentUser || !authToken) {
    return (
      <LoginPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        sessionNotice={sessionNotice}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  if (isLoadingData) {
    return (
      <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-10 h-10 rounded-full border-3 border-indigo-200 border-t-indigo-600 animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Memuat data dari server database...
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Menyinkronkan jadwal perjalanan dinas, pegawai, dan standar belanja
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex font-sans transition-colors duration-200">
      
      {/* 1. Left Navigation Sidebar */}
      <Sidebar
        activeTab={effectiveTab}
        onSelectTab={(tab) => {
          if (!isAdmin && (tab === 'pegawai' || tab === 'bidang' || tab === 'operator')) {
            return;
          }
          setActiveTab(tab);
        }}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        employeeCount={employees.length}
        departmentCount={departments.length}
        departments={departments}
        currentUser={currentUser}
        onLogout={() => handleLogout()}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        logCount={
          isAdmin
            ? activityLogs.length
            : activityLogs.filter((l) => l.actorUsername === currentUser.username).length
        }
        expenseStandardCount={expenseStandards.length}
        onOpenBackupRestore={isAdmin ? () => setIsBackupRestoreOpen(true) : undefined}
      />

      {/* 2. Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">

        {/* View 1: DASHBOARD (Halaman Utama) */}
        {effectiveTab === 'dashboard' && (
          <>
            <CalendarHeader
              currentDate={currentDate}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onToday={handleToday}
              onSelectDate={setCurrentDate}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              selectedBidangId={selectedBidangId}
              onSelectBidangId={setSelectedBidangId}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployeeId={setSelectedEmployeeId}
              selectedAsnStatus={selectedAsnStatus}
              onSelectAsnStatus={setSelectedAsnStatus}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              departments={departments}
              employees={employees}
              onOpenNewTripModal={() => {
                setTripToEdit(null);
                setInitialDateForTrip(formatDateKey(new Date()));
                setIsTripFormOpen(true);
              }}
              onOpenCheckerModal={() => setIsCheckerOpen(true)}
              onPrintReport={() => setIsPrintReportOpen(true)}
              onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
              isAdmin={isAdmin}
              holidayCount={holidays.length}
              onOpenHolidayModal={() => setIsHolidayModalOpen(true)}
            />

            <main className="flex-1 max-w-[1760px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
              {/* Statistics & Anti-Bentrok Health Bar */}
              <StatsSummary
                currentDate={currentDate}
                trips={trips}
                departments={departments}
                employees={employees}
              />

              {/* Compact Legend / Info Bar */}
              <div className="bg-white dark:bg-slate-900 rounded-xl px-3.5 py-2 mb-3 border border-slate-200 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2.5 flex-wrap text-xs transition-colors print:hidden">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-semibold text-slate-600 dark:text-slate-400 mr-0.5">Bidang:</span>
                  {departments.map(dept => (
                    <span
                      key={dept.id}
                      title={dept.nama}
                      style={getDeptBadgeStyle(dept)}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded shadow-2xs cursor-help ${dept.color.badgeBg}`}
                    >
                      {dept.inisial}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-3 flex-wrap text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1 text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-indigo-600 inline-block" />
                    <span>Hari Ini</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                    <span>Libur / Tgl Merah</span>
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 pl-2 border-l border-slate-200 dark:border-slate-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                    <span>Proteksi Anti-Bentrok Aktif</span>
                  </span>
                </div>
              </div>

              {/* Calendar Core Display */}
              <CalendarView
                currentDate={currentDate}
                trips={filteredTrips}
                departments={departments}
                employees={employees}
                holidays={holidays}
                viewMode={viewMode}
                onSelectDate={handleSelectDate}
                onSelectTrip={handleSelectTrip}
                onAddTripToDate={handleAddTripToDate}
                onChangeDate={setCurrentDate}
                onSwitchToListView={() => setViewMode('list')}
              />
            </main>
          </>
        )}

        {/* View 2: MATRIKS SPPD */}
        {effectiveTab === 'matriks' && (
          <MatrixView
            trips={trips}
            departments={departments}
            employees={employees}
            holidays={holidays}
            initialDate={currentDate}
            onSelectTrip={handleSelectTrip}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
            onBulkImportTrips={isAdmin ? handleBulkImportTrips : undefined}
            lockedBidangId={operatorBidangId}
          />
        )}

        {/* View 2b: STANDAR BELANJA (Admin Input / Operator Read-Only) */}
        {effectiveTab === 'standar-belanja' && (
          <StandarBelanjaView
            standards={expenseStandards}
            isAdmin={isAdmin}
            onAddStandard={handleAddExpenseStandard}
            onUpdateStandard={handleUpdateExpenseStandard}
            onDeleteStandard={handleDeleteExpenseStandard}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          />
        )}

        {/* View 3: LOG AKTIVITAS & BEBAN TUGAS */}
        {effectiveTab === 'log' && (
          <LogView
            logs={activityLogs}
            trips={trips}
            employees={employees}
            departments={departments}
            isAdmin={isAdmin}
            currentUsername={currentUser.username}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
            onClearLogs={handleClearLogs}
          />
        )}

        {/* View 4: PEGAWAI (Admin Only) */}
        {isAdmin && effectiveTab === 'pegawai' && (
          <EmployeeView
            employees={employees}
            departments={departments}
            allTrips={trips}
            onAddEmployee={handleAddEmployee}
            onUpdateEmployee={handleUpdateEmployee}
            onDeleteEmployee={handleDeleteEmployee}
            onBulkImportEmployees={handleBulkImportEmployees}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          />
        )}

        {/* View 5: BIDANG (Admin Only) */}
        {isAdmin && effectiveTab === 'bidang' && (
          <DepartmentView
            departments={departments}
            allTrips={trips}
            employees={employees}
            onAddDepartment={handleAddDepartment}
            onUpdateDepartment={handleUpdateDepartment}
            onDeleteDepartment={handleDeleteDepartment}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          />
        )}

        {/* View 6: OPERATOR (Admin Only) */}
        {isAdmin && effectiveTab === 'operator' && (
          <OperatorView
            authToken={authToken}
            currentUsername={currentUser.username}
            departments={departments}
            onUnauthorized={() =>
              handleLogout('Sesi Administrator berakhir. Silakan login kembali.')
            }
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
            onLogActivity={(payload) => appendActivityLog(payload)}
          />
        )}

        {/* Footer */}
        <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-3 mt-auto transition-colors print:hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-xs text-slate-500 dark:text-slate-400">
            <p>
              Sistem Pengecekan & Kalender Perjalanan Dinas (SIM-SPPD) v0.1 • Proteksi Kesalahan Jadwal Harian
            </p>
          </div>
        </footer>
      </div>

      {/* MODALS */}
      {/* 1. Trip Form Modal (Create / Edit with strict anti-bentrok & bidang lock validation) */}
      <TripFormModal
        isOpen={isTripFormOpen}
        onClose={() => setIsTripFormOpen(false)}
        onSave={handleSaveTrip}
        initialDate={initialDateForTrip}
        tripToEdit={tripToEdit}
        departments={departments}
        employees={employees}
        allTrips={trips}
        holidays={holidays}
        lockedBidangId={operatorBidangId}
      />

      {/* 2. Day Details Modal (View day events & availability matrix) */}
      <DayDetailsModal
        isOpen={isDayDetailsOpen}
        onClose={() => setIsDayDetailsOpen(false)}
        dateKey={selectedDayDateKey}
        trips={trips}
        departments={departments}
        employees={employees}
        holiday={selectedDayDateKey ? holidaysMap.get(selectedDayDateKey) : undefined}
        isAdmin={isAdmin}
        onSaveHoliday={handleSaveHoliday}
        onDeleteHoliday={handleDeleteHoliday}
        onSelectTrip={handleSelectTrip}
        onAddTripToDate={handleAddTripToDate}
      />

      {/* 3. Trip Detail Modal (Full SPPD view, print, edit, delete) */}
      <TripDetailModal
        isOpen={isTripDetailOpen}
        onClose={() => setIsTripDetailOpen(false)}
        trip={selectedTrip}
        departments={departments}
        employees={employees}
        onEdit={handleEditTrip}
        onDelete={handleDeleteTrip}
        canModify={isAdmin || !selectedTrip || selectedTrip.bidangId === operatorBidangId}
      />

      {/* 4. Quick Availability & Conflict Checker Tool */}
      <QuickAvailabilityCheckerModal
        isOpen={isCheckerOpen}
        onClose={() => setIsCheckerOpen(false)}
        trips={trips}
        departments={departments}
        employees={employees}
        onQuickAssign={handleQuickAssignFromChecker}
        onSelectTrip={handleSelectTrip}
      />

      {/* 5. Printable Monthly Recap Modal */}
      <PrintReportModal
        isOpen={isPrintReportOpen}
        onClose={() => setIsPrintReportOpen(false)}
        currentDate={currentDate}
        trips={trips}
        departments={departments}
        employees={employees}
      />

      {/* 6. Admin Only: Penanda Tanggal Merah */}
      {isAdmin && (
        <HolidayManagementModal
          isOpen={isHolidayModalOpen}
          onClose={() => setIsHolidayModalOpen(false)}
          holidays={holidays}
          onSaveHoliday={handleSaveHoliday}
          onDeleteHoliday={handleDeleteHoliday}
        />
      )}

      {/* 10. Admin Only: Backup & Restore Data (Satu Klik) */}
      {isAdmin && (
        <BackupRestoreModal
          isOpen={isBackupRestoreOpen}
          onClose={() => setIsBackupRestoreOpen(false)}
          departments={departments}
          employees={employees}
          trips={trips}
          holidays={holidays}
          activityLogs={activityLogs}
          expenseStandards={expenseStandards}
          onRestoreBackup={handleRestoreBackup}
          onRecordBackup={handleRecordBackup}
        />
      )}

    </div>
  );
}
