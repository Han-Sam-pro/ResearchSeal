import pg from 'pg'
const { Pool } = pg
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined })

export async function initializeDatabase() {
  await pool.query(`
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
  `)
}
