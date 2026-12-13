import pg from 'pg'
const { Pool } = pg

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL wajib diisi. Isi server/.env (lokal) atau Environment Variables di Vercel dengan connection string PostgreSQL / Neon.')
}

// SSL:
// - Neon / cloud: cukup tulis sslmode=verify-full (atau require) di DATABASE_URL.
//   Parameter sslmode di URL selalu didahulukan oleh driver pg.
// - DATABASE_SSL=true dipakai jika URL tidak memuat sslmode.
//   Sertifikat server tetap diverifikasi, kecuali DATABASE_SSL_REJECT_UNAUTHORIZED=false
//   (hanya untuk server dengan sertifikat self-signed, jangan untuk Neon).
const urlHasSslMode = /[?&]sslmode=/i.test(connectionString)
const ssl = !urlHasSslMode && process.env.DATABASE_SSL === 'true'
  ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
  : undefined

export const pool = new Pool({
  connectionString,
  ssl,
  max: Number(process.env.DATABASE_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  // Neon dapat butuh beberapa detik untuk membangunkan compute yang sedang suspend.
  connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS || 15_000)
})

// Tanpa handler ini, koneksi idle yang diputus server (mis. Neon compute suspend/scale-to-zero)
// memicu event 'error' yang tidak ditangani dan membuat proses Node berhenti.
pool.on('error', err => {
  console.error('Koneksi database idle terputus; pool akan membuat koneksi baru saat dibutuhkan.', err.message)
})

export const SCHEMA_SQL = `
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      full_name VARCHAR(140) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'researcher' CHECK (role IN ('researcher','reviewer','admin')),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS public_keys (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label VARCHAR(120) NOT NULL,
      public_jwk JSONB NOT NULL,
      fingerprint CHAR(64) NOT NULL UNIQUE,
      curve VARCHAR(30) NOT NULL DEFAULT 'P-256',
      status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_public_keys_owner ON public_keys(owner_id);
    CREATE INDEX IF NOT EXISTS idx_public_keys_status ON public_keys(status);
    CREATE TABLE IF NOT EXISTS signature_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      signer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_name VARCHAR(255) NOT NULL,
      document_size BIGINT NOT NULL DEFAULT 0,
      document_hash CHAR(64) NOT NULL,
      algorithm VARCHAR(20) NOT NULL DEFAULT 'ECDSA',
      curve VARCHAR(30) NOT NULL DEFAULT 'P-256',
      key_fingerprint CHAR(64) NOT NULL,
      signature_json JSONB NOT NULL,
      signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_signature_records_signer ON signature_records(signer_id, signed_at DESC);
    CREATE TABLE IF NOT EXISTS verification_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      verifier_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_name VARCHAR(255) NOT NULL,
      computed_hash CHAR(64) NOT NULL,
      signature_record_id UUID REFERENCES signature_records(id) ON DELETE SET NULL,
      key_fingerprint CHAR(64),
      result BOOLEAN NOT NULL,
      reason TEXT NOT NULL,
      verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_verification_records_verifier ON verification_records(verifier_id, verified_at DESC);
    CREATE TABLE IF NOT EXISTS audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(80),
      entity_id VARCHAR(100),
      status VARCHAR(20) NOT NULL DEFAULT 'success',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);
`

export async function initializeDatabase() {
  await pool.query(SCHEMA_SQL)
}
