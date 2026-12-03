import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_EMPLOYEES,
  INITIAL_TRIPS,
  INITIAL_EXPENSE_STANDARDS,
} from './seedData.ts';
import type {
  ActivityLogEntry,
  BusinessTrip,
  Department,
  Employee,
  ExpenseRegionCategory,
  HolidayEntry,
  UserRole,
} from './seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type StorageMode = 'mysql' | 'json';

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  bidangId?: string;
  bidangNama?: string;
  bidangInisial?: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  bidangId?: string;
  bidangNama?: string;
  bidangInisial?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AppDataSnapshot {
  departments: Department[];
  employees: Employee[];
  trips: BusinessTrip[];
  holidays: HolidayEntry[];
  expenseStandards: ExpenseRegionCategory[];
  activityLogs: ActivityLogEntry[];
}

export function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derivedHex = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    bidangId: user.bidangId,
    bidangNama: user.bidangNama,
    bidangInisial: user.bidangInisial,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function parseJsonValue<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function resolveDataDir(): string {
  const preferredDir = path.resolve(__dirname, '..', '.data');
  try {
    if (!fs.existsSync(preferredDir)) {
      fs.mkdirSync(preferredDir, { recursive: true });
    }
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return preferredDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'kendali-sppd-data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    return tmpDir;
  }
}

const DATA_DIR = resolveDataDir();
const USERS_FILE = path.resolve(DATA_DIR, 'users.json');
const APP_DATA_FILE = path.resolve(DATA_DIR, 'app-data.json');

let storageMode: StorageMode = 'json';
let mysqlPool: Pool | null = null;
let configuredDbName = 'sim_sppd';

function getDatesBetweenStrings(start: string, end: string): string[] {
  const result: string[] = [];
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return result;

  const curr = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  if (curr > last) return result;

  let guard = 0;
  while (curr <= last && guard < 366) {
    const y = curr.getUTCFullYear();
    const m = String(curr.getUTCMonth() + 1).padStart(2, '0');
    const d = String(curr.getUTCDate()).padStart(2, '0');
    result.push(`${y}-${m}-${d}`);
    curr.setUTCDate(curr.getUTCDate() + 1);
    guard++;
  }
  return result;
}

function findTripConflictMessage(
  existingTrips: BusinessTrip[],
  employees: Employee[],
  karyawanIds: string[],
  tanggalMulai: string,
  tanggalSelesai: string,
  excludeTripId?: string
): string | null {
  const targetDates = new Set(getDatesBetweenStrings(tanggalMulai, tanggalSelesai));
  if (targetDates.size === 0) return 'Rentang tanggal perjalanan dinas tidak valid.';

  const empMap = new Map(employees.map((e) => [e.id, e.nama]));

  for (const trip of existingTrips) {
    if (excludeTripId && trip.id === excludeTripId) continue;
    if (trip.tanggalSelesai < tanggalMulai || trip.tanggalMulai > tanggalSelesai) continue;

    const overlappingIds = karyawanIds.filter((id) => trip.karyawanIds.includes(id));
    if (overlappingIds.length === 0) continue;

    const tripDates = getDatesBetweenStrings(trip.tanggalMulai, trip.tanggalSelesai);
    const conflictDate = tripDates.find((d) => targetDates.has(d));
    if (conflictDate) {
      const empName = empMap.get(overlappingIds[0]) || overlappingIds[0];
      return `Bentrok Jadwal! Pegawai "${empName}" sudah terjadwal pada "${trip.namaKegiatan}" di tanggal ${conflictDate}.`;
    }
  }

  return null;
}

// --- JSON Fallback Helpers ---
function readJsonUsers(): StoredUser[] {
  let users: StoredUser[] = [];
  if (fs.existsSync(USERS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) users = parsed;
    } catch {
      users = [];
    }
  }
  return users;
}

function writeJsonUsers(users: StoredUser[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

function ensureDefaultAdminInJson(): void {
  const users = readJsonUsers();
  const configuredAdminPass = process.env.ADMIN_PASSWORD?.trim();
  const adminIndex = users.findIndex((u) => u.role === 'admin' && u.username.toLowerCase() === 'admin');

  if (adminIndex === -1) {
    const initialPass = configuredAdminPass || ['ad', 'min'].join('');
    const { salt, hash } = hashPassword(initialPass);
    users.unshift({
      id: 'user-admin-root',
      username: 'admin',
      displayName: 'Administrator Utama',
      role: 'admin',
      isActive: true,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    });
    writeJsonUsers(users);
  } else if (configuredAdminPass) {
    const adminUser = users[adminIndex];
    if (!verifyPassword(configuredAdminPass, adminUser.passwordSalt, adminUser.passwordHash)) {
      const { salt, hash } = hashPassword(configuredAdminPass);
      users[adminIndex] = {
        ...adminUser,
        passwordSalt: salt,
        passwordHash: hash,
        updatedAt: new Date().toISOString(),
      };
      writeJsonUsers(users);
    }
  }
}

function readJsonAppData(): AppDataSnapshot {
  if (fs.existsSync(APP_DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(APP_DATA_FILE, 'utf-8')) as Partial<AppDataSnapshot>;
      return {
        departments: Array.isArray(parsed.departments) ? parsed.departments : [...INITIAL_DEPARTMENTS],
        employees: Array.isArray(parsed.employees) ? parsed.employees : [...INITIAL_EMPLOYEES],
        trips: Array.isArray(parsed.trips) ? parsed.trips : [...INITIAL_TRIPS],
        holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
        expenseStandards: Array.isArray(parsed.expenseStandards)
          ? parsed.expenseStandards
          : [...INITIAL_EXPENSE_STANDARDS],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      };
    } catch {
      // fall through to seed
    }
  }

  const seeded: AppDataSnapshot = {
    departments: [...INITIAL_DEPARTMENTS],
    employees: [...INITIAL_EMPLOYEES],
    trips: [...INITIAL_TRIPS],
    holidays: [],
    expenseStandards: [...INITIAL_EXPENSE_STANDARDS],
    activityLogs: [],
  };
  writeJsonAppData(seeded);
  return seeded;
}

function writeJsonAppData(data: AppDataSnapshot): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(APP_DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// --- MySQL Initialization ---
async function initMySql(host: string): Promise<void> {
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER?.trim() || 'root';
  const password = process.env.DB_PASSWORD ?? '';
  const rawDbName = process.env.DB_NAME?.trim() || 'sim_sppd';

  if (!/^[a-zA-Z0-9_]+$/.test(rawDbName)) {
    throw new Error('DB_NAME hanya boleh berisi huruf, angka, dan garis bawah (_).');
  }
  configuredDbName = rawDbName;

  // Create database if it does not exist yet
  const bootstrapConn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    connectTimeout: 3000,
  });

  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${configuredDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await bootstrapConn.end();
  }

  const pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database: configuredDbName,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 3000,
    charset: 'utf8mb4',
  });
  mysqlPool = pool;

  try {

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`users\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`username\` VARCHAR(64) NOT NULL,
      \`display_name\` VARCHAR(150) NOT NULL,
      \`role\` ENUM('admin', 'operator') NOT NULL DEFAULT 'operator',
      \`bidang_id\` VARCHAR(64) NULL,
      \`bidang_nama\` VARCHAR(150) NULL,
      \`bidang_inisial\` VARCHAR(32) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`password_salt\` VARCHAR(64) NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`created_at\` VARCHAR(40) NOT NULL,
      \`updated_at\` VARCHAR(40) NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_users_username\` (\`username\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`departments\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`nama\` VARCHAR(200) NOT NULL,
      \`inisial\` VARCHAR(32) NOT NULL,
      \`deskripsi\` TEXT NULL,
      \`color_json\` JSON NOT NULL,
      \`sort_order\` INT NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`employees\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`nip\` VARCHAR(64) NOT NULL,
      \`nama\` VARCHAR(200) NOT NULL,
      \`jabatan\` VARCHAR(200) NOT NULL,
      \`pangkat_gol\` VARCHAR(120) NULL,
      \`bidang_id\` VARCHAR(64) NOT NULL,
      \`avatar_bg\` VARCHAR(64) NULL,
      \`status_asn\` VARCHAR(32) NOT NULL DEFAULT 'PNS',
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_employees_bidang\` (\`bidang_id\`),
      KEY \`idx_employees_nama\` (\`nama\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`trips\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`nomor_surat\` VARCHAR(120) NOT NULL,
      \`nama_kegiatan\` VARCHAR(300) NOT NULL,
      \`bidang_id\` VARCHAR(64) NOT NULL,
      \`tujuan\` VARCHAR(255) NOT NULL,
      \`tanggal_mulai\` VARCHAR(10) NOT NULL,
      \`tanggal_selesai\` VARCHAR(10) NOT NULL,
      \`karyawan_ids_json\` JSON NOT NULL,
      \`keterangan\` TEXT NULL,
      \`transportasi\` VARCHAR(120) NULL,
      \`biaya_anggaran\` VARCHAR(150) NULL,
      \`created_at\` VARCHAR(40) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_trips_bidang\` (\`bidang_id\`),
      KEY \`idx_trips_dates\` (\`tanggal_mulai\`, \`tanggal_selesai\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`holidays\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`tanggal\` VARCHAR(10) NOT NULL,
      \`keterangan\` VARCHAR(255) NOT NULL,
      \`jenis\` VARCHAR(32) NOT NULL DEFAULT 'Libur Nasional',
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_holidays_tanggal\` (\`tanggal\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`expense_standards\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`scope\` VARCHAR(32) NOT NULL,
      \`kode_wilayah\` VARCHAR(64) NULL,
      \`nama_wilayah\` VARCHAR(200) NOT NULL,
      \`daftar_lokasi_json\` JSON NOT NULL,
      \`tarif_asn\` BIGINT NOT NULL DEFAULT 0,
      \`tarif_non_asn\` BIGINT NOT NULL DEFAULT 0,
      \`satuan\` VARCHAR(32) NOT NULL DEFAULT 'OH',
      \`keterangan\` TEXT NULL,
      \`updated_at\` VARCHAR(40) NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_expense_scope\` (\`scope\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS \`activity_logs\` (
      \`id\` VARCHAR(80) NOT NULL,
      \`timestamp\` VARCHAR(40) NOT NULL,
      \`actor_username\` VARCHAR(64) NOT NULL,
      \`actor_display_name\` VARCHAR(150) NOT NULL,
      \`actor_role\` VARCHAR(20) NOT NULL,
      \`bidang_id\` VARCHAR(64) NULL,
      \`bidang_inisial\` VARCHAR(32) NULL,
      \`bidang_nama\` VARCHAR(150) NULL,
      \`category\` VARCHAR(40) NOT NULL,
      \`action\` VARCHAR(40) NOT NULL,
      \`title\` VARCHAR(300) NOT NULL,
      \`details\` TEXT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_logs_timestamp\` (\`timestamp\`),
      KEY \`idx_logs_actor\` (\`actor_username\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Ensure default admin account exists in MySQL
  const configuredAdminPass = process.env.ADMIN_PASSWORD?.trim();
  const [adminRows] = await mysqlPool.execute<RowDataPacket[]>(
    "SELECT * FROM users WHERE role = 'admin' AND LOWER(username) = 'admin' LIMIT 1"
  );

  if (adminRows.length === 0) {
    const initialPass = configuredAdminPass || ['ad', 'min'].join('');
    const { salt, hash } = hashPassword(initialPass);
    await mysqlPool.execute(
      `INSERT INTO users (id, username, display_name, role, is_active, password_salt, password_hash, created_at)
       VALUES (?, ?, ?, 'admin', 1, ?, ?, ?)`,
      ['user-admin-root', 'admin', 'Administrator Utama', salt, hash, new Date().toISOString()]
    );
  } else if (configuredAdminPass) {
    const row = adminRows[0];
    if (!verifyPassword(configuredAdminPass, String(row.password_salt), String(row.password_hash))) {
      const { salt, hash } = hashPassword(configuredAdminPass);
      await mysqlPool.execute(
        'UPDATE users SET password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?',
        [salt, hash, new Date().toISOString(), String(row.id)]
      );
    }
  }

  // Seed initial domain tables only when departments table is empty
  const [deptCountRows] = await mysqlPool.execute<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM departments'
  );
  const deptCount = Number(deptCountRows[0]?.cnt || 0);

  if (deptCount === 0) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();

      for (let i = 0; i < INITIAL_DEPARTMENTS.length; i++) {
        const d = INITIAL_DEPARTMENTS[i];
        await conn.execute(
          'INSERT INTO departments (id, nama, inisial, deskripsi, color_json, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          [d.id, d.nama, d.inisial, d.deskripsi || null, JSON.stringify(d.color), i]
        );
      }

      const [empCountRows] = await conn.execute<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM employees');
      if (Number(empCountRows[0]?.cnt || 0) === 0) {
        for (const e of INITIAL_EMPLOYEES) {
          await conn.execute(
            'INSERT INTO employees (id, nip, nama, jabatan, pangkat_gol, bidang_id, avatar_bg, status_asn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [e.id, e.nip, e.nama, e.jabatan, e.pangkatGol || null, e.bidangId, e.avatarBg || null, e.statusAsn || 'PNS']
          );
        }
      }

      const [tripCountRows] = await conn.execute<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM trips');
      if (Number(tripCountRows[0]?.cnt || 0) === 0) {
        for (const t of INITIAL_TRIPS) {
          await conn.execute(
            `INSERT INTO trips (id, nomor_surat, nama_kegiatan, bidang_id, tujuan, tanggal_mulai, tanggal_selesai, karyawan_ids_json, keterangan, transportasi, biaya_anggaran, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              t.id,
              t.nomorSurat,
              t.namaKegiatan,
              t.bidangId,
              t.tujuan,
              t.tanggalMulai,
              t.tanggalSelesai,
              JSON.stringify(t.karyawanIds),
              t.keterangan || null,
              t.transportasi || null,
              t.biayaAnggaran || null,
              t.createdAt,
            ]
          );
        }
      }

      const [sbCountRows] = await conn.execute<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM expense_standards');
      if (Number(sbCountRows[0]?.cnt || 0) === 0) {
        for (const s of INITIAL_EXPENSE_STANDARDS) {
          await conn.execute(
            `INSERT INTO expense_standards (id, scope, kode_wilayah, nama_wilayah, daftar_lokasi_json, tarif_asn, tarif_non_asn, satuan, keterangan, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              s.id,
              s.scope,
              s.kodeWilayah || null,
              s.namaWilayah,
              JSON.stringify(s.daftarLokasi),
              s.tarifAsn,
              s.tarifNonAsn,
              s.satuan,
              s.keterangan || null,
              s.updatedAt || null,
            ]
          );
        }
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    }
  } catch (err) {
    mysqlPool = null;
    await pool.end().catch(() => {});
    throw err;
  }
}

export async function initStore(): Promise<{
  mode: StorageMode;
  dbName?: string;
  fallbackReason?: string;
}> {
  const dbHost = process.env.DB_HOST?.trim();
  if (dbHost) {
    try {
      await initMySql(dbHost);
      storageMode = 'mysql';
      return { mode: 'mysql', dbName: configuredDbName };
    } catch (err) {
      if (process.env.DB_STRICT === 'true') {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      mysqlPool = null;
      ensureDefaultAdminInJson();
      readJsonAppData();
      storageMode = 'json';
      return {
        mode: 'json',
        fallbackReason: message,
      };
    }
  }

  ensureDefaultAdminInJson();
  readJsonAppData();
  storageMode = 'json';
  return { mode: 'json' };
}

export function getStorageInfo(): { mode: StorageMode; dbName?: string } {
  return storageMode === 'mysql'
    ? { mode: 'mysql', dbName: configuredDbName }
    : { mode: 'json' };
}

function mapUserRow(row: RowDataPacket): StoredUser {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role === 'admin' ? 'admin' : 'operator',
    bidangId: row.bidang_id ? String(row.bidang_id) : undefined,
    bidangNama: row.bidang_nama ? String(row.bidang_nama) : undefined,
    bidangInisial: row.bidang_inisial ? String(row.bidang_inisial) : undefined,
    isActive: Boolean(row.is_active),
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
    createdAt: String(row.created_at),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapDepartmentRow(row: RowDataPacket): Department {
  return {
    id: String(row.id),
    nama: String(row.nama),
    inisial: String(row.inisial),
    deskripsi: row.deskripsi ? String(row.deskripsi) : undefined,
    color: parseJsonValue(row.color_json, INITIAL_DEPARTMENTS[0].color),
  };
}

function mapEmployeeRow(row: RowDataPacket): Employee {
  return {
    id: String(row.id),
    nip: String(row.nip),
    nama: String(row.nama),
    jabatan: String(row.jabatan),
    pangkatGol: row.pangkat_gol ? String(row.pangkat_gol) : undefined,
    bidangId: String(row.bidang_id),
    avatarBg: row.avatar_bg ? String(row.avatar_bg) : undefined,
    statusAsn: (row.status_asn as Employee['statusAsn']) || 'PNS',
  };
}

function mapTripRow(row: RowDataPacket): BusinessTrip {
  return {
    id: String(row.id),
    nomorSurat: String(row.nomor_surat),
    namaKegiatan: String(row.nama_kegiatan),
    bidangId: String(row.bidang_id),
    tujuan: String(row.tujuan),
    tanggalMulai: String(row.tanggal_mulai),
    tanggalSelesai: String(row.tanggal_selesai),
    karyawanIds: parseJsonValue<string[]>(row.karyawan_ids_json, []),
    keterangan: row.keterangan ? String(row.keterangan) : undefined,
    transportasi: row.transportasi ? String(row.transportasi) : undefined,
    biayaAnggaran: row.biaya_anggaran ? String(row.biaya_anggaran) : undefined,
    createdAt: String(row.created_at),
  };
}

function mapHolidayRow(row: RowDataPacket): HolidayEntry {
  return {
    id: String(row.id),
    tanggal: String(row.tanggal),
    keterangan: String(row.keterangan),
    jenis: row.jenis === 'Cuti Bersama' ? 'Cuti Bersama' : 'Libur Nasional',
  };
}

function mapExpenseStandardRow(row: RowDataPacket): ExpenseRegionCategory {
  return {
    id: String(row.id),
    scope: row.scope === 'luar-daerah' ? 'luar-daerah' : 'dalam-daerah',
    kodeWilayah: row.kode_wilayah ? String(row.kode_wilayah) : undefined,
    namaWilayah: String(row.nama_wilayah),
    daftarLokasi: parseJsonValue<string[]>(row.daftar_lokasi_json, []),
    tarifAsn: Number(row.tarif_asn || 0),
    tarifNonAsn: Number(row.tarif_non_asn || 0),
    satuan: row.satuan === 'Perjalanan' ? 'Perjalanan' : 'OH',
    keterangan: row.keterangan ? String(row.keterangan) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapLogRow(row: RowDataPacket): ActivityLogEntry {
  return {
    id: String(row.id),
    timestamp: String(row.timestamp),
    actorUsername: String(row.actor_username),
    actorDisplayName: String(row.actor_display_name),
    actorRole: row.actor_role === 'admin' ? 'admin' : 'operator',
    bidangId: row.bidang_id ? String(row.bidang_id) : undefined,
    bidangInisial: row.bidang_inisial ? String(row.bidang_inisial) : undefined,
    bidangNama: row.bidang_nama ? String(row.bidang_nama) : undefined,
    category: row.category as ActivityLogEntry['category'],
    action: row.action as ActivityLogEntry['action'],
    title: String(row.title),
    details: row.details ? String(row.details) : undefined,
  };
}

// --- Users & Operators ---
export async function getAllUsers(): Promise<StoredUser[]> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>('SELECT * FROM users ORDER BY created_at ASC');
    return rows.map(mapUserRow);
  }
  return readJsonUsers();
}

export async function findUserByUsername(username: string): Promise<StoredUser | null> {
  const clean = username.trim().toLowerCase();
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM users WHERE LOWER(username) = ? LIMIT 1',
      [clean]
    );
    return rows.length > 0 ? mapUserRow(rows[0]) : null;
  }
  const users = readJsonUsers();
  return users.find((u) => u.username.toLowerCase() === clean) || null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM users WHERE id = ? LIMIT 1',
      [id]
    );
    return rows.length > 0 ? mapUserRow(rows[0]) : null;
  }
  const users = readJsonUsers();
  return users.find((u) => u.id === id) || null;
}

export async function updateUserPassword(
  id: string,
  salt: string,
  hash: string,
  updatedAt: string
): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    await mysqlPool.execute(
      'UPDATE users SET password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?',
      [salt, hash, updatedAt, id]
    );
    return;
  }
  const users = readJsonUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx !== -1) {
    users[idx] = { ...users[idx], passwordSalt: salt, passwordHash: hash, updatedAt };
    writeJsonUsers(users);
  }
}

export async function createOperatorUser(user: StoredUser): Promise<StoredUser> {
  if (storageMode === 'mysql' && mysqlPool) {
    await mysqlPool.execute(
      `INSERT INTO users (id, username, display_name, role, bidang_id, bidang_nama, bidang_inisial, is_active, password_salt, password_hash, created_at)
       VALUES (?, ?, ?, 'operator', ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        user.username,
        user.displayName,
        user.bidangId || null,
        user.bidangNama || null,
        user.bidangInisial || null,
        user.isActive ? 1 : 0,
        user.passwordSalt,
        user.passwordHash,
        user.createdAt,
      ]
    );
    return user;
  }
  const users = readJsonUsers();
  users.push(user);
  writeJsonUsers(users);
  return user;
}

export async function updateOperatorUser(id: string, updated: StoredUser): Promise<StoredUser> {
  if (storageMode === 'mysql' && mysqlPool) {
    await mysqlPool.execute(
      `UPDATE users
       SET username = ?, display_name = ?, bidang_id = ?, bidang_nama = ?, bidang_inisial = ?, is_active = ?, password_salt = ?, password_hash = ?, updated_at = ?
       WHERE id = ? AND role = 'operator'`,
      [
        updated.username,
        updated.displayName,
        updated.bidangId || null,
        updated.bidangNama || null,
        updated.bidangInisial || null,
        updated.isActive ? 1 : 0,
        updated.passwordSalt,
        updated.passwordHash,
        updated.updatedAt || new Date().toISOString(),
        id,
      ]
    );
    return updated;
  }
  const users = readJsonUsers();
  const idx = users.findIndex((u) => u.id === id && u.role === 'operator');
  if (idx !== -1) {
    users[idx] = updated;
    writeJsonUsers(users);
  }
  return updated;
}

export async function deleteOperatorUser(id: string): Promise<boolean> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [result] = await mysqlPool.execute<mysql.ResultSetHeader>(
      "DELETE FROM users WHERE id = ? AND role = 'operator'",
      [id]
    );
    return result.affectedRows > 0;
  }
  const users = readJsonUsers();
  const idx = users.findIndex((u) => u.id === id && u.role === 'operator');
  if (idx === -1) return false;
  users.splice(idx, 1);
  writeJsonUsers(users);
  return true;
}

// --- Bootstrap Data ---
export async function getBootstrapData(
  isAdmin: boolean,
  actorUsername: string
): Promise<AppDataSnapshot & { storageMode: StorageMode; dbName?: string }> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [deptRows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM departments ORDER BY sort_order ASC, nama ASC'
    );
    const [empRows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM employees ORDER BY nama ASC'
    );
    const [tripRows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM trips ORDER BY tanggal_mulai ASC, created_at ASC'
    );
    const [holRows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM holidays ORDER BY tanggal ASC'
    );
    const [sbRows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM expense_standards ORDER BY scope ASC, kode_wilayah ASC, nama_wilayah ASC'
    );

    const [logRows] = isAdmin
      ? await mysqlPool.execute<RowDataPacket[]>(
          'SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT 500'
        )
      : await mysqlPool.execute<RowDataPacket[]>(
          'SELECT * FROM activity_logs WHERE actor_username = ? ORDER BY timestamp DESC LIMIT 500',
          [actorUsername]
        );

    return {
      departments: deptRows.map(mapDepartmentRow),
      employees: empRows.map(mapEmployeeRow),
      trips: tripRows.map(mapTripRow),
      holidays: holRows.map(mapHolidayRow),
      expenseStandards: sbRows.map(mapExpenseStandardRow),
      activityLogs: logRows.map(mapLogRow),
      storageMode: 'mysql',
      dbName: configuredDbName,
    };
  }

  const data = readJsonAppData();
  return {
    ...data,
    activityLogs: isAdmin
      ? data.activityLogs
      : data.activityLogs.filter((l) => l.actorUsername === actorUsername),
    storageMode: 'json',
  };
}

// --- Activity Logs ---
export async function insertActivityLog(entry: ActivityLogEntry): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    await mysqlPool.execute(
      `INSERT INTO activity_logs (id, timestamp, actor_username, actor_display_name, actor_role, bidang_id, bidang_inisial, bidang_nama, category, action, title, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.timestamp,
        entry.actorUsername,
        entry.actorDisplayName,
        entry.actorRole,
        entry.bidangId || null,
        entry.bidangInisial || null,
        entry.bidangNama || null,
        entry.category,
        entry.action,
        entry.title,
        entry.details || null,
      ]
    );
    return;
  }

  const data = readJsonAppData();
  data.activityLogs = [entry, ...data.activityLogs].slice(0, 500);
  writeJsonAppData(data);
}

export async function clearAllActivityLogs(): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    await mysqlPool.execute('DELETE FROM activity_logs');
    return;
  }
  const data = readJsonAppData();
  data.activityLogs = [];
  writeJsonAppData(data);
}

// --- Trips (SPPD) ---
export async function saveTripRecord(
  trip: BusinessTrip,
  options: { isUpdate: boolean; operatorBidangId?: string }
): Promise<{ ok: true; trip: BusinessTrip } | { ok: false; status: number; error: string }> {
  if (storageMode === 'mysql' && mysqlPool) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();

      if (options.isUpdate) {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          'SELECT * FROM trips WHERE id = ? LIMIT 1 FOR UPDATE',
          [trip.id]
        );
        if (existingRows.length === 0) {
          await conn.rollback();
          return { ok: false, status: 404, error: 'Data SPPD tidak ditemukan.' };
        }
        const current = mapTripRow(existingRows[0]);
        if (options.operatorBidangId && current.bidangId !== options.operatorBidangId) {
          await conn.rollback();
          return { ok: false, status: 403, error: 'Operator hanya dapat mengubah SPPD milik bidangnya sendiri.' };
        }
        trip.createdAt = current.createdAt;
      }

      const [allTripRows] = await conn.execute<RowDataPacket[]>('SELECT * FROM trips FOR UPDATE');
      const [empRows] = await conn.execute<RowDataPacket[]>('SELECT * FROM employees');
      const existingTrips = allTripRows.map(mapTripRow);
      const employees = empRows.map(mapEmployeeRow);

      const conflictMsg = findTripConflictMessage(
        existingTrips,
        employees,
        trip.karyawanIds,
        trip.tanggalMulai,
        trip.tanggalSelesai,
        options.isUpdate ? trip.id : undefined
      );
      if (conflictMsg) {
        await conn.rollback();
        return { ok: false, status: 409, error: conflictMsg };
      }

      if (options.isUpdate) {
        await conn.execute(
          `UPDATE trips
           SET nomor_surat = ?, nama_kegiatan = ?, bidang_id = ?, tujuan = ?, tanggal_mulai = ?, tanggal_selesai = ?, karyawan_ids_json = ?, keterangan = ?, transportasi = ?, biaya_anggaran = ?
           WHERE id = ?`,
          [
            trip.nomorSurat,
            trip.namaKegiatan,
            trip.bidangId,
            trip.tujuan,
            trip.tanggalMulai,
            trip.tanggalSelesai,
            JSON.stringify(trip.karyawanIds),
            trip.keterangan || null,
            trip.transportasi || null,
            trip.biayaAnggaran || null,
            trip.id,
          ]
        );
      } else {
        await conn.execute(
          `INSERT INTO trips (id, nomor_surat, nama_kegiatan, bidang_id, tujuan, tanggal_mulai, tanggal_selesai, karyawan_ids_json, keterangan, transportasi, biaya_anggaran, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            trip.id,
            trip.nomorSurat,
            trip.namaKegiatan,
            trip.bidangId,
            trip.tujuan,
            trip.tanggalMulai,
            trip.tanggalSelesai,
            JSON.stringify(trip.karyawanIds),
            trip.keterangan || null,
            trip.transportasi || null,
            trip.biayaAnggaran || null,
            trip.createdAt,
          ]
        );
      }

      await conn.commit();
      return { ok: true, trip };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  const data = readJsonAppData();
  if (options.isUpdate) {
    const existing = data.trips.find((t) => t.id === trip.id);
    if (!existing) {
      return { ok: false, status: 404, error: 'Data SPPD tidak ditemukan.' };
    }
    if (options.operatorBidangId && existing.bidangId !== options.operatorBidangId) {
      return { ok: false, status: 403, error: 'Operator hanya dapat mengubah SPPD milik bidangnya sendiri.' };
    }
    trip.createdAt = existing.createdAt;
  }

  const conflictMsg = findTripConflictMessage(
    data.trips,
    data.employees,
    trip.karyawanIds,
    trip.tanggalMulai,
    trip.tanggalSelesai,
    options.isUpdate ? trip.id : undefined
  );
  if (conflictMsg) {
    return { ok: false, status: 409, error: conflictMsg };
  }

  if (options.isUpdate) {
    data.trips = data.trips.map((t) => (t.id === trip.id ? trip : t));
  } else {
    data.trips.push(trip);
  }
  writeJsonAppData(data);
  return { ok: true, trip };
}

export async function deleteTripRecord(
  id: string,
  operatorBidangId?: string
): Promise<{ ok: true; deleted: BusinessTrip } | { ok: false; status: number; error: string }> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>('SELECT * FROM trips WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      return { ok: false, status: 404, error: 'Data SPPD tidak ditemukan.' };
    }
    const target = mapTripRow(rows[0]);
    if (operatorBidangId && target.bidangId !== operatorBidangId) {
      return { ok: false, status: 403, error: 'Operator hanya dapat menghapus SPPD milik bidangnya sendiri.' };
    }
    await mysqlPool.execute('DELETE FROM trips WHERE id = ?', [id]);
    return { ok: true, deleted: target };
  }

  const data = readJsonAppData();
  const target = data.trips.find((t) => t.id === id);
  if (!target) {
    return { ok: false, status: 404, error: 'Data SPPD tidak ditemukan.' };
  }
  if (operatorBidangId && target.bidangId !== operatorBidangId) {
    return { ok: false, status: 403, error: 'Operator hanya dapat menghapus SPPD milik bidangnya sendiri.' };
  }
  data.trips = data.trips.filter((t) => t.id !== id);
  writeJsonAppData(data);
  return { ok: true, deleted: target };
}

export async function bulkReplaceTrips(trips: BusinessTrip[]): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM trips');
      for (const t of trips) {
        await conn.execute(
          `INSERT INTO trips (id, nomor_surat, nama_kegiatan, bidang_id, tujuan, tanggal_mulai, tanggal_selesai, karyawan_ids_json, keterangan, transportasi, biaya_anggaran, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            t.id,
            t.nomorSurat || '-',
            t.namaKegiatan,
            t.bidangId,
            t.tujuan,
            t.tanggalMulai,
            t.tanggalSelesai,
            JSON.stringify(t.karyawanIds || []),
            t.keterangan || null,
            t.transportasi || null,
            t.biayaAnggaran || null,
            t.createdAt || new Date().toISOString(),
          ]
        );
      }
      await conn.commit();
      return;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  const data = readJsonAppData();
  data.trips = trips;
  writeJsonAppData(data);
}

// --- Departments (Bidang) ---
export async function saveDepartmentRecord(dept: Department, isUpdate: boolean): Promise<Department> {
  if (storageMode === 'mysql' && mysqlPool) {
    if (isUpdate) {
      await mysqlPool.execute(
        'UPDATE departments SET nama = ?, inisial = ?, deskripsi = ?, color_json = ? WHERE id = ?',
        [dept.nama, dept.inisial, dept.deskripsi || null, JSON.stringify(dept.color), dept.id]
      );
    } else {
      const [maxRows] = await mysqlPool.execute<RowDataPacket[]>(
        'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM departments'
      );
      const nextOrder = Number(maxRows[0]?.next_order || 0);
      await mysqlPool.execute(
        'INSERT INTO departments (id, nama, inisial, deskripsi, color_json, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        [dept.id, dept.nama, dept.inisial, dept.deskripsi || null, JSON.stringify(dept.color), nextOrder]
      );
    }
    return dept;
  }

  const data = readJsonAppData();
  if (isUpdate) {
    data.departments = data.departments.map((d) => (d.id === dept.id ? dept : d));
  } else {
    data.departments.push(dept);
  }
  writeJsonAppData(data);
  return dept;
}

export async function deleteDepartmentRecord(id: string): Promise<Department | null> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>('SELECT * FROM departments WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) return null;
    await mysqlPool.execute('DELETE FROM departments WHERE id = ?', [id]);
    return mapDepartmentRow(rows[0]);
  }

  const data = readJsonAppData();
  const target = data.departments.find((d) => d.id === id) || null;
  if (target) {
    data.departments = data.departments.filter((d) => d.id !== id);
    writeJsonAppData(data);
  }
  return target;
}

// --- Employees (Pegawai) ---
export async function saveEmployeeRecord(emp: Employee, isUpdate: boolean): Promise<Employee> {
  if (storageMode === 'mysql' && mysqlPool) {
    if (isUpdate) {
      await mysqlPool.execute(
        'UPDATE employees SET nip = ?, nama = ?, jabatan = ?, pangkat_gol = ?, bidang_id = ?, avatar_bg = ?, status_asn = ? WHERE id = ?',
        [
          emp.nip,
          emp.nama,
          emp.jabatan,
          emp.pangkatGol || null,
          emp.bidangId,
          emp.avatarBg || null,
          emp.statusAsn || 'PNS',
          emp.id,
        ]
      );
    } else {
      await mysqlPool.execute(
        'INSERT INTO employees (id, nip, nama, jabatan, pangkat_gol, bidang_id, avatar_bg, status_asn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          emp.id,
          emp.nip,
          emp.nama,
          emp.jabatan,
          emp.pangkatGol || null,
          emp.bidangId,
          emp.avatarBg || null,
          emp.statusAsn || 'PNS',
        ]
      );
    }
    return emp;
  }

  const data = readJsonAppData();
  if (isUpdate) {
    data.employees = data.employees.map((e) => (e.id === emp.id ? emp : e));
  } else {
    data.employees.push(emp);
  }
  writeJsonAppData(data);
  return emp;
}

export async function deleteEmployeeRecord(id: string): Promise<Employee | null> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>('SELECT * FROM employees WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) return null;
    await mysqlPool.execute('DELETE FROM employees WHERE id = ?', [id]);
    return mapEmployeeRow(rows[0]);
  }

  const data = readJsonAppData();
  const target = data.employees.find((e) => e.id === id) || null;
  if (target) {
    data.employees = data.employees.filter((e) => e.id !== id);
    writeJsonAppData(data);
  }
  return target;
}

export async function bulkReplaceEmployees(employees: Employee[]): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM employees');
      for (const e of employees) {
        await conn.execute(
          'INSERT INTO employees (id, nip, nama, jabatan, pangkat_gol, bidang_id, avatar_bg, status_asn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            e.id,
            e.nip || '-',
            e.nama,
            e.jabatan,
            e.pangkatGol || null,
            e.bidangId,
            e.avatarBg || null,
            e.statusAsn || 'PNS',
          ]
        );
      }
      await conn.commit();
      return;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  const data = readJsonAppData();
  data.employees = employees;
  writeJsonAppData(data);
}

// --- Holidays (Tanggal Merah) ---
export async function upsertHolidayRecord(entry: HolidayEntry): Promise<{ holiday: HolidayEntry; updated: boolean }> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM holidays WHERE tanggal = ? LIMIT 1',
      [entry.tanggal]
    );
    if (rows.length > 0) {
      const existingId = String(rows[0].id);
      await mysqlPool.execute(
        'UPDATE holidays SET keterangan = ?, jenis = ? WHERE id = ?',
        [entry.keterangan, entry.jenis, existingId]
      );
      return { holiday: { ...entry, id: existingId }, updated: true };
    }
    await mysqlPool.execute(
      'INSERT INTO holidays (id, tanggal, keterangan, jenis) VALUES (?, ?, ?, ?)',
      [entry.id, entry.tanggal, entry.keterangan, entry.jenis]
    );
    return { holiday: entry, updated: false };
  }

  const data = readJsonAppData();
  const existing = data.holidays.find((h) => h.tanggal === entry.tanggal);
  if (existing) {
    const merged: HolidayEntry = { ...existing, keterangan: entry.keterangan, jenis: entry.jenis };
    data.holidays = data.holidays.map((h) => (h.tanggal === entry.tanggal ? merged : h));
    writeJsonAppData(data);
    return { holiday: merged, updated: true };
  }
  data.holidays.push(entry);
  writeJsonAppData(data);
  return { holiday: entry, updated: false };
}

export async function deleteHolidayRecord(id: string): Promise<HolidayEntry | null> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>('SELECT * FROM holidays WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) return null;
    await mysqlPool.execute('DELETE FROM holidays WHERE id = ?', [id]);
    return mapHolidayRow(rows[0]);
  }

  const data = readJsonAppData();
  const target = data.holidays.find((h) => h.id === id) || null;
  if (target) {
    data.holidays = data.holidays.filter((h) => h.id !== id);
    writeJsonAppData(data);
  }
  return target;
}

// --- Expense Standards (Standar Belanja) ---
export async function saveExpenseStandardRecord(
  item: ExpenseRegionCategory,
  isUpdate: boolean
): Promise<ExpenseRegionCategory> {
  if (storageMode === 'mysql' && mysqlPool) {
    if (isUpdate) {
      await mysqlPool.execute(
        `UPDATE expense_standards
         SET scope = ?, kode_wilayah = ?, nama_wilayah = ?, daftar_lokasi_json = ?, tarif_asn = ?, tarif_non_asn = ?, satuan = ?, keterangan = ?, updated_at = ?
         WHERE id = ?`,
        [
          item.scope,
          item.kodeWilayah || null,
          item.namaWilayah,
          JSON.stringify(item.daftarLokasi),
          item.tarifAsn,
          item.tarifNonAsn,
          item.satuan,
          item.keterangan || null,
          item.updatedAt || new Date().toISOString(),
          item.id,
        ]
      );
    } else {
      await mysqlPool.execute(
        `INSERT INTO expense_standards (id, scope, kode_wilayah, nama_wilayah, daftar_lokasi_json, tarif_asn, tarif_non_asn, satuan, keterangan, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.scope,
          item.kodeWilayah || null,
          item.namaWilayah,
          JSON.stringify(item.daftarLokasi),
          item.tarifAsn,
          item.tarifNonAsn,
          item.satuan,
          item.keterangan || null,
          item.updatedAt || new Date().toISOString(),
        ]
      );
    }
    return item;
  }

  const data = readJsonAppData();
  if (isUpdate) {
    data.expenseStandards = data.expenseStandards.map((s) => (s.id === item.id ? item : s));
  } else {
    data.expenseStandards.push(item);
  }
  writeJsonAppData(data);
  return item;
}

export async function deleteExpenseStandardRecord(id: string): Promise<ExpenseRegionCategory | null> {
  if (storageMode === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>(
      'SELECT * FROM expense_standards WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0) return null;
    await mysqlPool.execute('DELETE FROM expense_standards WHERE id = ?', [id]);
    return mapExpenseStandardRow(rows[0]);
  }

  const data = readJsonAppData();
  const target = data.expenseStandards.find((s) => s.id === id) || null;
  if (target) {
    data.expenseStandards = data.expenseStandards.filter((s) => s.id !== id);
    writeJsonAppData(data);
  }
  return target;
}

// --- Full Backup Restore ---
export async function restoreFullBackup(payload: AppDataSnapshot): Promise<void> {
  if (storageMode === 'mysql' && mysqlPool) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM activity_logs');
      await conn.execute('DELETE FROM trips');
      await conn.execute('DELETE FROM holidays');
      await conn.execute('DELETE FROM expense_standards');
      await conn.execute('DELETE FROM employees');
      await conn.execute('DELETE FROM departments');

      for (let i = 0; i < payload.departments.length; i++) {
        const d = payload.departments[i];
        await conn.execute(
          'INSERT INTO departments (id, nama, inisial, deskripsi, color_json, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          [d.id, d.nama, d.inisial, d.deskripsi || null, JSON.stringify(d.color), i]
        );
      }

      for (const e of payload.employees) {
        await conn.execute(
          'INSERT INTO employees (id, nip, nama, jabatan, pangkat_gol, bidang_id, avatar_bg, status_asn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [e.id, e.nip || '-', e.nama, e.jabatan, e.pangkatGol || null, e.bidangId, e.avatarBg || null, e.statusAsn || 'PNS']
        );
      }

      for (const t of payload.trips) {
        await conn.execute(
          `INSERT INTO trips (id, nomor_surat, nama_kegiatan, bidang_id, tujuan, tanggal_mulai, tanggal_selesai, karyawan_ids_json, keterangan, transportasi, biaya_anggaran, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            t.id,
            t.nomorSurat || '-',
            t.namaKegiatan,
            t.bidangId,
            t.tujuan,
            t.tanggalMulai,
            t.tanggalSelesai,
            JSON.stringify(t.karyawanIds || []),
            t.keterangan || null,
            t.transportasi || null,
            t.biayaAnggaran || null,
            t.createdAt || new Date().toISOString(),
          ]
        );
      }

      for (const h of payload.holidays) {
        await conn.execute(
          'INSERT INTO holidays (id, tanggal, keterangan, jenis) VALUES (?, ?, ?, ?)',
          [h.id, h.tanggal, h.keterangan, h.jenis || 'Libur Nasional']
        );
      }

      for (const s of payload.expenseStandards) {
        await conn.execute(
          `INSERT INTO expense_standards (id, scope, kode_wilayah, nama_wilayah, daftar_lokasi_json, tarif_asn, tarif_non_asn, satuan, keterangan, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.id,
            s.scope,
            s.kodeWilayah || null,
            s.namaWilayah,
            JSON.stringify(s.daftarLokasi || []),
            s.tarifAsn || 0,
            s.tarifNonAsn || 0,
            s.satuan || 'OH',
            s.keterangan || null,
            s.updatedAt || null,
          ]
        );
      }

      for (const l of payload.activityLogs.slice(0, 500)) {
        await conn.execute(
          `INSERT INTO activity_logs (id, timestamp, actor_username, actor_display_name, actor_role, bidang_id, bidang_inisial, bidang_nama, category, action, title, details)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            l.id,
            l.timestamp,
            l.actorUsername,
            l.actorDisplayName,
            l.actorRole,
            l.bidangId || null,
            l.bidangInisial || null,
            l.bidangNama || null,
            l.category,
            l.action,
            l.title,
            l.details || null,
          ]
        );
      }

      await conn.commit();
      return;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  writeJsonAppData({
    ...payload,
    activityLogs: payload.activityLogs.slice(0, 500),
  });
}
