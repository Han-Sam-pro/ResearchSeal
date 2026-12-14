import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  Activity, ArrowDownToLine, BadgeCheck, Check, CheckCircle2, ChevronRight, CircleAlert, ClipboardCheck,
  FileCheck2, FileSignature, Fingerprint, KeyRound, Menu, Shield, ShieldAlert, ShieldCheck, Upload, X
} from 'lucide-react'
import { downloadJson, generateKeyPair, keyFingerprint, publicPart, readJsonFile, signDocument, verifyDocument, type PublicJwk, type SignatureFile } from './lib/crypto'

// ResearchSeal tanpa login: seluruh proses (pembuatan kunci, penandatanganan, verifikasi)
// berjalan di browser. Tidak ada server, database, atau akun.

const SIGNER_NAME_KEY = 'researchseal_signer_name'
const SIGNER_EMAIL_KEY = 'researchseal_signer_email'
function readPref(key: string) { try { return localStorage.getItem(key) || '' } catch { return '' } }
function savePref(key: string, value: string) { try { localStorage.setItem(key, value) } catch { /* penyimpanan browser tidak tersedia */ } }

const MAX_SIZE = 20 * 1024 * 1024

function App() {
  const location = useLocation()
  const [mobileNav, setMobileNav] = useState(false)
  useEffect(() => { setMobileNav(false) }, [location.pathname])
  const pageTitle: Record<string, string> = { '/keys': 'Buat Kunci', '/sign': 'Tanda Tangani Dokumen', '/verify': 'Verifikasi Dokumen' }
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><ShieldCheck size={22}/></div><div><b>ResearchSeal</b><small>DIGITAL SIGNATURE</small></div><button className="icon-btn mobile-close" aria-label="Tutup menu" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="nav-label">LANGKAH</div>
      <nav className="nav-list">
        <NavItem to="/keys" icon={<KeyRound size={18}/>} label="1. Buat Kunci" />
        <NavItem to="/sign" icon={<FileSignature size={18}/>} label="2. Tanda Tangani" />
        <NavItem to="/verify" icon={<ShieldCheck size={18}/>} label="3. Verifikasi" />
      </nav>
      <div className="sidebar-bottom">
        <div className="security-note"><div className="security-note-icon"><Shield size={17}/></div><div><b>Private by design</b><p>Dokumen dan private key tidak pernah keluar dari browser Anda. Tidak ada akun dan tidak ada server.</p></div></div>
      </div>
    </aside>
    {mobileNav && <div className="nav-scrim" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-btn menu-toggle" aria-label="Buka menu" onClick={() => setMobileNav(true)}><Menu/></button><div className="breadcrumbs"><span>ResearchSeal</span><ChevronRight size={14}/><b>{pageTitle[location.pathname] || 'ResearchSeal'}</b></div></div><div className="topbar-right"><div className="connection connected"><span/>Diproses lokal di browser</div><div className="topbar-date">{new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date())}</div></div></header>
      <div className="page-wrap"><Routes>
        <Route path="/" element={<Navigate to="/keys" replace/>}/>
        <Route path="/keys" element={<KeysPage/>}/>
        <Route path="/sign" element={<SigningPage/>}/>
        <Route path="/verify" element={<VerificationPage/>}/>
        <Route path="*" element={<Navigate to="/keys" replace/>}/>
      </Routes></div>
      <footer className="footer"><span>© {new Date().getFullYear()} ResearchSeal</span><span><Shield size={13}/> SHA-256 · ECDSA P-256 · Web Crypto API</span></footer>
    </main>
  </div>
}

function NavItem({ to, icon, label }: { to: string; icon: ReactNode; label: string }) { return <NavLink to={to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>{icon}<span>{label}</span>{to === '/verify' && <span className="nav-tag">CORE</span>}</NavLink> }
function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) { return <div className="page-heading"><div><div className="eyebrow"><span/>{eyebrow}</div><h1>{title}</h1><p>{description}</p></div></div> }
function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) { return <div className="empty-state"><div className="empty-icon">{icon}</div><b>{title}</b><p>{body}</p></div> }
function Alert({ kind = 'info', children }: { kind?: 'info' | 'success' | 'error' | 'warning'; children: ReactNode }) { return <div className={`alert alert-${kind}`}>{kind === 'success' ? <CheckCircle2 size={17}/> : kind === 'error' ? <CircleAlert size={17}/> : kind === 'warning' ? <ShieldAlert size={17}/> : <Activity size={17}/>}<div>{children}</div></div> }
function Button({ children, onClick, variant = 'primary', disabled = false }: { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost'; disabled?: boolean }) { return <button type="button" className={`btn btn-${variant}`} onClick={onClick} disabled={disabled}>{children}</button> }
function formatDate(date: string) { return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date)) }
function shortHash(s?: string) { return s ? `${s.slice(0, 12)}…${s.slice(-8)}` : '—' }
function slug(s: string) { return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'researchseal' }
function errorText(e: unknown, fallback: string) { return e instanceof Error ? e.message : fallback }

function KeysPage() {
  const [label, setLabel] = useState(() => readPref(SIGNER_NAME_KEY) || '')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [pair, setPair] = useState<{ privateJwk: JsonWebKey; publicJwk: PublicJwk; fingerprint: string; base: string } | null>(null)
  const [saved, setSaved] = useState({ priv: false, pub: false })
  const create = async () => {
    if (pair && !saved.priv && !window.confirm('Private key sebelumnya belum diunduh dan akan hilang. Buat pasangan kunci baru?')) return
    setError(''); setGenerating(true)
    try {
      // File diunduh lewat tombol terpisah (satu klik = satu unduhan) supaya browser tidak memblokir unduhan kedua.
      setPair({ ...(await generateKeyPair()), base: slug(label) }); setSaved({ priv: false, pub: false })
    } catch (e) { setError(errorText(e, 'Gagal membuat pasangan kunci.')) } finally { setGenerating(false) }
  }
  return <><PageHeading eyebrow="LANGKAH 1 · KEY GENERATION" title="Buat Pasangan Kunci" description="Buat private key untuk menandatangani dan public key untuk dibagikan kepada pemeriksa dokumen."/>
    <div className="key-intro panel"><div className="key-intro-icon"><KeyRound size={24}/></div><div className="key-intro-copy"><h3>Dua kunci, dua peran</h3><p><b>Private key</b> dipakai untuk membuat tanda tangan dan hanya Anda yang menyimpannya. <b>Public key</b> dibagikan kepada pemeriksa supaya mereka bisa memastikan dokumen benar-benar ditandatangani oleh Anda dan tidak diubah.</p><div className="key-security-tags"><span><ShieldCheck size={14}/> Dibuat di browser</span><span><BadgeCheck size={14}/> ECDSA P-256</span><span><Fingerprint size={14}/> Fingerprint SHA-256</span></div></div></div>
    <section className="panel"><div className="panel-heading"><div><h3>Buat pasangan kunci baru</h3><p>Nama dipakai untuk penamaan file kunci.</p></div><span className="soft-badge">ECDSA · P-256</span></div>
      <div className="inline-form"><label className="field-grow">Nama pemilik kunci<input value={label} onChange={e => setLabel(e.target.value)} maxLength={120} placeholder="Contoh: Johan Samosir"/></label><Button onClick={create} disabled={generating}><KeyRound size={16}/>{generating ? 'Membuat…' : 'Buat Pasangan Kunci'}</Button></div>
      <div className="form-hint"><CircleAlert size={14}/> Setelah dibuat, unduh kedua file. Simpan private key dengan aman: jika hilang, kunci itu tidak bisa dipakai lagi dan Anda perlu membuat pasangan baru.</div>
      {error && <Alert kind="error">{error}</Alert>}
    </section>
    {pair && <section className="panel result-panel"><div className="result-heading"><div className="result-icon success"><CheckCircle2/></div><div><h3>Pasangan kunci berhasil dibuat</h3><p>Unduh kedua file di bawah. Bagikan public key kepada pemeriksa; jangan pernah membagikan private key.</p></div></div>
      <div className="inline-form" style={{ marginBottom: 18 }}><Button onClick={() => { downloadJson(`${pair.base}-private-key.jwk.json`, pair.privateJwk); setSaved(v => ({ ...v, priv: true })) }}>{saved.priv ? <Check size={16}/> : <ArrowDownToLine size={16}/>} Unduh Private Key (rahasia)</Button><Button variant="secondary" onClick={() => { downloadJson(`${pair.base}-public-key.jwk.json`, pair.publicJwk); setSaved(v => ({ ...v, pub: true })) }}>{saved.pub ? <Check size={16}/> : <ArrowDownToLine size={16}/>} Unduh Public Key</Button></div>
      {!(saved.priv && saved.pub) && <Alert kind="warning">Belum diunduh: {[!saved.priv && 'private key', !saved.pub && 'public key'].filter(Boolean).join(' dan ')}.</Alert>}
      <div className="crypto-details"><div className="crypto-row"><span>FINGERPRINT PUBLIC KEY</span><code>{pair.fingerprint}</code></div><div className="crypto-row"><span>PUBLIC KEY · Q (JWK)</span><pre>{JSON.stringify({ kty: pair.publicJwk.kty, crv: pair.publicJwk.crv, x: pair.publicJwk.x, y: pair.publicJwk.y }, null, 2)}</pre></div></div>
      <div className="form-hint"><ShieldCheck size={14}/> Kunci hanya ada di memori halaman ini. Setelah halaman ditutup, yang tersisa hanya file yang sudah Anda unduh.</div>
    </section>}
  </>
}

function SigningPage() {
  const [doc, setDoc] = useState<File | null>(null)
  const [keyFile, setKeyFile] = useState<File | null>(null)
  const [privateJwk, setPrivateJwk] = useState<JsonWebKey | null>(null)
  const [keyPrint, setKeyPrint] = useState('')
  const [name, setName] = useState(() => readPref(SIGNER_NAME_KEY))
  const [email, setEmail] = useState(() => readPref(SIGNER_EMAIL_KEY))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [signed, setSigned] = useState<SignatureFile | null>(null)
  const loadKey = async (file: File | null) => {
    setKeyFile(file); setPrivateJwk(null); setKeyPrint(''); setSigned(null); setError('')
    if (!file) return
    try {
      const parsed = await readJsonFile(file)
      if (parsed.kty !== 'EC' || parsed.crv !== 'P-256' || !parsed.d) throw new Error('File harus berisi private key JWK ECDSA P-256 (file *-private-key.jwk.json).')
      setPrivateJwk(parsed); setKeyPrint(await keyFingerprint(publicPart(parsed)))
    } catch (e) { setError(errorText(e, 'Tidak dapat membaca private key.')) }
  }
  const onSign = async () => {
    setError(''); setSigned(null)
    if (!doc || !privateJwk) { setError('Pilih dokumen dan file private key terlebih dahulu.'); return }
    if (!name.trim()) { setError('Isi nama penandatangan.'); return }
    if (!isSupportedDocument(doc)) { setError('Format dokumen harus PDF, DOCX, TXT, atau gambar.'); return }
    if (doc.size > MAX_SIZE) { setError('Ukuran dokumen melebihi batas 20 MB.'); return }
    setBusy(true)
    try {
      savePref(SIGNER_NAME_KEY, name.trim()); savePref(SIGNER_EMAIL_KEY, email.trim())
      setSigned(await signDocument(doc, privateJwk, { name: name.trim(), email: email.trim() }))
    } catch (e) { setError(errorText(e, 'Penandatanganan gagal.')) } finally { setBusy(false) }
  }
  return <><PageHeading eyebrow="LANGKAH 2 · DOCUMENT SIGNING" title="Tanda Tangani Dokumen" description="Buat detached digital signature untuk proposal, laporan, atau dokumen penelitian."/>
    <div className="process-steps"><div className="step active"><span>01</span><b>Pilih dokumen</b></div><div className="step-line"/><div className={`step ${privateJwk ? 'active' : ''}`}><span>02</span><b>Muat private key</b></div><div className="step-line"/><div className={`step ${signed ? 'active' : ''}`}><span>03</span><b>Tanda tangani</b></div></div>
    <div className="two-col-layout"><div className="stack-col">
      <section className="panel"><div className="panel-heading"><div><h3>1. Dokumen</h3><p>Pilih file yang akan ditandatangani.</p></div><span className="number-icon">01</span></div><FileDrop file={doc} onChange={f => { setDoc(f); setSigned(null); setError('') }} accept=".pdf,.docx,.txt,image/*" title="Pilih dokumen untuk ditandatangani" description="PDF, DOCX, TXT, atau gambar · Maks. 20 MB"/></section>
      <section className="panel"><div className="panel-heading"><div><h3>2. Private key & identitas</h3><p>Muat private key dari langkah 1.</p></div><span className="number-icon">02</span></div>
        <FileDrop file={keyFile} onChange={loadKey} accept=".json,.jwk" title="Pilih private key JWK" description="File *-private-key.jwk.json · tidak diunggah ke mana pun" compact/>
        {keyPrint && <div className="form-hint"><Fingerprint size={14}/> Fingerprint kunci: <code className="mono">{shortHash(keyPrint)}</code></div>}
        <div className="inline-form"><label className="field-grow">Nama penandatangan<input value={name} onChange={e => setName(e.target.value)} maxLength={140} placeholder="Nama lengkap"/></label><label className="field-grow">Email (opsional)<input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={255} placeholder="nama@kampus.ac.id"/></label></div>
        <Alert kind="warning">Jangan pernah membagikan private key. Kunci hanya dipakai sementara di memori browser selama proses signing.</Alert>
      </section>
      <Button onClick={onSign} disabled={busy || !doc || !privateJwk}>{busy ? 'Memproses tanda tangan…' : <><FileSignature size={17}/> Sign Document</>}</Button>{error && <Alert kind="error">{error}</Alert>}
    </div>
    <div className="stack-col">
      <section className="panel inspector-panel"><div className="panel-heading"><div><h3>Cryptographic inspector</h3><p>Detail kriptografi tampil setelah proses signing.</p></div><Fingerprint size={19}/></div>{signed ? <Inspector signature={signed}/> : <EmptyState icon={<Fingerprint/>} title="Menunggu proses signing" body="Pilih dokumen dan muat private key untuk melihat digest serta komponen tanda tangan."/>}</section>
      {signed && <section className="panel result-panel"><div className="result-heading"><div className="result-icon success"><CheckCircle2/></div><div><h3>Dokumen berhasil ditandatangani</h3><p>Detached signature telah dibuat di browser.</p></div></div><div className="result-meta"><span>Dokumen</span><b>{signed.document.name}</b><span>Penandatangan</span><b>{signed.signer.name}</b><span>Waktu</span><b>{formatDate(signed.timestamp)}</b></div><Button onClick={() => downloadJson(`${signed.document.name}.signature.json`, signed)}><ArrowDownToLine size={17}/> Unduh Signature JSON</Button><div className="form-hint"><ShieldCheck size={14}/> Dokumen asli tidak diubah. Kirim dokumen, file signature JSON, dan public key Anda kepada pemeriksa.</div></section>}
    </div></div>
  </>
}

function FileDrop({ file, onChange, accept, title, description, compact = false }: { file: File | null; onChange: (f: File | null) => void; accept: string; title: string; description: string; compact?: boolean }) {
  const [drag, setDrag] = useState(false)
  return <label className={`file-drop ${compact ? 'compact' : ''} ${drag ? 'dragging' : ''} ${file ? 'has-file' : ''}`} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); onChange(e.dataTransfer.files[0] || null) }}><input type="file" accept={accept} onChange={e => { onChange(e.target.files?.[0] || null); e.target.value = '' }}/><div className="upload-icon">{file ? <FileCheck2/> : <Upload/>}</div><div className="file-drop-text"><b>{file ? file.name : title}</b><span>{file ? `${formatBytes(file.size)} · ${file.type || 'File'}` : description}</span></div>{file ? <button type="button" className="remove-file" aria-label="Hapus file" onClick={e => { e.preventDefault(); onChange(null) }}><X size={16}/></button> : <span className="browse-link">Browse files</span>}</label>
}
function isSupportedDocument(file: File) { const n = file.name.toLowerCase(); return n.endsWith('.pdf') || n.endsWith('.docx') || n.endsWith('.txt') || file.type.startsWith('image/') }
function formatBytes(size: number) { if (size < 1024) return `${size} B`; if (size < 1048576) return `${(size / 1024).toFixed(1)} KB`; return `${(size / 1048576).toFixed(2)} MB` }
function Inspector({ signature }: { signature: SignatureFile }) { return <div className="crypto-details"><div className="crypto-row"><span>MESSAGE DIGEST · SHA-256</span><code>{signature.document_hash}</code></div><div className="crypto-pair"><div><span>ECDSA COMPONENT · r</span><code>{signature.signature.r}</code></div><div><span>ECDSA COMPONENT · s</span><code>{signature.signature.s}</code></div></div><div className="crypto-row"><span>KEY FINGERPRINT</span><code>{signature.signer.key_fingerprint}</code></div><div className="crypto-row"><span>PUBLIC KEY · Q (JWK)</span><pre>{JSON.stringify({ kty: signature.public_key.kty, crv: signature.public_key.crv, x: signature.public_key.x, y: signature.public_key.y }, null, 2)}</pre></div></div> }

type VerifyResult = Awaited<ReturnType<typeof verifyDocument>> & { keySource: 'embedded' | 'upload' }

function VerificationPage() {
  const [doc, setDoc] = useState<File | null>(null)
  const [sigFile, setSigFile] = useState<File | null>(null)
  const [signature, setSignature] = useState<SignatureFile | null>(null)
  const [keyMode, setKeyMode] = useState<'upload' | 'embedded'>('upload')
  const [keyFile, setKeyFile] = useState<File | null>(null)
  const [uploadedKey, setUploadedKey] = useState<JsonWebKey | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<VerifyResult | null>(null)
  const onSig = async (f: File | null) => {
    setSigFile(f); setSignature(null); setResult(null); setError('')
    if (!f) return
    try { const s = await readJsonFile(f); if (s.schema !== 'researchseal.signature.v1') throw new Error('Format signature bukan ResearchSeal Signature v1.'); setSignature(s) } catch (e) { setError(errorText(e, 'File signature tidak valid.')) }
  }
  const onKey = async (f: File | null) => {
    setKeyFile(f); setUploadedKey(null); setResult(null); setError('')
    if (!f) return
    try { const j = await readJsonFile(f); if (j.d) throw new Error('File yang dipilih adalah private key. Gunakan file public key (*-public-key.jwk.json).'); if (j.kty !== 'EC' || j.crv !== 'P-256') throw new Error('Public key harus berupa JWK EC P-256.'); setUploadedKey(j) } catch (e) { setError(errorText(e, 'Public key tidak valid.')) }
  }
  const verify = async () => {
    setError(''); setResult(null)
    if (!doc || !signature) { setError('Pilih dokumen dan file signature JSON terlebih dahulu.'); return }
    if (doc.size > MAX_SIZE) { setError('Ukuran dokumen melebihi batas 20 MB.'); return }
    if (keyMode === 'upload' && !uploadedKey) { setError('Pilih file public key penandatangan, atau gunakan public key dari signature JSON.'); return }
    setBusy(true)
    try { const r = await verifyDocument(doc, signature, keyMode === 'upload' ? uploadedKey! : signature.public_key); setResult({ ...r, keySource: keyMode }) } catch (e) { setError(errorText(e, 'Verifikasi gagal diproses.')) } finally { setBusy(false) }
  }
  return <><PageHeading eyebrow="LANGKAH 3 · DOCUMENT VERIFICATION" title="Verifikasi Dokumen" description="Periksa apakah dokumen masih utuh dan benar-benar ditandatangani oleh pemilik public key."/>
    <div className="verification-callout"><div className="callout-icon"><ShieldCheck/></div><div><b>Validasi berlapis</b><p>Dokumen dinyatakan VALID hanya jika digest SHA-256 cocok, fingerprint public key sesuai, dan verifikasi ECDSA berhasil.</p></div></div>
    <div className="two-col-layout verify-layout"><div className="stack-col">
      <section className="panel"><div className="panel-heading"><div><h3>1. Dokumen yang diterima</h3><p>Pilih file dokumen yang ingin diperiksa.</p></div><span className="number-icon">01</span></div><FileDrop file={doc} onChange={f => { setDoc(f); setResult(null); setError('') }} accept=".pdf,.docx,.txt,image/*" title="Pilih dokumen untuk diverifikasi" description="PDF, DOCX, TXT, atau gambar · Maks. 20 MB"/></section>
      <section className="panel"><div className="panel-heading"><div><h3>2. Berkas tanda tangan</h3><p>File detached signature JSON dari penandatangan.</p></div><span className="number-icon">02</span></div><FileDrop file={sigFile} onChange={onSig} accept=".json" title="Pilih signature JSON" description="Contoh: Proposal.pdf.signature.json" compact/>{signature && <div className="signature-summary"><div><span>Penandatangan (diakui)</span><b>{signature.signer?.name}</b></div><div><span>Dokumen asal</span><b>{signature.document?.name}</b></div><div><span>Fingerprint</span><code>{shortHash(signature.signer?.key_fingerprint)}</code></div></div>}</section>
      <section className="panel"><div className="panel-heading"><div><h3>3. Public key penandatangan</h3><p>Pilih sumber public key.</p></div><span className="number-icon">03</span></div>
        <div className="radio-cards">
          <button type="button" className={keyMode === 'upload' ? 'selected' : ''} onClick={() => { setKeyMode('upload'); setResult(null) }}><div className="radio-dot"/><div><b>Unggah public key (disarankan)</b><span>File *-public-key.jwk.json yang Anda terima langsung dari penandatangan. Ini yang membuktikan identitas.</span></div></button>
          <button type="button" className={keyMode === 'embedded' ? 'selected' : ''} onClick={() => { setKeyMode('embedded'); setResult(null) }}><div className="radio-dot"/><div><b>Dari signature JSON</b><span>Hanya membuktikan dokumen tidak berubah. Siapa pun bisa membuat kunci atas nama orang lain.</span></div></button>
        </div>
        {keyMode === 'upload' && <FileDrop file={keyFile} onChange={onKey} accept=".json,.jwk" title="Pilih public key JWK" description="File *-public-key.jwk.json" compact/>}
      </section>
      <Button onClick={verify} disabled={busy || !doc || !signature}>{busy ? 'Memverifikasi…' : <><ShieldCheck size={17}/> Verify Document</>}</Button>{error && <Alert kind="error">{error}</Alert>}
    </div>
    <div className="stack-col">
      <section className="panel verify-result-panel"><div className="panel-heading"><div><h3>Hasil verifikasi</h3><p>Ringkasan integritas dan validitas tanda tangan.</p></div><ClipboardCheck size={19}/></div>{!result ? <EmptyState icon={<ShieldCheck/>} title="Menunggu verifikasi" body="Lengkapi dokumen, signature JSON, dan public key untuk menjalankan pemeriksaan."/> : <div className={`verification-result ${result.valid ? 'valid' : 'invalid'}`}><div className="verification-result-icon">{result.valid ? <CheckCircle2/> : <ShieldAlert/>}</div><div className="verification-result-title"><span>{result.valid ? 'DOCUMENT VERIFIED' : 'DOCUMENT NOT VALID'}</span><h2>{result.valid ? 'VALID' : 'TIDAK VALID'}</h2></div><div className="check-list"><CheckRow label="Hash SHA-256 cocok" passed={result.hashMatches}/><CheckRow label="Fingerprint public key cocok" passed={result.fingerprintMatches}/><CheckRow label="ECDSA signature valid" passed={result.validSignature}/></div>{result.valid && result.keySource === 'embedded' && <div className="alert alert-warning">Public key diambil dari file signature itu sendiri. Hasil ini membuktikan dokumen tidak berubah sejak ditandatangani, tetapi belum membuktikan bahwa penandatangannya benar <b>{signature?.signer.name}</b>. Untuk memastikan identitas, verifikasi ulang dengan public key yang Anda terima langsung dari orang tersebut.</div>}<div className="reason-box"><b>Penjelasan hasil</b>{result.reasons.map((r, i) => <p key={i}>{r}</p>)}</div></div>}</section>
      {result && <section className="panel inspector-panel"><div className="panel-heading"><div><h3>Cryptographic inspector</h3><p>Perbandingan digest dan detail tanda tangan.</p></div><Fingerprint size={19}/></div><div className="crypto-details"><div className="crypto-row"><span>HASH PADA SIGNATURE</span><code>{result.storedHash}</code></div><div className="crypto-row"><span>HASH HASIL PERHITUNGAN</span><code>{result.computedHash}</code></div><div className="crypto-row"><span>FINGERPRINT PUBLIC KEY YANG DIPAKAI</span><code>{result.fingerprint}</code></div><div className="crypto-pair"><div><span>ECDSA · r</span><code>{signature?.signature.r}</code></div><div><span>ECDSA · s</span><code>{signature?.signature.s}</code></div></div><div className="crypto-row"><span>PUBLIC KEY · Q (JWK)</span><pre>{JSON.stringify({ kty: result.publicJwk.kty, crv: result.publicJwk.crv, x: result.publicJwk.x, y: result.publicJwk.y }, null, 2)}</pre></div></div></section>}
    </div></div>
  </>
}

function CheckRow({ label, passed }: { label: string; passed: boolean }) { return <div className="check-row"><span className={passed ? 'check-pass' : 'check-fail'}>{passed ? <Check size={14}/> : <X size={14}/>}</span><span>{label}</span><b>{passed ? 'BERHASIL' : 'GAGAL'}</b></div> }

export default App
