-- Skema Database MySQL / MariaDB untuk SIM-SPPD (XAMPP Lokal)
-- Catatan: Server Node.js juga akan membuat tabel-tabel ini secara otomatis saat startup
-- apabila kredensial DB_* di file .env sudah diisi.

CREATE DATABASE IF NOT EXISTS `sim_sppd`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `sim_sppd`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `display_name` VARCHAR(150) NOT NULL,
  `role` ENUM('admin', 'operator') NOT NULL DEFAULT 'operator',
  `bidang_id` VARCHAR(64) NULL,
  `bidang_nama` VARCHAR(150) NULL,
  `bidang_inisial` VARCHAR(32) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `password_salt` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `updated_at` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `departments` (
  `id` VARCHAR(64) NOT NULL,
  `nama` VARCHAR(200) NOT NULL,
  `inisial` VARCHAR(32) NOT NULL,
  `deskripsi` TEXT NULL,
  `color_json` JSON NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `employees` (
  `id` VARCHAR(64) NOT NULL,
  `nip` VARCHAR(64) NOT NULL,
  `nama` VARCHAR(200) NOT NULL,
  `jabatan` VARCHAR(200) NOT NULL,
  `pangkat_gol` VARCHAR(120) NULL,
  `bidang_id` VARCHAR(64) NOT NULL,
  `avatar_bg` VARCHAR(64) NULL,
  `status_asn` VARCHAR(32) NOT NULL DEFAULT 'PNS',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_employees_bidang` (`bidang_id`),
  KEY `idx_employees_nama` (`nama`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trips` (
  `id` VARCHAR(64) NOT NULL,
  `nomor_surat` VARCHAR(120) NOT NULL,
  `nama_kegiatan` VARCHAR(300) NOT NULL,
  `bidang_id` VARCHAR(64) NOT NULL,
  `tujuan` VARCHAR(255) NOT NULL,
  `tanggal_mulai` VARCHAR(10) NOT NULL,
  `tanggal_selesai` VARCHAR(10) NOT NULL,
  `karyawan_ids_json` JSON NOT NULL,
  `keterangan` TEXT NULL,
  `transportasi` VARCHAR(120) NULL,
  `biaya_anggaran` VARCHAR(150) NULL,
  `created_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_trips_bidang` (`bidang_id`),
  KEY `idx_trips_dates` (`tanggal_mulai`, `tanggal_selesai`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `holidays` (
  `id` VARCHAR(64) NOT NULL,
  `tanggal` VARCHAR(10) NOT NULL,
  `keterangan` VARCHAR(255) NOT NULL,
  `jenis` VARCHAR(32) NOT NULL DEFAULT 'Libur Nasional',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_holidays_tanggal` (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `expense_standards` (
  `id` VARCHAR(64) NOT NULL,
  `scope` VARCHAR(32) NOT NULL,
  `kode_wilayah` VARCHAR(64) NULL,
  `nama_wilayah` VARCHAR(200) NOT NULL,
  `daftar_lokasi_json` JSON NOT NULL,
  `tarif_asn` BIGINT NOT NULL DEFAULT 0,
  `tarif_non_asn` BIGINT NOT NULL DEFAULT 0,
  `satuan` VARCHAR(32) NOT NULL DEFAULT 'OH',
  `keterangan` TEXT NULL,
  `updated_at` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_expense_scope` (`scope`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` VARCHAR(80) NOT NULL,
  `timestamp` VARCHAR(40) NOT NULL,
  `actor_username` VARCHAR(64) NOT NULL,
  `actor_display_name` VARCHAR(150) NOT NULL,
  `actor_role` VARCHAR(20) NOT NULL,
  `bidang_id` VARCHAR(64) NULL,
  `bidang_inisial` VARCHAR(32) NULL,
  `bidang_nama` VARCHAR(150) NULL,
  `category` VARCHAR(40) NOT NULL,
  `action` VARCHAR(40) NOT NULL,
  `title` VARCHAR(300) NOT NULL,
  `details` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_logs_timestamp` (`timestamp`),
  KEY `idx_logs_actor` (`actor_username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
