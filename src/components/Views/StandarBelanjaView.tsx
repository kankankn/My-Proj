import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Wallet,
  MapPin,
  Globe,
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Download,
  Calculator,
  Menu,
  Eye,
  Check,
  Printer,
} from 'lucide-react';
import { ExpenseRegionCategory, ExpenseScope } from '../../types/trip';
import { useFeedback } from '../UI/FeedbackProvider';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface StandarBelanjaViewProps {
  standards: ExpenseRegionCategory[];
  isAdmin: boolean;
  onAddStandard: (item: Omit<ExpenseRegionCategory, 'id' | 'updatedAt'>) => void;
  onUpdateStandard: (item: ExpenseRegionCategory) => void;
  onDeleteStandard: (id: string) => void;
  onToggleSidebar?: () => void;
}

type PaymentCategory = 'asn' | 'non-asn';

const CURRENCY_FORMATTER = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

function formatRupiah(amount: number): string {
  return CURRENCY_FORMATTER.format(Number.isFinite(amount) ? amount : 0);
}

interface WilayahTarifModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialScope: ExpenseScope;
  itemToEdit: ExpenseRegionCategory | null;
  onSubmit: (data: Omit<ExpenseRegionCategory, 'id' | 'updatedAt'>, existingId?: string) => void;
}

const WilayahTarifModal: React.FC<WilayahTarifModalProps> = ({
  isOpen,
  onClose,
  initialScope,
  itemToEdit,
  onSubmit,
}) => {
  const [scope, setScope] = useState<ExpenseScope>(initialScope);
  const [kodeWilayah, setKodeWilayah] = useState('');
  const [namaWilayah, setNamaWilayah] = useState('');
  const [daftarLokasi, setDaftarLokasi] = useState<string[]>([]);
  const [lokasiInput, setLokasiInput] = useState('');
  const [tarifAsn, setTarifAsn] = useState('');
  const [tarifNonAsn, setTarifNonAsn] = useState('');
  const [satuan, setSatuan] = useState<'OH' | 'Perjalanan'>('OH');
  const [keterangan, setKeterangan] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEscapeKey(isOpen, onClose);

  React.useEffect(() => {
    if (!isOpen) return;
    if (itemToEdit) {
      setScope(itemToEdit.scope);
      setKodeWilayah(itemToEdit.kodeWilayah || '');
      setNamaWilayah(itemToEdit.namaWilayah);
      setDaftarLokasi(itemToEdit.daftarLokasi);
      setLokasiInput('');
      setTarifAsn(String(itemToEdit.tarifAsn));
      setTarifNonAsn(String(itemToEdit.tarifNonAsn));
      setSatuan(itemToEdit.satuan || 'OH');
      setKeterangan(itemToEdit.keterangan || '');
    } else {
      setScope(initialScope);
      setKodeWilayah('');
      setNamaWilayah('');
      setDaftarLokasi([]);
      setLokasiInput('');
      setTarifAsn('');
      setTarifNonAsn('');
      setSatuan('OH');
      setKeterangan('');
    }
    setFormError(null);
  }, [isOpen, itemToEdit, initialScope]);

  if (!isOpen) return null;

  const isDalamDaerah = scope === 'dalam-daerah';
  const lokasiLabel = isDalamDaerah ? 'Kecamatan' : 'Kota / Kabupaten';

  const parseAndAddLocations = (rawText: string, existing: string[]): string[] => {
    const tokens = rawText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return existing;

    const existingLower = new Set(existing.map((x) => x.toLowerCase()));
    const next = [...existing];
    for (const token of tokens) {
      if (!existingLower.has(token.toLowerCase())) {
        next.push(token);
        existingLower.add(token.toLowerCase());
      }
    }
    return next;
  };

  const handleAddLokasi = () => {
    if (!lokasiInput.trim()) return;
    setDaftarLokasi((prev) => parseAndAddLocations(lokasiInput, prev));
    setLokasiInput('');
    setFormError(null);
  };

  const handleLokasiKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddLokasi();
    }
  };

  const handleRemoveLokasi = (index: number) => {
    setDaftarLokasi((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalLocations = parseAndAddLocations(lokasiInput, daftarLokasi);
    const parsedAsn = Number(tarifAsn.replace(/[^\d]/g, ''));
    const parsedNonAsn = Number(tarifNonAsn.replace(/[^\d]/g, ''));

    if (!namaWilayah.trim()) {
      setFormError('Nama kategori wilayah wajib diisi.');
      return;
    }
    if (finalLocations.length === 0) {
      setFormError(`Minimal masukkan 1 nama ${lokasiLabel.toLowerCase()} pada wilayah ini.`);
      return;
    }
    if (!Number.isFinite(parsedAsn) || parsedAsn < 0 || tarifAsn.trim() === '') {
      setFormError('Tarif pembayaran untuk kategori ASN (PNS, PPPK, PPPK PW) wajib diisi.');
      return;
    }
    if (!Number.isFinite(parsedNonAsn) || parsedNonAsn < 0 || tarifNonAsn.trim() === '') {
      setFormError('Tarif pembayaran untuk kategori Non ASN/Lainnya wajib diisi.');
      return;
    }

    onSubmit(
      {
        scope,
        kodeWilayah: kodeWilayah.trim().toUpperCase() || undefined,
        namaWilayah: namaWilayah.trim(),
        daftarLokasi: finalLocations,
        tarifAsn: parsedAsn,
        tarifNonAsn: parsedNonAsn,
        satuan,
        keterangan: keterangan.trim() || undefined,
      },
      itemToEdit?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wilayah-tarif-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden text-slate-800 dark:text-slate-100"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="wilayah-tarif-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white truncate"
              >
                {itemToEdit ? 'Ubah Kategori Wilayah & Tarif' : 'Tambah Kategori Wilayah & Tarif'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Tetapkan daftar {lokasiLabel.toLowerCase()} dan tarif ASN vs Non ASN/Lainnya per wilayah
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {formError}
            </div>
          )}

          {/* Jenis Perjalanan (Dalam / Luar Daerah) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Jenis Perjalanan Dinas
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setScope('dalam-daerah')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  scope === 'dalam-daerah'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Dalam Daerah (Kecamatan)</span>
              </button>
              <button
                type="button"
                onClick={() => setScope('luar-daerah')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  scope === 'luar-daerah'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Luar Daerah (Kota / Kab)</span>
              </button>
            </div>
          </div>

          {/* Kode & Nama Kategori Wilayah */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kode Wilayah
              </label>
              <input
                type="text"
                value={kodeWilayah}
                onChange={(e) => setKodeWilayah(e.target.value)}
                placeholder={isDalamDaerah ? 'Contoh: DD-I' : 'Contoh: LD-A'}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Kategori Wilayah <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={namaWilayah}
                onChange={(e) => setNamaWilayah(e.target.value)}
                placeholder={
                  isDalamDaerah
                    ? 'Contoh: Wilayah I (Kecamatan Dalam Kota)'
                    : 'Contoh: Wilayah A (Provinsi Jawa Barat)'
                }
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          {/* Multi-input Kota / Kecamatan */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Daftar {lokasiLabel} dalam Wilayah Ini <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {daftarLokasi.length} {lokasiLabel.toLowerCase()}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={lokasiInput}
                onChange={(e) => setLokasiInput(e.target.value)}
                onKeyDown={handleLokasiKeyDown}
                placeholder={
                  isDalamDaerah
                    ? 'Ketik nama kecamatan (pisahkan koma atau Enter)...'
                    : 'Ketik nama kota/kabupaten (pisahkan koma atau Enter)...'
                }
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              />
              <button
                type="button"
                onClick={handleAddLokasi}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Satu wilayah bisa memuat banyak {lokasiLabel.toLowerCase()}. Anda dapat menempel beberapa nama sekaligus dipisah koma.
            </p>

            {daftarLokasi.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 max-h-36 overflow-y-auto">
                {daftarLokasi.map((loc, idx) => (
                  <span
                    key={`${loc}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span>{loc}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveLokasi(idx)}
                      aria-label={`Hapus ${loc}`}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 2 Kategori Pembayaran: ASN & Non ASN/Lainnya */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tarif ASN (PNS, PPPK, PPPK PW) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Rp
                </span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={tarifAsn}
                  onChange={(e) => setTarifAsn(e.target.value)}
                  placeholder="0"
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
              {tarifAsn !== '' && Number(tarifAsn) >= 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Terformat: <strong className="text-slate-700 dark:text-slate-200">{formatRupiah(Number(tarifAsn))}</strong> / {satuan}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tarif Non ASN / Lainnya <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Rp
                </span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={tarifNonAsn}
                  onChange={(e) => setTarifNonAsn(e.target.value)}
                  placeholder="0"
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
              {tarifNonAsn !== '' && Number(tarifNonAsn) >= 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Terformat: <strong className="text-slate-700 dark:text-slate-200">{formatRupiah(Number(tarifNonAsn))}</strong> / {satuan}
                </p>
              )}
            </div>
          </div>

          {/* Satuan & Keterangan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Satuan Biaya
              </label>
              <select
                value={satuan}
                onChange={(e) => setSatuan(e.target.value as 'OH' | 'Perjalanan')}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="OH">Orang / Hari (OH)</option>
                <option value="Perjalanan">Per Perjalanan</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Keterangan / Catatan Kebijakan (Opsional)
              </label>
              <input
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Contoh: Sesuai Standar Biaya Umum Tahun 2026..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{itemToEdit ? 'Simpan Perubahan' : 'Simpan Kategori Wilayah'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const StandarBelanjaView: React.FC<StandarBelanjaViewProps> = ({
  standards,
  isAdmin,
  onAddStandard,
  onUpdateStandard,
  onDeleteStandard,
  onToggleSidebar,
}) => {
  const { confirm, toast } = useFeedback();

  const [activeScope, setActiveScope] = useState<ExpenseScope>('dalam-daerah');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExpenseRegionCategory | null>(null);

  // Quick Cost Estimator state
  const [showEstimator, setShowEstimator] = useState(false);
  const [estWilayahId, setEstWilayahId] = useState<string>('');
  const [estPaymentCat, setEstPaymentCat] = useState<PaymentCategory>('asn');
  const [estDays, setEstDays] = useState<number>(1);
  const [estPeople, setEstPeople] = useState<number>(1);

  const dalamDaerahList = useMemo(
    () => standards.filter((s) => s.scope === 'dalam-daerah'),
    [standards]
  );
  const luarDaerahList = useMemo(
    () => standards.filter((s) => s.scope === 'luar-daerah'),
    [standards]
  );

  const scopeItems = activeScope === 'dalam-daerah' ? dalamDaerahList : luarDaerahList;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scopeItems;
    return scopeItems.filter((item) => {
      const matchName = item.namaWilayah.toLowerCase().includes(q);
      const matchCode = item.kodeWilayah ? item.kodeWilayah.toLowerCase().includes(q) : false;
      const matchDesc = item.keterangan ? item.keterangan.toLowerCase().includes(q) : false;
      const matchLokasi = item.daftarLokasi.some((loc) => loc.toLowerCase().includes(q));
      return matchName || matchCode || matchDesc || matchLokasi;
    });
  }, [scopeItems, searchQuery]);

  const totalLocationsInScope = useMemo(
    () => scopeItems.reduce((sum, item) => sum + item.daftarLokasi.length, 0),
    [scopeItems]
  );

  const rateStats = useMemo(() => {
    if (scopeItems.length === 0) return null;
    const asnRates = scopeItems.map((i) => i.tarifAsn);
    const nonAsnRates = scopeItems.map((i) => i.tarifNonAsn);
    return {
      minAsn: Math.min(...asnRates),
      maxAsn: Math.max(...asnRates),
      minNonAsn: Math.min(...nonAsnRates),
      maxNonAsn: Math.max(...nonAsnRates),
    };
  }, [scopeItems]);

  // Sync estimator selected wilayah when switching scope or items change
  const selectedEstWilayah = useMemo(() => {
    const match = scopeItems.find((i) => i.id === estWilayahId);
    return match || scopeItems[0] || null;
  }, [scopeItems, estWilayahId]);

  const estimatedTotal = useMemo(() => {
    if (!selectedEstWilayah) return 0;
    const unitRate =
      estPaymentCat === 'asn' ? selectedEstWilayah.tarifAsn : selectedEstWilayah.tarifNonAsn;
    const safeDays = Math.max(1, estDays || 1);
    const safePeople = Math.max(1, estPeople || 1);
    return selectedEstWilayah.satuan === 'Perjalanan'
      ? unitRate * safePeople
      : unitRate * safeDays * safePeople;
  }, [selectedEstWilayah, estPaymentCat, estDays, estPeople]);

  const handleOpenAdd = () => {
    if (!isAdmin) return;
    setEditingItem(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: ExpenseRegionCategory) => {
    if (!isAdmin) return;
    setEditingItem(item);
    setIsModalOpen(true);
  };

  const handleModalSubmit = (
    data: Omit<ExpenseRegionCategory, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (!isAdmin) return;
    if (existingId && editingItem) {
      onUpdateStandard({
        ...editingItem,
        ...data,
        updatedAt: new Date().toISOString(),
      });
    } else {
      onAddStandard(data);
    }
    setActiveScope(data.scope);
    setEditingItem(null);
  };

  const handleDelete = async (item: ExpenseRegionCategory) => {
    if (!isAdmin) return;
    const ok = await confirm({
      title: 'Hapus Kategori Wilayah?',
      message: `Yakin ingin menghapus "${item.namaWilayah}" beserta ${item.daftarLokasi.length} cakupan lokasi di dalamnya?`,
      confirmLabel: 'Hapus Wilayah',
      cancelLabel: 'Batal',
      variant: 'danger',
    });
    if (ok) {
      onDeleteStandard(item.id);
    }
  };

  const handleExportExcel = () => {
    const scopeLabel = activeScope === 'dalam-daerah' ? 'Dalam Daerah' : 'Luar Daerah';
    const lokasiHeader = activeScope === 'dalam-daerah' ? 'Daftar Kecamatan' : 'Daftar Kota / Kabupaten';

    const rows = filteredItems.map((item, idx) => ({
      No: idx + 1,
      Jenis: scopeLabel,
      'Kode Wilayah': item.kodeWilayah || '-',
      'Kategori Wilayah': item.namaWilayah,
      [lokasiHeader]: item.daftarLokasi.join(', '),
      'Jumlah Lokasi': item.daftarLokasi.length,
      'Tarif ASN (PNS, PPPK, PPPK PW)': item.tarifAsn,
      'Tarif Non ASN / Lainnya': item.tarifNonAsn,
      Satuan: item.satuan === 'Perjalanan' ? 'Per Perjalanan' : 'Orang/Hari (OH)',
      Keterangan: item.keterangan || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 14 },
      { wch: 32 },
      { wch: 48 },
      { wch: 14 },
      { wch: 28 },
      { wch: 24 },
      { wch: 18 },
      { wch: 40 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, scopeLabel);
    const fileName = `Standar_Belanja_${scopeLabel.replace(/\s+/g, '_')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    toast({ type: 'success', title: `Daftar standar belanja ${scopeLabel} berhasil diekspor.` });
  };

  const isDalamDaerah = activeScope === 'dalam-daerah';
  const lokasiTitle = isDalamDaerah ? 'Daftar Kecamatan' : 'Daftar Kota / Kabupaten';
  const lokasiUnit = isDalamDaerah ? 'kecamatan' : 'kota/kab';

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Unified Sticky Header */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-xs transition-colors print:hidden">
        <div className="max-w-[1760px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Left: Sidebar Toggle + Icon + Title */}
            <div className="flex items-center gap-2.5 min-w-0">
              {onToggleSidebar && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  className="p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 shadow-2xs transition-colors cursor-pointer shrink-0"
                  aria-label="Geser / Tutup Menu Samping"
                  title="Sembunyikan / Tampilkan Menu Samping (Perlebar Layar)"
                >
                  <Menu className="w-5 h-5" />
                </button>
              )}

              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Standar Belanja Perjalanan Dinas
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isAdmin
                    ? 'Kelola tarif Dalam & Luar Daerah berdasarkan kategori wilayah serta status ASN dan Non ASN'
                    : 'Referensi resmi tarif perjalanan dinas Dalam & Luar Daerah (Mode Lihat Operator)'}
                </p>
              </div>
            </div>

            {/* Right: Header Actions */}
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {!isAdmin && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl whitespace-nowrap shrink-0">
                  <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Hanya Lihat (Operator)</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setShowEstimator((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showEstimator
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Simulasi Biaya</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cetak</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Ekspor Excel</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Tambah Wilayah</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1760px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
        {/* Print-only Header */}
        <div className="hidden print:block pb-3 mb-3 border-b-2 border-slate-900 text-center">
          <h2 className="text-base font-bold uppercase tracking-wide">
            STANDAR BELANJA PERJALANAN DINAS — {isDalamDaerah ? 'DALAM DAERAH' : 'LUAR DAERAH'}
          </h2>
          <p className="text-xs text-slate-600">
            Tarif Kategori Wilayah untuk ASN (PNS, PPPK, PPPK PW) dan Non ASN/Lainnya
          </p>
        </div>

        {/* Sub-Tabs (Dalam Daerah / Luar Daerah) + Search */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setActiveScope('dalam-daerah')}
              className={`flex-1 md:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeScope === 'dalam-daerah'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Dalam Daerah</span>
              <span className="text-[11px] font-mono tabular-nums opacity-75">
                ({dalamDaerahList.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScope('luar-daerah')}
              className={`flex-1 md:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeScope === 'luar-daerah'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Luar Daerah</span>
              <span className="text-[11px] font-mono tabular-nums opacity-75">
                ({luarDaerahList.length})
              </span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative flex-1 md:max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isDalamDaerah
                  ? 'Cari kategori wilayah atau nama kecamatan...'
                  : 'Cari kategori wilayah atau nama kota/kabupaten...'
              }
              className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Kategori Wilayah ({isDalamDaerah ? 'Dalam Daerah' : 'Luar Daerah'})
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {scopeItems.length}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                wilayah ditetapkan
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Cakupan {isDalamDaerah ? 'Kecamatan' : 'Kota / Kabupaten'}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {totalLocationsInScope}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {lokasiUnit} terdaftar
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-3 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Rentang Tarif ASN / Non ASN
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white tabular-nums leading-snug">
              {rateStats ? (
                <>
                  <div>
                    ASN: {formatRupiah(rateStats.minAsn)}
                    {rateStats.maxAsn !== rateStats.minAsn
                      ? ` – ${formatRupiah(rateStats.maxAsn)}`
                      : ''}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                    Non ASN: {formatRupiah(rateStats.minNonAsn)}
                    {rateStats.maxNonAsn !== rateStats.minNonAsn
                      ? ` – ${formatRupiah(rateStats.maxNonAsn)}`
                      : ''}
                  </div>
                </>
              ) : (
                <span className="text-slate-400 dark:text-slate-500 font-normal">
                  Belum ada data tarif
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Cost Simulator (Optional Panel) */}
        {showEstimator && scopeItems.length > 0 && selectedEstWilayah && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-indigo-200 dark:border-indigo-900/70 shadow-2xs space-y-3 print:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                  Simulasi Hitung Biaya Perjalanan ({isDalamDaerah ? 'Dalam Daerah' : 'Luar Daerah'})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEstimator(false)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Pilih Wilayah Tujuan
                </label>
                <select
                  value={selectedEstWilayah.id}
                  onChange={(e) => setEstWilayahId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                >
                  {scopeItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.kodeWilayah ? `[${item.kodeWilayah}] ` : ''}
                      {item.namaWilayah} ({item.daftarLokasi.length} {lokasiUnit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Kategori Pembayaran
                </label>
                <select
                  value={estPaymentCat}
                  onChange={(e) => setEstPaymentCat(e.target.value as PaymentCategory)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                >
                  <option value="asn">ASN (PNS, PPPK, PPPK PW)</option>
                  <option value="non-asn">Non ASN / Lainnya</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {selectedEstWilayah.satuan === 'Perjalanan' ? 'Hari (Info)' : 'Jml Hari'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={selectedEstWilayah.satuan === 'Perjalanan'}
                    value={estDays}
                    onChange={(e) => setEstDays(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Personil
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={estPeople}
                    onChange={(e) => setEstPeople(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  Total Estimasi
                </div>
                <div className="text-sm font-extrabold font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                  {formatRupiah(estimatedTotal)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Standar Belanja Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                  <th className="py-3 px-4 w-12 text-center">No</th>
                  <th className="py-3 px-4 min-w-52">Kategori Wilayah</th>
                  <th className="py-3 px-4 min-w-72">{lokasiTitle}</th>
                  <th className="py-3 px-4 text-right min-w-44 whitespace-nowrap">
                    ASN (PNS, PPPK, PPPK PW)
                  </th>
                  <th className="py-3 px-4 text-right min-w-40 whitespace-nowrap">
                    Non ASN / Lainnya
                  </th>
                  {isAdmin && (
                    <th className="py-3 px-4 text-center w-24 print:hidden">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 6 : 5}
                      className="py-12 px-4 text-center text-slate-500 dark:text-slate-400"
                    >
                      <div className="max-w-sm mx-auto space-y-2">
                        <p className="text-xs font-medium">
                          {searchQuery
                            ? `Tidak ada kategori wilayah atau ${lokasiUnit} yang cocok dengan "${searchQuery}".`
                            : `Belum ada standar belanja untuk kategori ${
                                isDalamDaerah ? 'Dalam Daerah' : 'Luar Daerah'
                              }.`}
                        </p>
                        {isAdmin && !searchQuery && (
                          <button
                            type="button"
                            onClick={handleOpenAdd}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Kategori Wilayah Pertama</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => {
                    const q = searchQuery.trim().toLowerCase();
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top"
                      >
                        <td className="py-3.5 px-4 text-center font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            {item.kodeWilayah && (
                              <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                {item.kodeWilayah}
                              </span>
                            )}
                            {item.kodeWilayah && (
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                            )}
                            <span className="font-bold text-slate-900 dark:text-white">
                              {item.namaWilayah}
                            </span>
                          </div>
                          {item.keterangan && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                              {item.keterangan}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {item.daftarLokasi.map((lokasi, locIdx) => {
                              const isHighlighted = q && lokasi.toLowerCase().includes(q);
                              return (
                                <span
                                  key={`${item.id}-loc-${locIdx}`}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    isHighlighted
                                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 font-semibold'
                                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {lokasi}
                                </span>
                              );
                            })}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5 tabular-nums">
                            {item.daftarLokasi.length} {lokasiUnit} tercakup
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                            {formatRupiah(item.tarifAsn)}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            / {item.satuan === 'Perjalanan' ? 'Perjalanan' : 'Orang Hari (OH)'}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                            {formatRupiah(item.tarifNonAsn)}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            / {item.satuan === 'Perjalanan' ? 'Perjalanan' : 'Orang Hari (OH)'}
                          </div>
                        </td>

                        {isAdmin && (
                          <td className="py-3.5 px-4 text-center whitespace-nowrap print:hidden">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                title="Ubah kategori wilayah & tarif"
                                aria-label={`Ubah ${item.namaWilayah}`}
                                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                title="Hapus kategori wilayah"
                                aria-label={`Hapus ${item.namaWilayah}`}
                                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Add / Edit Modal (Admin Only) */}
      {isAdmin && (
        <WilayahTarifModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingItem(null);
          }}
          initialScope={activeScope}
          itemToEdit={editingItem}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  );
};
