import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import rateLimit from 'express-rate-limit'
import { createHash } from 'node:crypto'
import { pool, initializeDatabase } from './db.js'

const app = express()
const JWT_SECRET = process.env.JWT_SECRET || ''
if (JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET wajib diisi dengan minimal 32 karakter. Salin server/.env.example ke server/.env (lokal) atau isi Environment Variables di Vercel.')
}
// Vercel / reverse proxy: IP pengguna dibaca dari X-Forwarded-For (dibutuhkan express-rate-limit)
app.set('trust proxy', 1)
app.use(helmet())
app.use(cors({ origin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(v => v.trim()), credentials: false }))
app.use(express.json({ limit: '1mb' }))
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false })

const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''))
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
const publicUser = row => ({ id: row.id, full_name: row.full_name, email: row.email, role: row.role, is_active: row.is_active, created_at: row.created_at })
const signToken = user => jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' })
const audit = (actor, action, type, id, status = 'success') => pool.query('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,status) VALUES($1,$2,$3,$4,$5)', [actor || null, action, type || null, id || null, status]).catch(() => {})
const auth = asyncRoute(async (req, res, next) => {
  const value = req.headers.authorization || ''
  const token = value.startsWith('Bearer ') ? value.slice(7) : null
  if (!token) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' })
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    const { rows } = await pool.query('SELECT id,full_name,email,role,is_active FROM users WHERE id=$1', [decoded.sub])
    if (!rows[0] || !rows[0].is_active) return res.status(401).json({ error: 'Akun tidak ditemukan atau dinonaktifkan.' })
    req.user = rows[0]
    next()
  } catch { return res.status(401).json({ error: 'Sesi tidak valid atau telah kedaluwarsa.' }) }
})
const adminOnly = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Akses hanya untuk administrator.' })
const fingerprintFor = jwk => createHash('sha256').update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })).digest('hex')
const validPublicJwk = jwk => jwk && jwk.kty === 'EC' && jwk.crv === 'P-256' && typeof jwk.x === 'string' && typeof jwk.y === 'string' && !('d' in jwk)

let readyPromise = null
export function ensureReady() {
  if (!readyPromise) readyPromise = (async () => { await initializeDatabase(); await seedAdmin() })().catch(err => { readyPromise = null; throw err })
  return readyPromise
}
app.use('/api', (req, _res, next) => req.path === '/health' ? next() : ensureReady().then(() => next(), next))

app.get('/api/health', asyncRoute(async (_req, res) => {
  let database = 'ok'
  try { await pool.query('SELECT 1') } catch { database = 'error' }
  res.status(database === 'ok' ? 200 : 503).json({ status: database === 'ok' ? 'ok' : 'degraded', database, service: 'ResearchSeal API', time: new Date().toISOString() })
}))

app.post('/api/auth/register', authLimiter, asyncRoute(async (req, res) => {
  const { full_name, email, password } = req.body || {}
  if (!full_name?.trim() || !email?.trim() || !password) return res.status(400).json({ error: 'Nama, email, dan kata sandi wajib diisi.' })
  if (full_name.trim().length > 140 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10) return res.status(400).json({ error: 'Gunakan email yang valid dan kata sandi minimal 10 karakter.' })
  const hash = await bcrypt.hash(password, 12)
  try {
    const { rows } = await pool.query('INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,\'researcher\') RETURNING id,full_name,email,role,is_active,created_at', [full_name.trim(), email.toLowerCase().trim(), hash])
    await audit(rows[0].id, 'account.registered', 'user', rows[0].id)
    res.status(201).json({ user: publicUser(rows[0]) })
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'Email sudah terdaftar.' }); throw e }
}))

app.post('/api/auth/login', authLimiter, asyncRoute(async (req, res) => {
  const { email, password } = req.body || {}
  if (!email || !password) return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' })
  const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [String(email).toLowerCase().trim()])
  const user = rows[0]
  if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Email atau kata sandi tidak benar.' })
  await audit(user.id, 'account.login', 'user', user.id)
  res.json({ token: signToken(user), user: publicUser(user) })
}))
app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }))

app.get('/api/keys', auth, asyncRoute(async (req, res) => {
  const search = `%${String(req.query.search || '').slice(0, 80)}%`
  const { rows } = await pool.query(`SELECT k.id,k.owner_id,k.label,k.public_jwk,k.fingerprint,k.curve,k.status,k.created_at,u.full_name,u.email
    FROM public_keys k JOIN users u ON u.id=k.owner_id
    WHERE k.status='active' AND (u.full_name ILIKE $1 OR u.email ILIKE $1 OR k.label ILIKE $1)
    ORDER BY k.created_at DESC LIMIT 100`, [search])
  res.json({ keys: rows })
}))
app.get('/api/keys/mine', auth, asyncRoute(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM public_keys WHERE owner_id=$1 ORDER BY created_at DESC', [req.user.id])
  res.json({ keys: rows })
}))
app.get('/api/keys/status/:fingerprint', auth, asyncRoute(async (req, res) => {
  if (!/^[a-f0-9]{64}$/i.test(req.params.fingerprint)) return res.status(400).json({ error: 'Fingerprint tidak valid.' })
  const { rows } = await pool.query('SELECT k.status,k.fingerprint,k.label,u.full_name,u.email FROM public_keys k JOIN users u ON u.id=k.owner_id WHERE k.fingerprint=$1 LIMIT 1', [req.params.fingerprint])
  if (!rows[0]) return res.json({ status: 'unknown' })
  res.json({ status: rows[0].status, key: rows[0] })
}))
app.post('/api/keys', auth, asyncRoute(async (req, res) => {
  if (req.user.role !== 'researcher') return res.status(403).json({ error: 'Hanya mahasiswa/peneliti yang dapat menerbitkan public key.' })
  const { label, public_jwk, fingerprint } = req.body || {}
  if (!validPublicJwk(public_jwk)) return res.status(400).json({ error: 'Public key harus berupa JWK EC P-256 tanpa komponen private key.' })
  const expected = fingerprintFor(public_jwk)
  if (fingerprint !== expected) return res.status(400).json({ error: 'Fingerprint public key tidak sesuai.' })
  const { rows } = await pool.query(`INSERT INTO public_keys(owner_id,label,public_jwk,fingerprint,curve)
    VALUES($1,$2,$3,$4,'P-256') RETURNING *`, [req.user.id, String(label || 'Kunci ECDSA P-256').slice(0, 120), public_jwk, expected])
  await audit(req.user.id, 'key.published', 'public_key', rows[0].id)
  res.status(201).json({ key: rows[0] })
}))
app.patch('/api/keys/:id/revoke', auth, asyncRoute(async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID kunci tidak valid.' })
  const { rows } = await pool.query('UPDATE public_keys SET status=\'revoked\',revoked_at=NOW() WHERE id=$1 AND status=\'active\' AND (owner_id=$2 OR $3=\'admin\') RETURNING *', [req.params.id, req.user.id, req.user.role])
  if (!rows[0]) return res.status(404).json({ error: 'Kunci tidak ditemukan, sudah dicabut, atau bukan milik Anda.' })
  await audit(req.user.id, 'key.revoked', 'public_key', rows[0].id)
  res.json({ key: rows[0] })
}))

app.post('/api/history/sign', auth, asyncRoute(async (req, res) => {
  if (req.user.role !== 'researcher') return res.status(403).json({ error: 'Hanya mahasiswa/peneliti yang dapat mencatat proses signing.' })
  const { document_name, document_size, document_hash, key_fingerprint, signature_json } = req.body || {}
  if (!document_name || !/^[a-f0-9]{64}$/i.test(document_hash || '') || !/^[a-f0-9]{64}$/i.test(key_fingerprint || '') || !signature_json) return res.status(400).json({ error: 'Metadata penandatanganan tidak lengkap.' })
  if (JSON.stringify(signature_json).length > 50000 || signature_json.public_key?.d) return res.status(400).json({ error: 'Signature JSON terlalu besar atau memuat komponen private key.' })
  const { rows } = await pool.query(`INSERT INTO signature_records(signer_id,document_name,document_size,document_hash,key_fingerprint,signature_json)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,signed_at`, [req.user.id, String(document_name).slice(0,255), Math.max(0, Number(document_size) || 0), document_hash, key_fingerprint, signature_json])
  await audit(req.user.id, 'document.signed', 'signature_record', rows[0].id)
  res.status(201).json({ record: rows[0] })
}))
app.post('/api/history/verify', auth, asyncRoute(async (req, res) => {
  const { document_name, computed_hash, key_fingerprint, result, reason } = req.body || {}
  if (!document_name || !/^[a-f0-9]{64}$/i.test(computed_hash || '') || typeof result !== 'boolean') return res.status(400).json({ error: 'Metadata verifikasi tidak lengkap.' })
  const { rows } = await pool.query(`INSERT INTO verification_records(verifier_id,document_name,computed_hash,key_fingerprint,result,reason)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,verified_at`, [req.user.id, String(document_name).slice(0,255), computed_hash, key_fingerprint || null, result, String(reason || '').slice(0,2000)])
  await audit(req.user.id, 'document.verified', 'verification_record', rows[0].id)
  res.status(201).json({ record: rows[0] })
}))
app.get('/api/history', auth, asyncRoute(async (req, res) => {
  const [signs, verifies] = await Promise.all([
    pool.query('SELECT id,document_name,document_size,document_hash,key_fingerprint,signed_at FROM signature_records WHERE signer_id=$1 ORDER BY signed_at DESC LIMIT 100', [req.user.id]),
    pool.query('SELECT id,document_name,computed_hash,key_fingerprint,result,reason,verified_at FROM verification_records WHERE verifier_id=$1 ORDER BY verified_at DESC LIMIT 100', [req.user.id])
  ])
  const items = [
    ...signs.rows.map(r => ({ ...r, type: 'signed', timestamp: r.signed_at })),
    ...verifies.rows.map(r => ({ ...r, type: 'verified', timestamp: r.verified_at }))
  ].sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0,100)
  res.json({ items })
}))

app.get('/api/admin/users', auth, adminOnly, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query('SELECT id,full_name,email,role,is_active,created_at FROM users ORDER BY created_at DESC LIMIT 300')
  res.json({ users: rows })
}))
app.get('/api/admin/keys', auth, adminOnly, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(`SELECT k.id,k.owner_id,k.label,k.public_jwk,k.fingerprint,k.curve,k.status,k.created_at,k.revoked_at,u.full_name,u.email
    FROM public_keys k JOIN users u ON u.id=k.owner_id ORDER BY k.created_at DESC LIMIT 500`)
  res.json({ keys: rows })
}))
app.patch('/api/admin/users/:id', auth, adminOnly, asyncRoute(async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'ID pengguna tidak valid.' })
  const { role, is_active } = req.body || {}
  if (!['researcher','reviewer','admin'].includes(role) || typeof is_active !== 'boolean') return res.status(400).json({ error: 'Role atau status akun tidak valid.' })
  if (req.params.id === req.user.id && (!is_active || role !== 'admin')) return res.status(400).json({ error: 'Administrator tidak dapat menonaktifkan atau menurunkan peran akunnya sendiri.' })
  const { rows } = await pool.query('UPDATE users SET role=$1,is_active=$2,updated_at=NOW() WHERE id=$3 RETURNING id,full_name,email,role,is_active,created_at', [role,is_active,req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  await audit(req.user.id, 'user.updated', 'user', rows[0].id)
  res.json({ user: publicUser(rows[0]) })
}))

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))
app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: process.env.NODE_ENV === 'production' ? 'Terjadi kesalahan pada server.' : err.message || 'Internal server error' })
})

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password) return
  if (password.length < 12) throw new Error('ADMIN_PASSWORD harus minimal 12 karakter.')
  const existing = await pool.query('SELECT id FROM users WHERE email=$1', [email.toLowerCase()])
  if (!existing.rows[0]) {
    const hash = await bcrypt.hash(password, 12)
    await pool.query('INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,\'admin\')', [process.env.ADMIN_NAME || 'ResearchSeal Admin', email.toLowerCase(), hash])
    console.log(`Admin awal dibuat: ${email}`)
  }
}

export default app
