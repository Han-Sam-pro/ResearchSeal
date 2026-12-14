# ResearchSeal — Tanda Tangan Digital Dokumen Penelitian

ResearchSeal adalah aplikasi web untuk membuat dan memverifikasi **tanda tangan digital (detached digital signature)** pada dokumen penelitian, misalnya proposal skripsi, laporan penelitian, dan dokumen pendukungnya.

ResearchSeal menggunakan **SHA-256** untuk menghasilkan message digest dokumen dan **ECDSA dengan kurva NIST P-256 (secp256r1)** untuk membuat serta memverifikasi tanda tangan. Seluruh proses berjalan **di browser** menggunakan **Web Crypto API**. Tidak ada login, akun, server backend, maupun database: dokumen dan private key tidak pernah dikirim ke mana pun.

> **Inti konsep:** SHA-256 mendeteksi perubahan byte dokumen, sedangkan ECDSA membuktikan bahwa tanda tangan cocok dengan dokumen dan public key tertentu. ECDSA bukan proses enkripsi/dekripsi.

**Demo:** <https://researchseal.vercel.app>

---

## Daftar Isi

1. [Fitur](#1-fitur)
2. [Cara Menggunakan](#2-cara-menggunakan)
3. [Arsitektur](#3-arsitektur)
4. [Konsep Kriptografi](#4-konsep-kriptografi-yang-digunakan)
5. [Format File Signature JSON](#5-format-file-signature-json)
6. [Menjalankan Secara Lokal](#6-menjalankan-secara-lokal)
7. [Deploy ke Vercel](#7-deploy-ke-vercel)
8. [Skenario Pengujian](#8-skenario-pengujian)
9. [Keamanan dan Batasan](#9-keamanan-dan-batasan)
10. [Struktur Folder](#10-struktur-folder)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Fitur

| Halaman | Fungsi |
|---|---|
| **1. Buat Kunci** (`/keys`) | Membuat pasangan kunci ECDSA P-256 dan mengunduhnya sebagai dua file JWK: `*-private-key.jwk.json` (rahasia) dan `*-public-key.jwk.json` (dibagikan). Menampilkan fingerprint SHA-256 public key. |
| **2. Tanda Tangani** (`/sign`) | Memilih dokumen (PDF, DOCX, TXT, gambar; maks. 20 MB), memuat private key, mengisi nama penandatangan, lalu menghasilkan file `nama-dokumen.signature.json`. Menampilkan digest SHA-256 serta komponen `r` dan `s`. |
| **3. Verifikasi** (`/verify`) | Memeriksa dokumen terhadap file signature dan public key penandatangan. Hasilnya **VALID** hanya jika hash cocok, fingerprint cocok, dan verifikasi ECDSA berhasil. |

Nama dan email penandatangan disimpan di `localStorage` browser hanya agar tidak perlu diketik ulang.

## 2. Cara Menggunakan

**Penandatangan (mis. mahasiswa)**

1. Buka **Buat Kunci**, isi nama, klik **Buat & Unduh Kunci**. Simpan file private key di tempat aman.
2. Buka **Tanda Tangani**, pilih dokumen, muat file private key, isi nama, klik **Sign Document**, lalu **Unduh Signature JSON**.
3. Kirim tiga file kepada pemeriksa: **dokumen asli**, **file `.signature.json`**, dan **file public key**.

**Pemeriksa (mis. dosen)**

1. Buka **Verifikasi**.
2. Pilih dokumen, file `.signature.json`, dan file public key yang diterima langsung dari penandatangan.
3. Klik **Verify Document**.

> Opsi **"Dari signature JSON"** memakai public key yang tertanam di file signature. Opsi ini membuktikan dokumen tidak berubah, tetapi **tidak** membuktikan identitas, karena siapa pun bisa membuat kunci baru dan menulis nama orang lain. Identitas terbukti hanya jika public key diperoleh langsung dari penandatangan melalui jalur yang dipercaya.

## 3. Arsitektur

| Lapisan | Teknologi |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, lucide-react |
| Kriptografi | Web Crypto API (`crypto.subtle`): `generateKey`, `digest`, `sign`, `verify` |
| Hosting | Vercel (situs statis) |

```text
Browser pengguna
 ├─ Buat Kunci   → crypto.subtle.generateKey (ECDSA P-256) → unduh JWK
 ├─ Tanda Tangani→ crypto.subtle.digest + crypto.subtle.sign  → unduh .signature.json
 └─ Verifikasi   → crypto.subtle.digest + crypto.subtle.verify → VALID / TIDAK VALID
(tidak ada request ke server selain memuat halaman dan font)
```

Semua logika kriptografi ada di `client/src/lib/crypto.ts`:

| Fungsi | Peran |
|---|---|
| `generateKeyPair()` | Membuat pasangan kunci dan fingerprint |
| `signDocument()` | Menghitung SHA-256 dan membuat tanda tangan ECDSA `(r, s)` |
| `verifyDocument()` | Membandingkan hash, fingerprint, dan menjalankan verifikasi ECDSA |

---

## 4. Konsep Kriptografi yang Digunakan

### 4.1 SHA-256

SHA-256 adalah fungsi hash yang menerima data dengan panjang bervariasi dan menghasilkan digest sepanjang 256 bit (32 byte), yang biasanya ditampilkan sebagai 64 karakter hexadecimal.

Contoh tampilan digest:

```text
SHA-256: 9f86d081884c7d659a2feaa0c55ad015...
```

Nilai di atas hanya ilustrasi. Perubahan pada byte dokumen akan menghasilkan digest yang berbeda dengan probabilitas yang sangat tinggi. Inilah yang digunakan ResearchSeal untuk mendeteksi perubahan file.

### 4.2 ECDSA P-256

ECDSA adalah algoritma tanda tangan digital berbasis kriptografi kurva eliptik. Pada ResearchSeal, pasangan kunci menggunakan kurva NIST P-256 (`secp256r1`).

- **Private key (`d`):** rahasia yang digunakan untuk membuat tanda tangan.
- **Public key (`Q`):** pasangan private key yang digunakan penerima untuk memverifikasi tanda tangan.
- **Signature (`r`, `s`):** dua komponen numerik yang dihasilkan dalam proses signing.
- **Nonce (`k`):** nilai sementara per proses signing yang harus dihasilkan secara aman oleh implementasi kriptografi.

ResearchSeal menyerahkan pembuatan nonce dan operasi kurva eliptik kepada implementasi Web Crypto API pada browser. Aplikasi tidak membuat nonce sendiri menggunakan `Math.random()` atau generator acak biasa.

### 4.3 Signing Bukan Enkripsi

Tanda tangan digital bukan proses mengenkripsi hash dengan private key untuk kemudian mendekripsinya menggunakan public key. Pada ECDSA, penandatangan menghasilkan pasangan nilai `(r, s)`, sedangkan penerima menjalankan algoritma verification menggunakan pesan, signature, dan public key. Hasilnya berupa status valid atau tidak valid.

### 4.4 Catatan Penting Implementasi SHA-256 dan Web Crypto API

Pada source code `client/src/lib/crypto.ts`, ResearchSeal melakukan dua hal pada byte dokumen yang sama:

1. Memanggil `crypto.subtle.digest('SHA-256', bytes)` untuk menghasilkan dan menampilkan nilai `document_hash`.
2. Memanggil `crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes)` untuk membuat tanda tangan.

Operasi `sign()` Web Crypto API menerima **byte dokumen asli** dan menjalankan hashing SHA-256 sebagai bagian dari operasi ECDSA-SHA256. Digest yang dihitung pada langkah pertama disimpan untuk inspeksi dan perbandingan, bukan dimasukkan kembali sebagai input `sign()`.

> Jangan melakukan `sign()` terhadap digest SHA-256 yang sudah dihitung dengan konfigurasi `hash: 'SHA-256'`, karena itu akan membuat proses hashing dilakukan lagi terhadap digest tersebut (double hashing).

---

## 5. Format File Signature JSON

ResearchSeal menggunakan schema `researchseal.signature.v1`. Contoh ringkas:

```json
{
  "schema": "researchseal.signature.v1",
  "document": {
    "name": "Proposal_Penelitian.pdf",
    "size": 245760,
    "media_type": "application/pdf"
  },
  "algorithm": "ECDSA",
  "curve": "P-256",
  "hash_algorithm": "SHA-256",
  "document_hash": "64-karakter-hexadecimal-sha256",
  "signature": {
    "encoding": "IEEE-P1363",
    "value_base64": "base64-dari-64-byte-signature",
    "r": "64-karakter-hexadecimal-komponen-r",
    "s": "64-karakter-hexadecimal-komponen-s"
  },
  "signer": {
    "name": "Alice",
    "email": "alice@example.com",
    "public_key_id": null,
    "key_fingerprint": "64-karakter-hexadecimal-fingerprint"
  },
  "public_key": {
    "kty": "EC",
    "crv": "P-256",
    "x": "koordinat-x-base64url",
    "y": "koordinat-y-base64url"
  },
  "timestamp": "2026-12-11T06:00:00.000Z"
}
```

Nilai di atas merupakan contoh ilustratif, bukan signature yang dihasilkan dari dokumen nyata.

Keterangan penting:

- `document_hash` merupakan SHA-256 file yang dihitung terpisah dan digunakan untuk perbandingan integritas.
- `value_base64` berisi 64 byte signature ECDSA P-256 dengan encoding IEEE-P1363: 32 byte `r` diikuti 32 byte `s`.
- `public_key` hanya memuat bagian public JWK (`kty`, `crv`, `x`, dan `y`), tidak boleh memuat komponen private `d`.
- `timestamp` adalah waktu dari browser saat signature dibuat. Ini bukan trusted timestamp independen.
- File signature tidak menggantikan dokumen asli. Penerima membutuhkan keduanya.

---

## 6. Menjalankan Secara Lokal

Prasyarat: Node.js 20 atau lebih baru.

```powershell
cd ResearchSeal
npm install
npm run dev
```

Buka <http://localhost:5173>. Tidak perlu file `.env`, database, atau Docker.

Build produksi:

```powershell
npm run build      # hasil di client/dist
npm run preview    # mencoba hasil build secara lokal
```

## 7. Deploy ke Vercel

Konfigurasi ada di `vercel.json`: install dependency, `npm run build`, output `client/dist`, dan semua rute diarahkan ke `index.html` (SPA). Tidak ada Environment Variables yang wajib diisi. Setiap `git push` ke branch `main` men-deploy ulang secara otomatis.

## 8. Skenario Pengujian

| Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|
| **Normal** | Verifikasi dokumen asli + signature + public key penandatangan | ✅ VALID, semua pemeriksaan berhasil |
| **Dokumen diubah** | Ubah satu karakter dokumen, simpan, verifikasi dengan signature yang sama | ❌ TIDAK VALID: hash berbeda, ECDSA gagal |
| **Kunci salah** | Buat pasangan kunci lain, verifikasi dokumen memakai public key yang salah | ❌ TIDAK VALID: fingerprint berbeda, ECDSA gagal |
| **Signature dimodifikasi** | Ubah satu karakter `value_base64` pada file signature | ❌ TIDAK VALID: ECDSA gagal |

## 9. Keamanan dan Batasan

- Private key dibuat dan dipakai hanya di memori browser; aplikasi tidak pernah mengirimnya ke jaringan.
- File private key disimpan **tanpa enkripsi**. Siapa pun yang memegang file itu bisa menandatangani atas nama Anda.
- Tanpa direktori kunci, **identitas penandatangan bergantung pada cara public key dibagikan**. Nama di file signature hanyalah klaim.
- Tidak ada pencabutan (revocation) kunci. Jika private key bocor, beri tahu pemeriksa dan buat pasangan kunci baru.
- `timestamp` berasal dari jam perangkat penandatangan, bukan trusted timestamp.
- Verifikasi bersifat byte-level: PDF/DOCX yang dibuka lalu disimpan ulang bisa menjadi TIDAK VALID walaupun tampilannya sama.
- Aplikasi ini untuk pembelajaran dan demonstrasi akademik, bukan pengganti tanda tangan elektronik tersertifikasi (PSrE).

## 10. Struktur Folder

```text
ResearchSeal/
├── client/
│   ├── src/
│   │   ├── lib/crypto.ts   # SHA-256, ECDSA P-256, format signature
│   │   ├── App.tsx         # Halaman Buat Kunci, Tanda Tangani, Verifikasi
│   │   ├── main.tsx
│   │   └── styles.css
│   ├── index.html
│   └── package.json
├── docs/                   # SRS dan dokumen proyek
├── package.json            # npm workspace
├── vercel.json             # Konfigurasi deploy Vercel
└── README.md
```

## 11. Troubleshooting

**Web Crypto API tidak tersedia.** `crypto.subtle` hanya tersedia di konteks aman: `https://` atau `http://localhost`. Membuka lewat alamat IP LAN (`http://192.168.x.x:5173`) tidak akan berfungsi.

**"File harus berisi private key JWK".** Pastikan yang dimuat di halaman Tanda Tangani adalah file `*-private-key.jwk.json`, bukan public key.

**"File yang dipilih adalah private key".** Di halaman Verifikasi, gunakan file `*-public-key.jwk.json`. Jangan pernah mengirim private key kepada pemeriksa.

**Hasil TIDAK VALID padahal file terlihat sama.** Kemungkinan file disimpan ulang oleh aplikasi lain sehingga byte-nya berubah. Gunakan file asli yang ditandatangani.

**Signature JSON tidak dikenali.** File harus memiliki `"schema": "researchseal.signature.v1"`.

---

## Catatan Perubahan

**v2.0.0**: Fitur login, akun, peran, direktori kunci, riwayat, dan panel admin dihapus. Backend Express dan database PostgreSQL/Neon tidak lagi digunakan; aplikasi kini sepenuhnya berjalan di browser dan di-host sebagai situs statis.

**v1.0.1**: Perbaikan `export default` pada `App.tsx`, ketahanan koneksi database, dan dukungan Neon.

## Lisensi dan Catatan Penggunaan

ResearchSeal merupakan MVP untuk kebutuhan pembelajaran dan demonstrasi akademik implementasi SHA-256 serta ECDSA P-256. Lakukan peninjauan keamanan sebelum digunakan untuk dokumen atau proses institusi yang bersifat resmi.
