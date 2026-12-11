export type PublicJwk = JsonWebKey & { kty: 'EC'; crv: 'P-256'; x: string; y: string }
export type SignatureFile = {
  schema: 'researchseal.signature.v1'
  document: { name: string; size: number; media_type: string }
  algorithm: 'ECDSA'
  curve: 'P-256'
  hash_algorithm: 'SHA-256'
  document_hash: string
  signature: { encoding: 'IEEE-P1363'; value_base64: string; r: string; s: string }
  signer: { name: string; email: string; public_key_id: string | null; key_fingerprint: string }
  public_key: PublicJwk
  timestamp: string
}

const encoder = new TextEncoder()
const toHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  bytes.forEach(b => { binary += String.fromCharCode(b) })
  return btoa(binary)
}
export const fromBase64 = (value: string) => {
  const binary = atob(value)
  return Uint8Array.from(binary, c => c.charCodeAt(0))
}
export const hex = toHex

export async function sha256(data: BufferSource): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
}

export function publicPart(jwk: JsonWebKey): PublicJwk {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) throw new Error('Kunci harus menggunakan ECDSA P-256 yang valid.')
  const { d: _d, key_ops: _ops, alg: _alg, use: _use, ...rest } = jwk
  return { ...rest, kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true, key_ops: ['verify'] } as PublicJwk
}

export async function keyFingerprint(jwk: JsonWebKey): Promise<string> {
  const p = publicPart(jwk)
  const canonical = JSON.stringify({ crv: p.crv, kty: p.kty, x: p.x, y: p.y })
  return sha256(encoder.encode(canonical))
}

export async function generateKeyPair() {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto API tidak tersedia. Gunakan browser modern melalui HTTPS atau localhost.');
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const publicJwk = publicPart(await crypto.subtle.exportKey('jwk', pair.publicKey))
  const fingerprint = await keyFingerprint(publicJwk)
  return { privateJwk, publicJwk, fingerprint }
}

export function downloadJson(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function signDocument(file: File, privateJwk: JsonWebKey, user: { name: string; email: string }, publishedKey?: { id: string; fingerprint: string; public_jwk: PublicJwk }) {
  if (privateJwk.kty !== 'EC' || privateJwk.crv !== 'P-256' || !privateJwk.d) throw new Error('File kunci privat tidak valid atau bukan ECDSA P-256.')
  const publicJwk = publicPart(privateJwk)
  const fingerprint = await keyFingerprint(publicJwk)
  if (publishedKey && publishedKey.fingerprint !== fingerprint) throw new Error('Kunci privat tidak cocok dengan kunci publik yang dipilih.')
  const privateKey = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const bytes = await file.arrayBuffer()
  const digest = await sha256(bytes)
  // Web Crypto ECDSA-SHA256 hashes the original message bytes internally.
  // The standalone digest above is for inspection and comparison only.
  const signatureBytes = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes))
  if (signatureBytes.length !== 64) throw new Error('Format tanda tangan browser tidak sesuai IEEE-P1363 untuk P-256.')
  const signature: SignatureFile = {
    schema: 'researchseal.signature.v1',
    document: { name: file.name, size: file.size, media_type: file.type || 'application/octet-stream' },
    algorithm: 'ECDSA', curve: 'P-256', hash_algorithm: 'SHA-256', document_hash: digest,
    signature: { encoding: 'IEEE-P1363', value_base64: toBase64(signatureBytes), r: toHex(signatureBytes.slice(0, 32)), s: toHex(signatureBytes.slice(32)) },
    signer: { name: user.name, email: user.email, public_key_id: publishedKey?.id ?? null, key_fingerprint: fingerprint },
    public_key: publicJwk,
    timestamp: new Date().toISOString()
  }
  return signature
}

export async function verifyDocument(file: File, signature: SignatureFile, selectedPublicJwk?: JsonWebKey) {
  if (signature?.schema !== 'researchseal.signature.v1' || signature.algorithm !== 'ECDSA' || signature.curve !== 'P-256' || signature.hash_algorithm !== 'SHA-256') {
    throw new Error('Format signature tidak didukung atau metadata wajib tidak lengkap.')
  }
  if (!signature.signature?.value_base64 || !signature.document_hash || !signature.signer?.key_fingerprint) throw new Error('Berkas signature tidak memiliki data wajib.')
  const candidateKey = selectedPublicJwk || signature.public_key
  if ('d' in candidateKey) throw new Error('Public key tidak boleh memuat komponen private key.');
  const publicJwk = publicPart(candidateKey)
  const fingerprint = await keyFingerprint(publicJwk)
  const bytes = await file.arrayBuffer()
  const computedHash = await sha256(bytes)
  const hashMatches = computedHash.toLowerCase() === signature.document_hash.toLowerCase()
  const fingerprintMatches = fingerprint === signature.signer.key_fingerprint
  const publicKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const signatureBytes = fromBase64(signature.signature.value_base64)
  if (signatureBytes.length !== 64) throw new Error('Panjang ECDSA signature P-256 tidak valid.')
  const actualR = toHex(signatureBytes.slice(0, 32))
  const actualS = toHex(signatureBytes.slice(32))
  if (actualR !== signature.signature.r?.toLowerCase() || actualS !== signature.signature.s?.toLowerCase()) throw new Error('Komponen r/s tidak konsisten dengan nilai signature.')
  const validSignature = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signatureBytes, bytes)
  const valid = hashMatches && fingerprintMatches && validSignature
  const reasons: string[] = []
  if (!hashMatches) reasons.push('Hash SHA-256 dokumen berbeda dari hash pada signature.')
  if (!fingerprintMatches) reasons.push('Fingerprint kunci publik tidak cocok dengan identitas kunci pada signature.')
  if (!validSignature) reasons.push('Verifikasi ECDSA gagal; tanda tangan tidak cocok dengan kunci publik.')
  if (valid) reasons.push('Digest cocok, fingerprint kunci sesuai, dan verifikasi ECDSA berhasil.')
  return { valid, computedHash, storedHash: signature.document_hash, hashMatches, fingerprint, fingerprintMatches, validSignature, publicJwk, reasons }
}

export function readJsonFile(file: File): Promise<any> {
  return file.text().then(text => JSON.parse(text))
}
