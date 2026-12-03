import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  initStore,
  getStorageInfo,
  hashPassword,
  verifyPassword,
  sanitizeUser,
  getAllUsers,
  findUserByUsername,
  findUserById,
  updateUserPassword,
  createOperatorUser,
  updateOperatorUser,
  deleteOperatorUser,
  getBootstrapData,
  insertActivityLog,
  clearAllActivityLogs,
  saveTripRecord,
  deleteTripRecord,
  bulkReplaceTrips,
  saveDepartmentRecord,
  deleteDepartmentRecord,
  saveEmployeeRecord,
  deleteEmployeeRecord,
  bulkReplaceEmployees,
  upsertHolidayRecord,
  deleteHolidayRecord,
  saveExpenseStandardRecord,
  deleteExpenseStandardRecord,
  restoreFullBackup,
} from './server/store.ts';
import type { PublicUser, StoredUser } from './server/store.ts';
import type {
  ActivityLogAction,
  ActivityLogCategory,
  ActivityLogEntry,
  BusinessTrip,
  Department,
  Employee,
  ExpenseRegionCategory,
  HolidayEntry,
} from './server/seedData.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 jam

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

function signSessionToken(user: StoredUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      username: user.username,
      role: user.role,
      bidangId: user.bidangId || null,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
    'utf-8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(sigB64, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return { sub: decoded.sub, exp: decoded.exp };
  } catch {
    return null;
  }
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Autentikasi diperlukan. Silakan login terlebih dahulu.',
      });
    }

    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (!verified) {
      return res.status(401).json({
        success: false,
        error: 'Sesi login telah berakhir atau tidak valid. Silakan masuk kembali.',
      });
    }

    const user = await findUserById(verified.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        error: 'Akun tidak ditemukan atau sedang dinonaktifkan.',
      });
    }

    req.authUser = sanitizeUser(user);
    next();
  } catch (err) {
    console.error('Auth error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memverifikasi sesi login.' });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Akses ditolak. Fitur ini hanya tersedia untuk Administrator.',
    });
  }
  next();
}

function createLogEntry(
  actor: PublicUser,
  payload: {
    category: ActivityLogCategory;
    action: ActivityLogAction;
    title: string;
    details?: string;
    bidangId?: string;
    bidangInisial?: string;
    bidangNama?: string;
  }
): ActivityLogEntry {
  return {
    id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actorUsername: actor.username,
    actorDisplayName: actor.displayName || actor.username,
    actorRole: actor.role,
    bidangId: payload.bidangId ?? actor.bidangId,
    bidangInisial: payload.bidangInisial ?? actor.bidangInisial,
    bidangNama: payload.bidangNama ?? actor.bidangNama,
    category: payload.category,
    action: payload.action,
    title: payload.title,
    details: payload.details,
  };
}

// Health check endpoint
app.get('/api/health', (_req, res) => {
  const info = getStorageInfo();
  res.json({
    status: 'ok',
    storage: info.mode,
    timestamp: new Date().toISOString(),
  });
});

// Auth: Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Username dan password wajib diisi.',
      });
    }

    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      return res.status(400).json({
        success: false,
        error: 'Username dan password tidak boleh kosong.',
      });
    }

    const matched = await findUserByUsername(cleanUsername);
    if (!matched || !verifyPassword(password, matched.passwordSalt, matched.passwordHash)) {
      return res.status(401).json({
        success: false,
        error: 'Username atau password salah. Silakan periksa kembali.',
      });
    }

    if (!matched.isActive) {
      return res.status(403).json({
        success: false,
        error: 'Akun operator ini sedang dinonaktifkan oleh Administrator.',
      });
    }

    const publicUser = sanitizeUser(matched);
    const token = signSessionToken(matched);

    const log = createLogEntry(publicUser, {
      category: 'auth',
      action: 'Login',
      title: `Login berhasil (${publicUser.username})`,
      details:
        publicUser.role === 'admin'
          ? 'Masuk sebagai Administrator'
          : `Masuk sebagai Operator ${publicUser.bidangInisial || ''}`.trim(),
    });
    await insertActivityLog(log);

    return res.json({
      success: true,
      token,
      user: publicUser,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, error: 'Terjadi kesalahan saat proses login.' });
  }
});

// Auth: Logout log recorder
app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title } = req.body || {};
    if (req.authUser) {
      const log = createLogEntry(req.authUser, {
        category: 'auth',
        action: 'Logout',
        title:
          typeof title === 'string' && title.trim()
            ? title.trim()
            : `Logout akun (${req.authUser.username})`,
      });
      await insertActivityLog(log);
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('Logout log error:', err);
    return res.json({ success: true });
  }
});

// Auth: Current session user
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    user: req.authUser,
  });
});

// Auth: Change own password
app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Password saat ini dan password baru wajib diisi.',
      });
    }

    if (newPassword.trim().length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Password baru minimal terdiri dari 4 karakter.',
      });
    }

    const user = req.authUser ? await findUserById(req.authUser.id) : null;
    if (!user) {
      return res.status(404).json({ success: false, error: 'Akun tidak ditemukan.' });
    }

    if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      return res.status(401).json({
        success: false,
        error: 'Password saat ini tidak sesuai.',
      });
    }

    const { salt, hash } = hashPassword(newPassword);
    await updateUserPassword(user.id, salt, hash, new Date().toISOString());

    return res.json({
      success: true,
      message: 'Password berhasil diperbarui.',
    });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui password.' });
  }
});

// Operators Management (Admin Only)
app.get('/api/operators', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const users = await getAllUsers();
    const operators = users.filter((u) => u.role === 'operator').map(sanitizeUser);
    return res.json({
      success: true,
      operators,
    });
  } catch (err) {
    console.error('Get operators error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memuat data operator.' });
  }
});

app.post('/api/operators', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { username, password, displayName, bidangId, bidangNama, bidangInisial, isActive = true } =
      req.body || {};

    if (typeof username !== 'string' || typeof password !== 'string' || typeof bidangId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Username, password, dan bidang akses wajib diisi.',
      });
    }

    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      return res.status(400).json({
        success: false,
        error: 'Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung, tanpa spasi).',
      });
    }

    if (cleanUsername === 'admin') {
      return res.status(400).json({
        success: false,
        error: 'Username "admin" dicadangkan untuk Administrator Utama.',
      });
    }

    if (password.length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Password operator minimal terdiri dari 4 karakter.',
      });
    }

    if (!bidangId.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Pilih bidang yang dapat diakses oleh operator.',
      });
    }

    const existing = await findUserByUsername(cleanUsername);
    if (existing) {
      return res.status(409).json({
        success: false,
        error: `Username "${cleanUsername}" sudah digunakan oleh akun lain.`,
      });
    }

    const { salt, hash } = hashPassword(password);
    const newOperator: StoredUser = {
      id: `op-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username: cleanUsername,
      displayName: typeof displayName === 'string' && displayName.trim() ? displayName.trim() : cleanUsername,
      role: 'operator',
      bidangId: bidangId.trim(),
      bidangNama: typeof bidangNama === 'string' ? bidangNama.trim() : undefined,
      bidangInisial: typeof bidangInisial === 'string' ? bidangInisial.trim() : undefined,
      isActive: Boolean(isActive),
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };

    await createOperatorUser(newOperator);

    return res.status(201).json({
      success: true,
      operator: sanitizeUser(newOperator),
    });
  } catch (err) {
    console.error('Create operator error:', err);
    return res.status(500).json({ success: false, error: 'Gagal membuat akun operator.' });
  }
});

app.put('/api/operators/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const { username, password, displayName, bidangId, bidangNama, bidangInisial, isActive } = req.body || {};

    const users = await getAllUsers();
    const current = users.find((u) => u.id === id && u.role === 'operator');
    if (!current) {
      return res.status(404).json({
        success: false,
        error: 'Akun operator tidak ditemukan.',
      });
    }

    let nextUsername = current.username;
    if (typeof username === 'string' && username.trim()) {
      const cleanUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
        return res.status(400).json({
          success: false,
          error: 'Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
        });
      }
      if (cleanUsername === 'admin') {
        return res.status(400).json({
          success: false,
          error: 'Username "admin" dicadangkan untuk Administrator Utama.',
        });
      }
      if (users.some((u) => u.id !== id && u.username.toLowerCase() === cleanUsername)) {
        return res.status(409).json({
          success: false,
          error: `Username "${cleanUsername}" sudah digunakan oleh akun lain.`,
        });
      }
      nextUsername = cleanUsername;
    }

    let nextSalt = current.passwordSalt;
    let nextHash = current.passwordHash;
    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Password baru minimal terdiri dari 4 karakter.',
        });
      }
      const hashed = hashPassword(password);
      nextSalt = hashed.salt;
      nextHash = hashed.hash;
    }

    const updated: StoredUser = {
      ...current,
      username: nextUsername,
      displayName:
        typeof displayName === 'string' && displayName.trim() ? displayName.trim() : current.displayName,
      bidangId: typeof bidangId === 'string' && bidangId.trim() ? bidangId.trim() : current.bidangId,
      bidangNama: typeof bidangNama === 'string' ? bidangNama.trim() : current.bidangNama,
      bidangInisial: typeof bidangInisial === 'string' ? bidangInisial.trim() : current.bidangInisial,
      isActive: typeof isActive === 'boolean' ? isActive : current.isActive,
      passwordSalt: nextSalt,
      passwordHash: nextHash,
      updatedAt: new Date().toISOString(),
    };

    await updateOperatorUser(id, updated);

    return res.json({
      success: true,
      operator: sanitizeUser(updated),
    });
  } catch (err) {
    console.error('Update operator error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui akun operator.' });
  }
});

app.delete('/api/operators/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const deleted = await deleteOperatorUser(id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Akun operator tidak ditemukan.',
      });
    }
    return res.json({
      success: true,
      message: 'Akun operator berhasil dihapus.',
    });
  } catch (err) {
    console.error('Delete operator error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus akun operator.' });
  }
});

// --- Application Bootstrap Data ---
app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const data = await getBootstrapData(user.role === 'admin', user.username);
    return res.json({
      success: true,
      ...data,
    });
  } catch (err) {
    console.error('Bootstrap load error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memuat data aplikasi dari database.' });
  }
});

// --- Business Trips (SPPD) ---
app.post('/api/trips', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const body = req.body || {};
    const operatorBidangId = user.role === 'operator' ? user.bidangId : undefined;
    const bidangId = operatorBidangId || (typeof body.bidangId === 'string' ? body.bidangId.trim() : '');

    if (
      typeof body.namaKegiatan !== 'string' ||
      !body.namaKegiatan.trim() ||
      typeof body.tujuan !== 'string' ||
      !body.tujuan.trim() ||
      typeof body.tanggalMulai !== 'string' ||
      typeof body.tanggalSelesai !== 'string' ||
      !bidangId ||
      !Array.isArray(body.karyawanIds) ||
      body.karyawanIds.length === 0
    ) {
      return res.status(400).json({ success: false, error: 'Data SPPD belum lengkap.' });
    }

    const newTrip: BusinessTrip = {
      id: `trip-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      nomorSurat: typeof body.nomorSurat === 'string' ? body.nomorSurat.trim() : '-',
      namaKegiatan: body.namaKegiatan.trim(),
      bidangId,
      tujuan: body.tujuan.trim(),
      tanggalMulai: body.tanggalMulai.trim(),
      tanggalSelesai: body.tanggalSelesai.trim(),
      karyawanIds: body.karyawanIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim() !== ''),
      keterangan: typeof body.keterangan === 'string' ? body.keterangan.trim() || undefined : undefined,
      transportasi: typeof body.transportasi === 'string' ? body.transportasi.trim() || undefined : undefined,
      biayaAnggaran: typeof body.biayaAnggaran === 'string' ? body.biayaAnggaran.trim() || undefined : undefined,
      createdAt: new Date().toISOString(),
    };

    const result = await saveTripRecord(newTrip, { isUpdate: false, operatorBidangId });
    if (result.ok === false) {
      return res.status(result.status).json({ success: false, error: result.error });
    }

    const log = createLogEntry(user, {
      category: 'sppd',
      action: 'Tambah',
      title: `Menambahkan SPPD "${newTrip.namaKegiatan}"`,
      details: `No. ${newTrip.nomorSurat || '-'} · Tujuan: ${newTrip.tujuan} (${newTrip.tanggalMulai} s.d. ${newTrip.tanggalSelesai}) · ${newTrip.karyawanIds.length} pegawai`,
      bidangId: newTrip.bidangId,
    });
    await insertActivityLog(log);

    return res.status(201).json({ success: true, trip: result.trip, log });
  } catch (err) {
    console.error('Create trip error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan SPPD ke database.' });
  }
});

app.put('/api/trips/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const user = req.authUser!;
    const body = req.body || {};
    const operatorBidangId = user.role === 'operator' ? user.bidangId : undefined;
    const bidangId = operatorBidangId || (typeof body.bidangId === 'string' ? body.bidangId.trim() : '');

    if (
      typeof body.namaKegiatan !== 'string' ||
      !body.namaKegiatan.trim() ||
      typeof body.tujuan !== 'string' ||
      !body.tujuan.trim() ||
      typeof body.tanggalMulai !== 'string' ||
      typeof body.tanggalSelesai !== 'string' ||
      !bidangId ||
      !Array.isArray(body.karyawanIds) ||
      body.karyawanIds.length === 0
    ) {
      return res.status(400).json({ success: false, error: 'Data SPPD belum lengkap.' });
    }

    const updatedTrip: BusinessTrip = {
      id,
      nomorSurat: typeof body.nomorSurat === 'string' ? body.nomorSurat.trim() : '-',
      namaKegiatan: body.namaKegiatan.trim(),
      bidangId,
      tujuan: body.tujuan.trim(),
      tanggalMulai: body.tanggalMulai.trim(),
      tanggalSelesai: body.tanggalSelesai.trim(),
      karyawanIds: body.karyawanIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim() !== ''),
      keterangan: typeof body.keterangan === 'string' ? body.keterangan.trim() || undefined : undefined,
      transportasi: typeof body.transportasi === 'string' ? body.transportasi.trim() || undefined : undefined,
      biayaAnggaran: typeof body.biayaAnggaran === 'string' ? body.biayaAnggaran.trim() || undefined : undefined,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
    };

    const result = await saveTripRecord(updatedTrip, { isUpdate: true, operatorBidangId });
    if (result.ok === false) {
      return res.status(result.status).json({ success: false, error: result.error });
    }

    const log = createLogEntry(user, {
      category: 'sppd',
      action: 'Ubah',
      title: `Mengubah SPPD "${updatedTrip.namaKegiatan}"`,
      details: `No. ${updatedTrip.nomorSurat || '-'} · Tujuan: ${updatedTrip.tujuan} (${updatedTrip.tanggalMulai} s.d. ${updatedTrip.tanggalSelesai}) · ${updatedTrip.karyawanIds.length} pegawai`,
      bidangId: updatedTrip.bidangId,
    });
    await insertActivityLog(log);

    return res.json({ success: true, trip: result.trip, log });
  } catch (err) {
    console.error('Update trip error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui SPPD di database.' });
  }
});

app.delete('/api/trips/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const user = req.authUser!;
    const operatorBidangId = user.role === 'operator' ? user.bidangId : undefined;
    const result = await deleteTripRecord(id, operatorBidangId);

    if (result.ok === false) {
      return res.status(result.status).json({ success: false, error: result.error });
    }

    const log = createLogEntry(user, {
      category: 'sppd',
      action: 'Hapus',
      title: `Menghapus SPPD "${result.deleted.namaKegiatan}"`,
      details: `No. ${result.deleted.nomorSurat || '-'} · ${result.deleted.tanggalMulai} s.d. ${result.deleted.tanggalSelesai}`,
      bidangId: result.deleted.bidangId,
    });
    await insertActivityLog(log);

    return res.json({ success: true, log });
  } catch (err) {
    console.error('Delete trip error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus SPPD dari database.' });
  }
});

app.post('/api/trips/bulk', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const trips = req.body?.trips;
    if (!Array.isArray(trips)) {
      return res.status(400).json({ success: false, error: 'Format data impor SPPD tidak valid.' });
    }
    await bulkReplaceTrips(trips as BusinessTrip[]);

    const log = createLogEntry(req.authUser!, {
      category: 'sppd',
      action: 'Impor',
      title: 'Impor data SPPD dari Excel',
      details: `Total jadwal SPPD setelah impor: ${trips.length} perjalanan`,
    });
    await insertActivityLog(log);

    return res.json({ success: true, trips, log });
  } catch (err) {
    console.error('Bulk trips import error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan hasil impor SPPD.' });
  }
});

// --- Departments (Bidang - Admin Only) ---
app.post('/api/departments', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.nama !== 'string' || !body.nama.trim() || typeof body.inisial !== 'string' || !body.inisial.trim()) {
      return res.status(400).json({ success: false, error: 'Nama dan inisial bidang wajib diisi.' });
    }
    const newDept: Department = {
      id: `dept-${Date.now()}`,
      nama: body.nama.trim(),
      inisial: body.inisial.trim(),
      deskripsi: typeof body.deskripsi === 'string' ? body.deskripsi.trim() || undefined : undefined,
      color: body.color,
    };
    await saveDepartmentRecord(newDept, false);

    const log = createLogEntry(req.authUser!, {
      category: 'bidang',
      action: 'Tambah',
      title: `Menambahkan bidang "${newDept.nama}"`,
      details: `Inisial: ${newDept.inisial}`,
      bidangId: newDept.id,
      bidangInisial: newDept.inisial,
      bidangNama: newDept.nama,
    });
    await insertActivityLog(log);

    return res.status(201).json({ success: true, department: newDept, log });
  } catch (err) {
    console.error('Create department error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan bidang.' });
  }
});

app.put('/api/departments/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const body = req.body || {};
    if (typeof body.nama !== 'string' || !body.nama.trim() || typeof body.inisial !== 'string' || !body.inisial.trim()) {
      return res.status(400).json({ success: false, error: 'Nama dan inisial bidang wajib diisi.' });
    }
    const updatedDept: Department = {
      id,
      nama: body.nama.trim(),
      inisial: body.inisial.trim(),
      deskripsi: typeof body.deskripsi === 'string' ? body.deskripsi.trim() || undefined : undefined,
      color: body.color,
    };
    await saveDepartmentRecord(updatedDept, true);

    const log = createLogEntry(req.authUser!, {
      category: 'bidang',
      action: 'Ubah',
      title: `Memperbarui bidang "${updatedDept.nama}"`,
      details: `Inisial: ${updatedDept.inisial}`,
      bidangId: updatedDept.id,
      bidangInisial: updatedDept.inisial,
      bidangNama: updatedDept.nama,
    });
    await insertActivityLog(log);

    return res.json({ success: true, department: updatedDept, log });
  } catch (err) {
    console.error('Update department error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui bidang.' });
  }
});

app.delete('/api/departments/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const deleted = await deleteDepartmentRecord(String(req.params.id));
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Bidang tidak ditemukan.' });
    }

    const log = createLogEntry(req.authUser!, {
      category: 'bidang',
      action: 'Hapus',
      title: `Menghapus bidang "${deleted.nama}"`,
      details: `Inisial: ${deleted.inisial}`,
    });
    await insertActivityLog(log);

    return res.json({ success: true, log });
  } catch (err) {
    console.error('Delete department error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus bidang.' });
  }
});

// --- Employees (Pegawai - Admin Only) ---
app.post('/api/employees', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.nama !== 'string' || !body.nama.trim() || typeof body.jabatan !== 'string' || !body.jabatan.trim()) {
      return res.status(400).json({ success: false, error: 'Nama dan jabatan pegawai wajib diisi.' });
    }
    const newEmp: Employee = {
      id: `emp-${Date.now()}`,
      nip: typeof body.nip === 'string' && body.nip.trim() ? body.nip.trim() : '-',
      nama: body.nama.trim(),
      jabatan: body.jabatan.trim(),
      pangkatGol: typeof body.pangkatGol === 'string' ? body.pangkatGol.trim() || undefined : undefined,
      bidangId: String(body.bidangId || ''),
      avatarBg: typeof body.avatarBg === 'string' ? body.avatarBg : undefined,
      statusAsn: body.statusAsn || 'PNS',
    };
    await saveEmployeeRecord(newEmp, false);

    const log = createLogEntry(req.authUser!, {
      category: 'pegawai',
      action: 'Tambah',
      title: `Menambahkan pegawai "${newEmp.nama}"`,
      details: `NIP. ${newEmp.nip} · ${newEmp.statusAsn || 'PNS'} · ${newEmp.jabatan}`,
      bidangId: newEmp.bidangId,
    });
    await insertActivityLog(log);

    return res.status(201).json({ success: true, employee: newEmp, log });
  } catch (err) {
    console.error('Create employee error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan data pegawai.' });
  }
});

app.put('/api/employees/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const body = req.body || {};
    if (typeof body.nama !== 'string' || !body.nama.trim() || typeof body.jabatan !== 'string' || !body.jabatan.trim()) {
      return res.status(400).json({ success: false, error: 'Nama dan jabatan pegawai wajib diisi.' });
    }
    const updatedEmp: Employee = {
      id,
      nip: typeof body.nip === 'string' && body.nip.trim() ? body.nip.trim() : '-',
      nama: body.nama.trim(),
      jabatan: body.jabatan.trim(),
      pangkatGol: typeof body.pangkatGol === 'string' ? body.pangkatGol.trim() || undefined : undefined,
      bidangId: String(body.bidangId || ''),
      avatarBg: typeof body.avatarBg === 'string' ? body.avatarBg : undefined,
      statusAsn: body.statusAsn || 'PNS',
    };
    await saveEmployeeRecord(updatedEmp, true);

    const log = createLogEntry(req.authUser!, {
      category: 'pegawai',
      action: 'Ubah',
      title: `Memperbarui data pegawai "${updatedEmp.nama}"`,
      details: `NIP. ${updatedEmp.nip} · ${updatedEmp.statusAsn || 'PNS'}`,
      bidangId: updatedEmp.bidangId,
    });
    await insertActivityLog(log);

    return res.json({ success: true, employee: updatedEmp, log });
  } catch (err) {
    console.error('Update employee error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui data pegawai.' });
  }
});

app.delete('/api/employees/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const deleted = await deleteEmployeeRecord(String(req.params.id));
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Pegawai tidak ditemukan.' });
    }

    const log = createLogEntry(req.authUser!, {
      category: 'pegawai',
      action: 'Hapus',
      title: `Menghapus pegawai "${deleted.nama}"`,
      details: `NIP. ${deleted.nip}`,
      bidangId: deleted.bidangId,
    });
    await insertActivityLog(log);

    return res.json({ success: true, log });
  } catch (err) {
    console.error('Delete employee error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus data pegawai.' });
  }
});

app.post('/api/employees/bulk', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const employees = req.body?.employees;
    if (!Array.isArray(employees)) {
      return res.status(400).json({ success: false, error: 'Format data impor pegawai tidak valid.' });
    }
    await bulkReplaceEmployees(employees as Employee[]);

    const log = createLogEntry(req.authUser!, {
      category: 'pegawai',
      action: 'Impor',
      title: 'Impor data pegawai dari Excel',
      details: `Total data pegawai setelah impor: ${employees.length} orang`,
    });
    await insertActivityLog(log);

    return res.json({ success: true, employees, log });
  } catch (err) {
    console.error('Bulk employees import error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan hasil impor pegawai.' });
  }
});

// --- Holidays (Tanggal Merah - Admin Only) ---
app.post('/api/holidays', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.tanggal !== 'string' || !body.tanggal.trim() || typeof body.keterangan !== 'string' || !body.keterangan.trim()) {
      return res.status(400).json({ success: false, error: 'Tanggal dan keterangan libur wajib diisi.' });
    }
    const entry: HolidayEntry = {
      id: `hol-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      tanggal: body.tanggal.trim(),
      keterangan: body.keterangan.trim(),
      jenis: body.jenis === 'Cuti Bersama' ? 'Cuti Bersama' : 'Libur Nasional',
    };

    const result = await upsertHolidayRecord(entry);
    const log = createLogEntry(req.authUser!, {
      category: 'libur',
      action: result.updated ? 'Ubah' : 'Tambah',
      title: result.updated
        ? `Memperbarui penanda Tanggal Merah (${entry.tanggal})`
        : `Menandai Tanggal Merah (${entry.tanggal})`,
      details: entry.keterangan,
    });
    await insertActivityLog(log);

    return res.json({ success: true, holiday: result.holiday, updated: result.updated, log });
  } catch (err) {
    console.error('Save holiday error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan penanda tanggal merah.' });
  }
});

app.delete('/api/holidays/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const deleted = await deleteHolidayRecord(String(req.params.id));
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Penanda tanggal tidak ditemukan.' });
    }

    const log = createLogEntry(req.authUser!, {
      category: 'libur',
      action: 'Hapus',
      title: `Menghapus penanda Tanggal Merah (${deleted.tanggal})`,
      details: deleted.keterangan,
    });
    await insertActivityLog(log);

    return res.json({ success: true, log });
  } catch (err) {
    console.error('Delete holiday error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus penanda tanggal merah.' });
  }
});

// --- Expense Standards (Standar Belanja - Admin Only for write) ---
app.post('/api/expense-standards', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.namaWilayah !== 'string' || !body.namaWilayah.trim()) {
      return res.status(400).json({ success: false, error: 'Nama kategori wilayah wajib diisi.' });
    }
    const newItem: ExpenseRegionCategory = {
      id: `sb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      scope: body.scope === 'luar-daerah' ? 'luar-daerah' : 'dalam-daerah',
      kodeWilayah: typeof body.kodeWilayah === 'string' ? body.kodeWilayah.trim() || undefined : undefined,
      namaWilayah: body.namaWilayah.trim(),
      daftarLokasi: Array.isArray(body.daftarLokasi) ? body.daftarLokasi : [],
      tarifAsn: Number(body.tarifAsn || 0),
      tarifNonAsn: Number(body.tarifNonAsn || 0),
      satuan: body.satuan === 'Perjalanan' ? 'Perjalanan' : 'OH',
      keterangan: typeof body.keterangan === 'string' ? body.keterangan.trim() || undefined : undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveExpenseStandardRecord(newItem, false);

    const log = createLogEntry(req.authUser!, {
      category: 'standar-belanja',
      action: 'Tambah',
      title: `Menambahkan wilayah standar belanja "${newItem.namaWilayah}"`,
      details: `${newItem.scope === 'dalam-daerah' ? 'Dalam Daerah' : 'Luar Daerah'} · ${newItem.daftarLokasi.length} lokasi · ASN Rp ${newItem.tarifAsn.toLocaleString('id-ID')} / Non-ASN Rp ${newItem.tarifNonAsn.toLocaleString('id-ID')}`,
    });
    await insertActivityLog(log);

    return res.status(201).json({ success: true, standard: newItem, log });
  } catch (err) {
    console.error('Create expense standard error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menyimpan standar belanja.' });
  }
});

app.put('/api/expense-standards/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const body = req.body || {};
    if (typeof body.namaWilayah !== 'string' || !body.namaWilayah.trim()) {
      return res.status(400).json({ success: false, error: 'Nama kategori wilayah wajib diisi.' });
    }
    const updatedItem: ExpenseRegionCategory = {
      id,
      scope: body.scope === 'luar-daerah' ? 'luar-daerah' : 'dalam-daerah',
      kodeWilayah: typeof body.kodeWilayah === 'string' ? body.kodeWilayah.trim() || undefined : undefined,
      namaWilayah: body.namaWilayah.trim(),
      daftarLokasi: Array.isArray(body.daftarLokasi) ? body.daftarLokasi : [],
      tarifAsn: Number(body.tarifAsn || 0),
      tarifNonAsn: Number(body.tarifNonAsn || 0),
      satuan: body.satuan === 'Perjalanan' ? 'Perjalanan' : 'OH',
      keterangan: typeof body.keterangan === 'string' ? body.keterangan.trim() || undefined : undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveExpenseStandardRecord(updatedItem, true);

    const log = createLogEntry(req.authUser!, {
      category: 'standar-belanja',
      action: 'Ubah',
      title: `Memperbarui wilayah standar belanja "${updatedItem.namaWilayah}"`,
      details: `${updatedItem.scope === 'dalam-daerah' ? 'Dalam Daerah' : 'Luar Daerah'} · ${updatedItem.daftarLokasi.length} lokasi · ASN Rp ${updatedItem.tarifAsn.toLocaleString('id-ID')} / Non-ASN Rp ${updatedItem.tarifNonAsn.toLocaleString('id-ID')}`,
    });
    await insertActivityLog(log);

    return res.json({ success: true, standard: updatedItem, log });
  } catch (err) {
    console.error('Update expense standard error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memperbarui standar belanja.' });
  }
});

app.delete('/api/expense-standards/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const deleted = await deleteExpenseStandardRecord(String(req.params.id));
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Data standar belanja tidak ditemukan.' });
    }

    const log = createLogEntry(req.authUser!, {
      category: 'standar-belanja',
      action: 'Hapus',
      title: `Menghapus wilayah standar belanja "${deleted.namaWilayah}"`,
      details: `${deleted.scope === 'dalam-daerah' ? 'Dalam Daerah' : 'Luar Daerah'} · ${deleted.daftarLokasi.length} lokasi`,
    });
    await insertActivityLog(log);

    return res.json({ success: true, log });
  } catch (err) {
    console.error('Delete expense standard error:', err);
    return res.status(500).json({ success: false, error: 'Gagal menghapus standar belanja.' });
  }
});

// --- Logs & Backup/Restore ---
app.post('/api/logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.title !== 'string' || !body.title.trim()) {
      return res.status(400).json({ success: false, error: 'Judul log wajib diisi.' });
    }
    const log = createLogEntry(req.authUser!, {
      category: body.category || 'sistem',
      action: body.action || 'Backup',
      title: body.title.trim(),
      details: typeof body.details === 'string' ? body.details : undefined,
      bidangId: typeof body.bidangId === 'string' ? body.bidangId : undefined,
      bidangInisial: typeof body.bidangInisial === 'string' ? body.bidangInisial : undefined,
      bidangNama: typeof body.bidangNama === 'string' ? body.bidangNama : undefined,
    });
    await insertActivityLog(log);
    return res.status(201).json({ success: true, log });
  } catch (err) {
    console.error('Insert log error:', err);
    return res.status(500).json({ success: false, error: 'Gagal mencatat log aktivitas.' });
  }
});

app.delete('/api/logs', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await clearAllActivityLogs();
    return res.json({ success: true });
  } catch (err) {
    console.error('Clear logs error:', err);
    return res.status(500).json({ success: false, error: 'Gagal membersihkan riwayat log.' });
  }
});

app.post('/api/backup/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { data, fileName } = req.body || {};
    if (!data || !Array.isArray(data.departments) || !Array.isArray(data.employees) || !Array.isArray(data.trips)) {
      return res.status(400).json({ success: false, error: 'Format data backup tidak valid.' });
    }

    const restoreLog = createLogEntry(req.authUser!, {
      category: 'sistem',
      action: 'Restore',
      title: `Memulihkan data dari backup (${typeof fileName === 'string' ? fileName : 'backup.json'})`,
      details: `${data.departments.length} Bidang · ${data.employees.length} Pegawai · ${data.trips.length} SPPD · ${(data.holidays || []).length} Tgl Merah`,
    });

    const mergedLogs = [restoreLog, ...(Array.isArray(data.activityLogs) ? data.activityLogs : [])].slice(0, 500);
    await restoreFullBackup({
      departments: data.departments,
      employees: data.employees,
      trips: data.trips,
      holidays: Array.isArray(data.holidays) ? data.holidays : [],
      expenseStandards: Array.isArray(data.expenseStandards) ? data.expenseStandards : [],
      activityLogs: mergedLogs,
    });

    const refreshed = await getBootstrapData(true, req.authUser!.username);
    return res.json({ success: true, ...refreshed });
  } catch (err) {
    console.error('Restore backup error:', err);
    return res.status(500).json({ success: false, error: 'Gagal memulihkan data backup ke database.' });
  }
});

// Start Server and mount Vite / Static
async function startServer() {
  try {
    const storeInfo = await initStore();
    if (storeInfo.mode === 'mysql') {
      console.log(`Penyimpanan aktif: MySQL Lokal (Database: ${storeInfo.dbName})`);
    } else if (storeInfo.fallbackReason) {
      console.warn(
        `Koneksi MySQL tidak tersedia (${storeInfo.fallbackReason}). Beralih ke penyimpanan file server lokal (.data).`
      );
    } else {
      console.log('Penyimpanan aktif: File Server Lokal (.data) — isi DB_HOST di .env untuk memakai MySQL');
    }
  } catch (err) {
    console.error('Gagal menginisialisasi koneksi penyimpanan / MySQL:', err);
    process.exit(1);
  }

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server SIM-SPPD full-stack running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
