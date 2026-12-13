# ResearchSeal — Sistem Autentikasi Dokumen Penelitian

ResearchSeal adalah aplikasi web untuk membuat dan memverifikasi **tanda tangan digital (detached digital signature)** pada dokumen penelitian. Aplikasi ini ditujukan untuk konteks akademik, misalnya penandatanganan proposal skripsi, laporan penelitian, dan dokumen pendukung penelitian.

ResearchSeal menggunakan **SHA-256** untuk menghasilkan message digest dokumen dan **ECDSA dengan kurva NIST P-256 (secp256r1)** untuk membuat serta memverifikasi tanda tangan digital. Implementasi kriptografi dijalankan di browser menggunakan **Web Crypto API**. Backend tidak menerima file dokumen asli maupun private key.

> **Inti konsep:** SHA-256 membantu mendeteksi perubahan byte dokumen, sedangkan ECDSA membuktikan bahwa tanda tangan cocok dengan dokumen dan public key tertentu. ECDSA bukan proses enkripsi/dekripsi dan tidak digunakan untuk mengembalikan hash dari tanda tangan.

---

## Daftar Isi

1. [Overview Project](#1-overview-project)
2. [Aktor dan Hak Akses](#2-aktor-dan-hak-akses)
3. [Fitur Utama](#3-fitur-utama)
4. [Arsitektur Aplikasi](#4-arsitektur-aplikasi)
5. [Konsep Kriptografi yang Digunakan](#5-konsep-kriptografi-yang-digunakan)
6. [Cara Kerja Manajemen Kunci](#6-cara-kerja-manajemen-kunci)
7. [Cara Kerja Penandatanganan Dokumen](#7-cara-kerja-penandatanganan-dokumen)
8. [Cara Kerja Verifikasi Dokumen](#8-cara-kerja-verifikasi-dokumen)
9. [Format File Signature JSON](#9-format-file-signature-json)
10. [Penyimpanan Data](#10-penyimpanan-data)
11. [Persyaratan dan Cara Menjalankan](#11-persyaratan-dan-cara-menjalankan)
12. [Skenario Pengujian](#12-skenario-pengujian)
13. [Keamanan dan Batasan MVP](#13-keamanan-dan-batasan-mvp)
14. [Struktur Folder](#14-struktur-folder)
15. [API Utama](#15-api-utama)
16. [Troubleshooting](#16-troubleshooting)

---

## 1. Overview Project

### 1.1 Latar Belakang

Dokumen penelitian sering dibagikan melalui email, aplikasi pesan, atau penyimpanan cloud. Setelah file dikirim, penerima dapat mengalami kesulitan memastikan apakah file yang diterima masih sama dengan file yang sebelumnya disetujui atau ditandatangani. Nama file dan tampilan dokumen saja tidak cukup untuk membuktikan bahwa isinya tidak berubah.

ResearchSeal menyediakan mekanisme pemeriksaan kriptografis. Penandatangan membuat tanda tangan digital menggunakan private key miliknya. Penerima kemudian menggunakan dokumen, file signature, dan public key penandatangan untuk memeriksa integritas dokumen dan validitas tanda tangan.

### 1.2 Tujuan

- Mengetahui apakah dokumen yang diterima masih identik secara byte dengan dokumen yang ditandatangani.
- Memeriksa apakah tanda tangan digital cocok dengan dokumen dan public key yang digunakan.
- Memisahkan private key dari server agar private key tetap berada dalam kendali pemiliknya.
- Menampilkan informasi kriptografi, seperti SHA-256 digest, fingerprint, komponen tanda tangan `r` dan `s`, serta public key.
- Menyediakan direktori public key dan riwayat aktivitas untuk mendukung proses pemeriksaan.

### 1.3 Ruang Lingkup MVP

| Area | Cakupan implementasi |
|---|---|
| Format dokumen | PDF, DOCX, TXT, dan gambar |
| Batas ukuran file | Maksimal 20 MB per dokumen |
| Hash | SHA-256 |
| Tanda tangan digital | ECDSA P-256 / secp256r1 |
| Format kunci | JSON Web Key (JWK) |
| Format signature | Detached signature dalam file JSON |
| Proses kriptografi | Dilakukan di browser menggunakan Web Crypto API |
| Backend | Autentikasi, direktori public key, metadata signature, hasil verifikasi, dan audit log |

ResearchSeal berfokus pada autentikasi dan integritas file. Aplikasi tidak menilai kebenaran ilmiah isi penelitian, tidak memeriksa plagiarisme, dan tidak otomatis mengesahkan bahwa isi dokumen telah disetujui secara akademik.

---

## 2. Aktor dan Hak Akses

Aplikasi memiliki tiga peran pengguna:

| Aktor | Tanggung jawab dan hak akses |
|---|---|
| **Mahasiswa / Peneliti (`researcher`)** | Mendaftar dan login, membuat pasangan kunci, mengunduh private/public JWK, menerbitkan public key, menandatangani dokumen, memverifikasi dokumen, dan melihat riwayat aktivitas akun sendiri. |
| **Dosen / Reviewer (`reviewer`)** | Login, melihat direktori public key, memverifikasi dokumen, dan melihat riwayat aktivitas akun sendiri. Peran reviewer diberikan oleh administrator. |
| **Administrator (`admin`)** | Mengelola akun dan peran pengguna, mengaktifkan/menonaktifkan akun, melihat direktori kunci untuk keperluan administrasi, serta mencabut public key. |

Akun baru yang melakukan registrasi otomatis memperoleh peran `researcher`. Administrator dapat mengubah peran pengguna menjadi `reviewer` atau `admin` melalui halaman Administrasi Pengguna.

---

## 3. Fitur Utama

### 3.1 Manajemen Kunci (Key Management)

- Membuat pasangan kunci ECDSA P-256 menggunakan Web Crypto API.
- Mengunduh private key dan public key dalam format JWK.
- Menghitung SHA-256 fingerprint dari representasi public key.
- Menerbitkan public key ke direktori ResearchSeal.
- Melihat dan mencabut public key yang dimiliki pengguna.

### 3.2 Penandatanganan Dokumen (Document Signing)

- Memilih dokumen PDF, DOCX, TXT, atau gambar dengan ukuran maksimal 20 MB.
- Memuat private key JWK dari perangkat pengguna.
- Menghitung SHA-256 digest dokumen.
- Membuat tanda tangan ECDSA P-256 atas byte dokumen.
- Menghasilkan file signature JSON terpisah dari dokumen asli.
- Menampilkan digest, fingerprint, komponen `r` dan `s`, serta public key pada Cryptographic Inspector.

### 3.3 Verifikasi Dokumen (Document Verification)

- Memilih dokumen yang diterima dan detached signature JSON.
- Memilih public key dari salah satu sumber: signature JSON, direktori ResearchSeal, atau file public JWK.
- Menghitung kembali SHA-256 digest dokumen.
- Memeriksa fingerprint public key dan menjalankan ECDSA verification.
- Memeriksa status public key pada direktori jika fingerprint ditemukan.
- Menampilkan hasil `VALID` atau `TIDAK VALID` beserta alasan pemeriksaan.

### 3.4 Modul Pendukung

- **Dashboard:** ringkasan aktivitas signing, verifikasi, dan public key.
- **Direktori Kunci Publik:** pencarian public key aktif berdasarkan nama, email, atau label.
- **Riwayat Aktivitas:** daftar metadata aktivitas signing dan verification milik pengguna yang login.
- **Cryptographic Inspector:** tampilan nilai hash, fingerprint, `r`, `s`, dan public JWK.
- **Administrasi Pengguna:** pengelolaan status akun dan peran pengguna serta moderasi pencabutan public key.

---

## 4. Arsitektur Aplikasi

### 4.1 Teknologi

| Lapisan | Teknologi | Tanggung jawab |
|---|---|---|
| Frontend | React, TypeScript, Vite | Antarmuka, pemilihan file, alur pengguna, dan tampilan hasil |
| Kriptografi sisi klien | Web Crypto API | Generate key pair, SHA-256, ECDSA signing, dan ECDSA verification |
| Backend | Node.js, Express | REST API, autentikasi, validasi input, dan pengelolaan metadata |
| Database | PostgreSQL (Neon serverless atau lokal) | Menyimpan akun, public key, signature record, verification record, dan audit log |
| Container database | Docker Compose | Menjalankan PostgreSQL untuk pengembangan lokal |

### 4.2 Diagram Arsitektur

```mermaid
flowchart TB
    U[Pengguna: Peneliti / Reviewer / Admin]
    subgraph Browser[Frontend React + TypeScript]
        UI[Antarmuka ResearchSeal]
        WC[Web Crypto API]
        FILE[File dokumen dan private key lokal]
        UI <--> WC
        FILE --> WC
    end
    subgraph Backend[Backend Node.js + Express]
        API[REST API dan JWT Authentication]
        SERVICES[Manajemen akun, public key, metadata, dan riwayat]
        API --> SERVICES
    end
    DB[(PostgreSQL)]
    U <--> UI
    UI <-->|HTTPS / REST API| API
    SERVICES <--> DB
    WC -.->|Digest, signature JSON, public key, metadata| API
```

### 4.3 Pemisahan Tanggung Jawab

**Browser / frontend** menangani file dokumen asli, pemuatan private key, pembuatan pasangan kunci, perhitungan digest, signing, dan verification. Dengan demikian, isi file asli dan private key tidak perlu dikirim ke backend.

**Backend** menangani registrasi dan login, direktori public key, status pencabutan kunci, penyimpanan metadata signature, penyimpanan hasil verifikasi, serta audit log. Backend tidak melakukan proses signing atas nama pengguna.

---

## 5. Konsep Kriptografi yang Digunakan

### 5.1 SHA-256

SHA-256 adalah fungsi hash yang menerima data dengan panjang bervariasi dan menghasilkan digest sepanjang 256 bit (32 byte), yang biasanya ditampilkan sebagai 64 karakter hexadecimal.

Contoh tampilan digest:

```text
SHA-256: 9f86d081884c7d659a2feaa0c55ad015...
```

Nilai di atas hanya ilustrasi. Perubahan pada byte dokumen akan menghasilkan digest yang berbeda dengan probabilitas yang sangat tinggi. Inilah yang digunakan ResearchSeal untuk mendeteksi perubahan file.

### 5.2 ECDSA P-256

ECDSA adalah algoritma tanda tangan digital berbasis kriptografi kurva eliptik. Pada ResearchSeal, pasangan kunci menggunakan kurva NIST P-256 (`secp256r1`).

- **Private key (`d`):** rahasia yang digunakan untuk membuat tanda tangan.
- **Public key (`Q`):** pasangan private key yang digunakan penerima untuk memverifikasi tanda tangan.
- **Signature (`r`, `s`):** dua komponen numerik yang dihasilkan dalam proses signing.
- **Nonce (`k`):** nilai sementara per proses signing yang harus dihasilkan secara aman oleh implementasi kriptografi.

ResearchSeal menyerahkan pembuatan nonce dan operasi kurva eliptik kepada implementasi Web Crypto API pada browser. Aplikasi tidak membuat nonce sendiri menggunakan `Math.random()` atau generator acak biasa.

### 5.3 Signing Bukan Enkripsi

Tanda tangan digital bukan proses mengenkripsi hash dengan private key untuk kemudian mendekripsinya menggunakan public key. Pada ECDSA, penandatangan menghasilkan pasangan nilai `(r, s)`, sedangkan penerima menjalankan algoritma verification menggunakan pesan, signature, dan public key. Hasilnya berupa status valid atau tidak valid.

### 5.4 Catatan Penting Implementasi SHA-256 dan Web Crypto API

Pada source code `client/src/lib/crypto.ts`, ResearchSeal melakukan dua hal pada byte dokumen yang sama:

1. Memanggil `crypto.subtle.digest('SHA-256', bytes)` untuk menghasilkan dan menampilkan nilai `document_hash`.
2. Memanggil `crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes)` untuk membuat tanda tangan.

Operasi `sign()` Web Crypto API menerima **byte dokumen asli** dan menjalankan hashing SHA-256 sebagai bagian dari operasi ECDSA-SHA256. Digest yang dihitung pada langkah pertama disimpan untuk inspeksi dan perbandingan, bukan dimasukkan kembali sebagai input `sign()`.

> Jangan melakukan `sign()` terhadap digest SHA-256 yang sudah dihitung dengan konfigurasi `hash: 'SHA-256'`, karena itu akan membuat proses hashing dilakukan lagi terhadap digest tersebut (double hashing).

---

## 6. Cara Kerja Manajemen Kunci

1. Pengguna login dan membuka halaman **Manajemen Kunci**.
2. Browser menjalankan `crypto.subtle.generateKey()` dengan algoritma ECDSA dan kurva P-256.
3. Browser mengekspor private key serta public key ke format JWK.
4. Private JWK diunduh ke perangkat pengguna sebagai file lokal. Pengguna harus menyimpannya secara aman.
5. Public JWK dapat dikirim ke backend untuk didaftarkan pada direktori ResearchSeal.
6. Aplikasi membuat fingerprint dari data public key yang dinormalisasi, yaitu `crv`, `kty`, `x`, dan `y`, lalu menghitung SHA-256 atas representasi tersebut.

Contoh bagian public JWK:

```json
{
  "kty": "EC",
  "crv": "P-256",
  "x": "nilai-koordinat-x-base64url",
  "y": "nilai-koordinat-y-base64url",
  "ext": true,
  "key_ops": ["verify"]
}
```

Private JWK juga memiliki komponen rahasia `d`. Komponen `d` tidak boleh berada pada public JWK dan tidak boleh dipublikasikan.

**Fingerprint public key berbeda dari hash dokumen.** Fingerprint mengidentifikasi materi public key, sedangkan `document_hash` mengidentifikasi isi file yang ditandatangani.

---

## 7. Cara Kerja Penandatanganan Dokumen

Penandatanganan dilakukan oleh peneliti di browser. Contoh: seorang peneliti bernama Alice ingin menandatangani `Proposal_Penelitian.pdf`.

### 7.1 Alur pada Antarmuka

1. Alice membuka menu **Tanda Tangani Dokumen**.
2. Alice memilih file PDF, DOCX, TXT, atau gambar (maksimal 20 MB).
3. Alice memuat file private key JWK dari perangkatnya.
4. Jika diinginkan, Alice memilih public key terdaftar untuk memastikan private key yang dimuat cocok dengan fingerprint public key tersebut.
5. Alice menekan tombol untuk menandatangani dokumen.
6. Browser menghasilkan signature JSON dan menampilkannya pada Cryptographic Inspector.
7. Alice mengunduh file signature JSON.
8. Alice mengirimkan **dokumen asli dan file signature JSON secara terpisah** kepada penerima.

### 7.2 Proses Kriptografi di Dalam Source Code

Implementasi utama berada di `client/src/lib/crypto.ts`, pada fungsi `signDocument()`.

| Langkah | Proses teknis | Tujuan |
|---|---|---|
| 1 | Membaca private JWK dan memeriksa `kty`, `crv`, serta komponen `d`. | Memastikan private key merupakan ECDSA P-256. |
| 2 | Mengambil bagian public dari private JWK dan menghitung fingerprint. | Mengidentifikasi pasangan public key. |
| 3 | Jika public key terdaftar dipilih, fingerprint dibandingkan dengan public key tersebut. | Mencegah penggunaan private key yang tidak berpasangan dengan kunci terpilih. |
| 4 | Mengimpor private JWK melalui `crypto.subtle.importKey()`. | Menyiapkan `CryptoKey` untuk operasi signing. |
| 5 | Membaca file sebagai `ArrayBuffer`. | Mendapatkan byte asli dokumen. |
| 6 | Menghitung digest menggunakan `crypto.subtle.digest('SHA-256', bytes)`. | Menyimpan hash untuk inspeksi dan verifikasi integritas. |
| 7 | Memanggil `crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes)`. | Menghasilkan tanda tangan ECDSA atas dokumen. |
| 8 | Memecah hasil 64 byte menjadi `r` (32 byte) dan `s` (32 byte). | Menampilkan komponen tanda tangan dan menyimpan format IEEE-P1363. |
| 9 | Menyusun metadata dan public JWK ke signature JSON. | Menghasilkan bukti tanda tangan terpisah dari file asli. |

Secara konseptual, ECDSA menggunakan private key dan nilai sementara yang aman untuk menghasilkan pasangan `(r, s)`. Nilai sementara dibuat oleh implementasi kriptografi browser, bukan oleh kode aplikasi sendiri.

### 7.3 Apa yang Dihasilkan?

Penandatanganan menghasilkan dua file:

```text
Proposal_Penelitian.pdf
Proposal_Penelitian.pdf.signature.json
```

File PDF tidak diubah dan tidak ditempeli gambar tanda tangan. File `.signature.json` adalah **detached signature**, yaitu berkas terpisah yang harus dipasangkan dengan dokumen asli saat verifikasi.

Private key hanya digunakan sementara di memori browser. Setelah proses signing selesai, state private key dan file key pada komponen signing dibersihkan dari state aplikasi. Pengguna tetap bertanggung jawab menjaga file private JWK yang telah diunduh.

---

## 8. Cara Kerja Verifikasi Dokumen

Penerima, misalnya dosen pembimbing Bob, menerima `Proposal_Penelitian.pdf` dan `Proposal_Penelitian.pdf.signature.json` dari Alice.

### 8.1 Alur pada Antarmuka

1. Bob membuka menu **Verifikasi Dokumen**.
2. Bob memilih dokumen yang diterima.
3. Bob mengunggah file signature JSON.
4. Bob memilih sumber public key:
   - **Dari signature JSON:** memakai public JWK yang disertakan dalam signature. Ini memverifikasi hubungan matematis signature-key, tetapi identitas pemilik kunci belum dikonfirmasi secara independen.
   - **Direktori ResearchSeal:** memilih public key yang sudah dipublikasikan pengguna.
   - **Unggah public key JWK:** memilih file public key dari perangkat.
5. Bob menjalankan verifikasi.
6. Browser menghitung ulang hash dokumen dan memeriksa signature.
7. Aplikasi menampilkan `VALID` atau `TIDAK VALID`, rincian pemeriksaan, dan informasi Cryptographic Inspector.

### 8.2 Pemeriksaan yang Dilakukan

Fungsi utama verifikasi berada di `client/src/lib/crypto.ts`, yaitu `verifyDocument()`.

| Pemeriksaan | Cara kerja | Kondisi lolos |
|---|---|---|
| Hash dokumen | Menghitung SHA-256 dari byte dokumen yang diterima. | Hasilnya sama dengan `document_hash` dalam signature JSON. |
| Fingerprint public key | Menghitung fingerprint public key yang dipilih. | Sama dengan fingerprint penandatangan di signature JSON. |
| Konsistensi `r` dan `s` | Mengurai signature Base64 menjadi dua bagian 32 byte dan membandingkannya dengan nilai hexadecimal `r` dan `s`. | Nilai komponen konsisten. Jika tidak, proses dihentikan dengan pesan kesalahan. |
| Verifikasi ECDSA | Memanggil `crypto.subtle.verify()` menggunakan public key, signature, dan byte dokumen asli. | Browser mengembalikan `true`. |
| Status direktori | Memeriksa apakah fingerprint terdaftar dan apakah public key berstatus dicabut. | Kunci yang diketahui berstatus `active` tidak dicabut. |

### 8.3 Aturan Status Hasil

Secara kriptografis, hasil dinyatakan valid apabila ketiga syarat ini terpenuhi:

```text
hashMatches       = true
fingerprintMatches = true
validSignature     = true
```

ResearchSeal kemudian memeriksa status public key pada direktori:

- Jika fingerprint ditemukan dan statusnya `revoked`, hasil akhir ditandai `TIDAK VALID`.
- Jika fingerprint ditemukan dan statusnya `active`, hasil dapat tetap `VALID` apabila seluruh pemeriksaan kriptografi lolos.
- Jika fingerprint tidak ditemukan, aplikasi dapat menampilkan bahwa identitas pemilik kunci belum terkonfirmasi oleh direktori. Verifikasi matematis masih dapat berhasil jika kunci yang dipilih cocok.

Dengan demikian, **`VALID` berarti file cocok dengan tanda tangan dan public key yang diperiksa**, bukan bukti otomatis bahwa nama atau identitas hukum penandatangan telah diverifikasi.

---

## 9. Format File Signature JSON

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
    "public_key_id": "id-kunci-atau-null",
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

## 10. Penyimpanan Data

Data yang dikelola backend disimpan pada PostgreSQL.

| Tabel | Isi utama |
|---|---|
| `users` | Identitas akun, password hash, role, status akun, dan waktu pembuatan. |
| `public_keys` | Pemilik, label, public JWK, fingerprint, kurva, status aktif/dicabut, dan waktu pencabutan. |
| `signature_records` | Pemilik signing, nama/ukuran dokumen, digest, fingerprint, signature JSON, dan waktu pencatatan. |
| `verification_records` | Verifier, nama dokumen, hash hasil perhitungan, fingerprint, hasil, alasan, dan waktu verifikasi. |
| `audit_logs` | Catatan peristiwa akun, perubahan public key, dan aktivitas terkait. |

File dokumen asli tidak disimpan di backend. Ketika signing berhasil, aplikasi mengirim metadata dan signature JSON ke endpoint riwayat. Ketika verification berhasil diproses, aplikasi mengirim metadata hasil verifikasi. Jika API riwayat gagal, hasil signing atau verification lokal tetap dapat ditampilkan pada browser, tetapi riwayatnya mungkin tidak tercatat di database.

---

## 11. Persyaratan dan Cara Menjalankan

### 11.1 Prasyarat

- Node.js 20 atau lebih baru.
- npm 10 atau lebih baru.
- Database PostgreSQL 13+: **Neon** (cloud, tanpa Docker) atau Docker Desktop untuk PostgreSQL lokal.
- Browser modern yang mendukung Web Crypto API (misalnya Chrome, Edge, Firefox, atau Safari versi modern).
- Web Crypto API memerlukan secure context. `localhost` diperbolehkan untuk pengembangan; deployment harus menggunakan HTTPS.

### 11.2 Ekstrak Project

Ekstrak ZIP, kemudian buka terminal pada folder root `researchseal` (folder yang berisi `package.json` dan `docker-compose.yml`).

### 11.3 Buat File Environment

> Jika `server/.env` sudah ada (misalnya sudah berisi koneksi Neon), **jangan** salin ulang dari `.env.example` karena akan menimpanya. Cukup periksa nilainya.

Salin file contoh environment backend:

```powershell
Copy-Item server/.env.example server/.env
```

Buka `server/.env`, lalu ubah minimal `JWT_SECRET` dan `ADMIN_PASSWORD`.

Contoh:

```env
JWT_SECRET=ganti-dengan-secret-acak-minimal-32-karakter
ADMIN_NAME=ResearchSeal Admin
ADMIN_EMAIL=admin@researchseal.local
ADMIN_PASSWORD=GunakanPasswordAdminYangPanjang123!
```

Ketentuan:

- `JWT_SECRET` harus memiliki minimal 32 karakter.
- `ADMIN_PASSWORD` harus memiliki minimal 12 karakter.
- Jangan menggunakan contoh password untuk deployment.
- Jangan commit file `.env` ke repository publik.

File `client/.env.example` berisi alamat API frontend default:

```env
VITE_API_URL=http://localhost:4000/api
```

Jika dibutuhkan, salin menjadi `client/.env` dan sesuaikan alamat API.

### 11.4 Siapkan Database

#### Pilihan A — Neon (direkomendasikan, tanpa Docker)

1. Buka <https://console.neon.tech>, pilih project **researchseal**, lalu klik **Connect**.
2. Pilih database `researchseal`, aktifkan *Connection pooling*, salin connection string.
3. Tempel ke `server/.env` sebagai `DATABASE_URL` dan ganti akhiran `sslmode=require&channel_binding=require` menjadi `sslmode=verify-full`:

```env
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/researchseal?sslmode=verify-full
```

`verify-full` memastikan sertifikat TLS Neon diverifikasi dan menghindari peringatan keamanan driver `pg`. Tabel dibuat otomatis saat backend pertama kali berjalan (`CREATE TABLE IF NOT EXISTS`). Lewati langkah Docker di bawah jika memakai Neon.

> Compute Neon dapat *suspend* saat idle. Permintaan pertama setelah idle bisa butuh beberapa detik; backend sudah diatur dengan timeout koneksi 15 detik dan tidak akan crash ketika Neon memutus koneksi idle.

#### Pilihan B — PostgreSQL lokal via Docker

Pastikan Docker Desktop berjalan, lalu jalankan dari folder root project:

```powershell
docker compose up -d postgres
```

Konfigurasi database lokal bawaan:

| Konfigurasi | Nilai default |
|---|---|
| Database | `researchseal` |
| User | `researchseal` |
| Password | `researchseal_dev` |
| Port | `5432` |

Sesuaikan `DATABASE_URL` pada `server/.env` apabila memakai server PostgreSQL lain.

### 11.5 Install Dependencies

Jalankan dari folder root project:

```powershell
npm install
```

### 11.6 Jalankan Frontend dan Backend

```powershell
npm run dev
```

Alamat default:

- Frontend: <http://localhost:5173>
- Backend health check: <http://localhost:4000/api/health>

Tabel database dibuat otomatis saat backend pertama kali dijalankan.

### 11.7 Login Administrator

Akun administrator awal dibuat otomatis dari `ADMIN_NAME`, `ADMIN_EMAIL`, dan `ADMIN_PASSWORD` dalam `server/.env` ketika backend pertama kali terhubung ke database. Gunakan email dan password yang telah dikonfigurasi.

Pengguna biasa dapat mendaftar melalui halaman registrasi. Akun baru memperoleh role `researcher`. Administrator dapat mengubah role akun melalui menu Administrasi Pengguna.

---

### 11.8 Deploy ke Vercel

Project ini siap di-deploy ke Vercel sebagai satu project: frontend (Vite) disajikan sebagai file statis dan backend Express berjalan sebagai Vercel Function di `api/index.js`. Frontend dan API berada di domain yang sama, jadi tidak perlu mengatur `VITE_API_URL`.

| File | Fungsi |
|---|---|
| `vercel.json` | Build command, output `client/dist`, rewrite `/api/*` ke function, dan fallback SPA ke `index.html` |
| `api/index.js` | Entry point function yang mengimpor `server/src/app.js` |
| `server/src/app.js` | Aplikasi Express (dipakai lokal maupun di Vercel) |
| `server/src/index.js` | Runner lokal (`npm run dev`) |

Environment Variables yang wajib diisi di Vercel (Project → Settings → Environment Variables):

| Key | Isi |
|---|---|
| `DATABASE_URL` | Connection string Neon (pooled) dengan `sslmode=verify-full` |
| `JWT_SECRET` | String acak minimal 32 karakter |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Akun admin awal (password minimal 12 karakter) |
| `CLIENT_ORIGIN` | URL production, mis. `https://researchseal.vercel.app` |
| `NODE_ENV` | `production` |

Tabel database dan akun admin dibuat otomatis saat request API pertama. Setiap `git push` ke branch `main` akan memicu deploy ulang secara otomatis.

## 12. Skenario Pengujian

Tiga skenario berikut merupakan pengujian utama untuk mendemonstrasikan fungsi SHA-256 dan ECDSA.

### 12.1 Skenario Normal (Valid Signature)

1. Login sebagai Alice.
2. Generate pasangan kunci ECDSA P-256.
3. Simpan private JWK Alice dan publikasikan public JWK Alice.
4. Tanda tangani sebuah dokumen, misalnya `Proposal_Penelitian.pdf`.
5. Unduh signature JSON.
6. Login sebagai Bob atau gunakan sesi verifier.
7. Pilih dokumen asli, signature JSON, dan public key Alice.
8. Jalankan verification.

**Hasil yang diharapkan:** digest cocok, fingerprint cocok, ECDSA verification berhasil, dan status akhir `VALID` selama public key tidak dicabut.

### 12.2 Skenario Manipulasi Dokumen (Tampered Document)

1. Gunakan dokumen dan signature JSON dari skenario normal.
2. Buat salinan dokumen.
3. Ubah minimal satu karakter atau satu spasi pada salinan dokumen, lalu simpan.
4. Verifikasi salinan yang telah diubah menggunakan signature JSON dan public key Alice.

**Hasil yang diharapkan:** SHA-256 dokumen berubah, `hashMatches` bernilai `false`, verifikasi ECDSA gagal, dan status akhir `TIDAK VALID`.

> Untuk PDF atau DOCX, menyimpan ulang file dapat mengubah struktur atau metadata internal walaupun perubahan visual tidak terlihat. Itu tetap dapat menyebabkan hash berbeda karena yang diperiksa adalah byte file.

### 12.3 Skenario Pemalsuan Identitas / Wrong Public Key

1. Buat pasangan kunci berbeda untuk Bob.
2. Ambil dokumen dan signature JSON yang ditandatangani Alice.
3. Jalankan verifikasi menggunakan public key Bob.

**Hasil yang diharapkan:** fingerprint public key tidak cocok dan ECDSA verification gagal. Status akhir `TIDAK VALID`.

---

## 13. Keamanan dan Batasan MVP

### 13.1 Praktik Keamanan yang Diterapkan

- Private key tidak dikirim ke backend dan tidak disimpan di database.
- Private JWK diimpor untuk signing sebagai `CryptoKey` yang tidak dapat diekspor kembali melalui objek `CryptoKey` tersebut (`extractable: false`).
- Proses kriptografi berlangsung di browser menggunakan Web Crypto API.
- Backend hanya menerima public JWK, metadata, signature JSON, dan hasil verifikasi.
- Backend menyimpan password dalam bentuk hash menggunakan bcrypt.
- Endpoint API yang membutuhkan login menggunakan token JWT.
- Public key dapat dicabut; status pencabutan diperiksa ketika verifikasi dilakukan dan fingerprint ditemukan di direktori.

### 13.2 Batasan dan Catatan

1. **Identitas penandatangan:** Public key yang disertakan pada signature JSON tidak otomatis membuktikan identitas orang yang namanya tercantum. Cocokkan fingerprint melalui direktori yang dikelola tepercaya atau kanal akademik yang sudah diverifikasi.
2. **Timestamp:** Timestamp berasal dari waktu browser/aplikasi dan bukan trusted timestamp dari otoritas independen.
3. **Integritas file:** Perubahan satu byte saja, termasuk metadata PDF/DOCX, dapat membuat hash berbeda. Tandatangani versi final setelah dokumen selesai diedit.
4. **Detached signature:** Tanda tangan tidak ditempelkan secara visual pada PDF. Dokumen asli dan file JSON harus dikirim bersama.
5. **Kebenaran isi:** Signature tidak membuktikan bahwa isi penelitian benar, bebas plagiarisme, atau telah disetujui oleh institusi.
6. **Penyimpanan private key:** Pengguna bertanggung jawab menjaga file private JWK. Siapa pun yang memperoleh private key berpotensi membuat tanda tangan yang valid untuk pasangan kunci tersebut.
7. **Riwayat:** Backend menyimpan metadata dan signature JSON, bukan file dokumen asli. Riwayat membutuhkan koneksi backend dan database.
8. **Kesiapan produksi:** Sebelum deployment publik, lakukan security review, gunakan HTTPS, ganti seluruh secret, atur CORS sesuai domain, siapkan backup dan kebijakan retensi, serta tinjau kebijakan penyimpanan token. Pada MVP, token login disimpan di `sessionStorage`.

---

## 14. Struktur Folder

```text
researchseal/
├── api/index.js               # Entry point Vercel Function (backend)
├── vercel.json                # Konfigurasi deploy Vercel
├── client/                    # Frontend React + TypeScript + Vite
│   ├── src/
│   │   ├── lib/
│   │   │   ├── crypto.ts      # Generate key, SHA-256, signing, verification
│   │   │   └── api.ts         # HTTP client ke backend API
│   │   ├── auth.tsx           # Authentication context
│   │   ├── App.tsx            # Halaman dan alur aplikasi
│   │   ├── styles.css         # Styling aplikasi
│   │   └── main.tsx           # Entry point frontend
│   ├── .env.example
│   └── package.json
├── server/                    # Backend Node.js + Express
│   ├── src/
│   │   ├── db.js              # Koneksi dan inisialisasi schema PostgreSQL
│   │   ├── app.js             # Auth, public key, history, dan admin API (Express)
│   │   └── index.js           # Runner lokal (app.listen)
│   ├── .env.example
│   └── package.json
├── docs/                      # Dokumen tugas dan SRS
├── docker-compose.yml         # PostgreSQL untuk development lokal
├── package.json               # Root workspace dan scripts
├── .gitignore
└── README.md
```

---

## 15. API Utama

Semua endpoint selain health check dan registrasi/login memerlukan header autentikasi:

```http
Authorization: Bearer <JWT_TOKEN>
```

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/health` | Memeriksa status backend dan koneksi database (`503` jika database tidak terjangkau) |
| POST | `/api/auth/register` | Registrasi akun researcher |
| POST | `/api/auth/login` | Login dan memperoleh JWT |
| GET | `/api/auth/me` | Mendapatkan profil sesi aktif |
| GET | `/api/keys` | Mencari direktori public key aktif |
| GET | `/api/keys/mine` | Melihat public key milik pengguna |
| GET | `/api/keys/status/:fingerprint` | Memeriksa status public key berdasarkan fingerprint |
| POST | `/api/keys` | Menerbitkan public key (researcher) |
| PATCH | `/api/keys/:id/revoke` | Mencabut public key milik sendiri atau oleh admin |
| POST | `/api/history/sign` | Mencatat metadata signing dan signature JSON |
| POST | `/api/history/verify` | Mencatat hasil verifikasi |
| GET | `/api/history` | Mendapatkan riwayat aktivitas akun |
| GET | `/api/admin/users` | Melihat daftar pengguna (admin) |
| GET | `/api/admin/keys` | Melihat daftar public key untuk administrasi (admin) |
| PATCH | `/api/admin/users/:id` | Mengubah role/status akun (admin) |

---

## 16. Troubleshooting

### Backend berhenti dengan pesan `JWT_SECRET wajib diisi`

Pastikan `server/.env` sudah dibuat dan `JWT_SECRET` memiliki minimal 32 karakter. Jalankan ulang `npm run dev` dari root project.

### Gagal terhubung ke PostgreSQL

- Pastikan Docker Desktop aktif.
- Jalankan `docker compose up -d postgres`.
- Periksa port `5432` tidak sedang digunakan aplikasi PostgreSQL lain.
- Pastikan `DATABASE_URL` pada `server/.env` sesuai dengan user, password, host, port, dan nama database.

### Gagal terhubung ke Neon

- Pastikan `DATABASE_URL` memakai host dengan akhiran `-pooler` dan diakhiri `sslmode=verify-full`.
- Buka <http://localhost:4000/api/health>; nilai `"database":"error"` berarti koneksi ke Neon gagal.
- Jika password role pernah di-reset di Neon Console, salin ulang connection string.
- Jaringan kampus/kantor yang memblokir port 5432 akan menggagalkan koneksi; coba jaringan lain.

### Web Crypto API tidak tersedia

Buka aplikasi melalui browser modern pada `http://localhost:5173` atau domain HTTPS. Web Crypto API memerlukan secure context.

### Private key tidak cocok dengan public key terpilih

Pastikan private JWK yang dimuat merupakan pasangan dari public key yang dipilih. Jika tidak yakin, buat pasangan kunci baru, unduh private JWK, lalu publikasikan public JWK yang berasal dari pasangan yang sama.

### Hasil verifikasi `TIDAK VALID` padahal file terlihat sama

Verifikasi memeriksa byte file, bukan hanya tampilan visual. Pastikan dokumen yang dipilih adalah file asli yang ditandatangani dan tidak pernah dibuka lalu disimpan ulang oleh editor PDF/DOCX.

### Signature JSON tidak dikenali

Gunakan file `.signature.json` yang dihasilkan ResearchSeal dan pastikan properti `schema` bernilai `researchseal.signature.v1`. Jangan mengubah nilai hash, signature, fingerprint, atau public key di dalam file.

---

## Catatan Perubahan v1.0.1

- **Perbaikan kritis:** `client/src/App.tsx` tidak memiliki `export default`, sehingga `npm run build` gagal dan halaman kosong di mode dev.
- **Backend tidak lagi crash** ketika database memutus koneksi idle (penting untuk Neon); ditambahkan handler `pool.on('error')`, timeout koneksi, dan pesan error yang jelas saat startup.
- **SSL database aman:** sertifikat server diverifikasi (sebelumnya `rejectUnauthorized: false`).
- **Dukungan Neon** di `server/.env.example` dan README.
- ID tidak valid pada `PATCH /api/keys/:id/revoke` dan `PATCH /api/admin/users/:id` kini menghasilkan `400`, bukan `500`.
- Rate limit hanya untuk login/registrasi; `GET /api/auth/me` tidak lagi ikut terbatasi saat halaman sering dimuat ulang.
- `/api/health` ikut memeriksa koneksi database.
- Kegagalan menyimpan riwayat signing/verifikasi kini ditampilkan sebagai peringatan (sebelumnya diam-diam diabaikan).
- Link internal Dashboard memakai React Router (tanpa reload penuh halaman).
- File `.env.example` di root dihapus karena Vite membaca `client/.env`, bukan root.

## Lisensi dan Catatan Penggunaan

ResearchSeal merupakan MVP untuk kebutuhan pembelajaran dan demonstrasi akademik implementasi SHA-256 serta ECDSA P-256. Lakukan peninjauan keamanan dan penyesuaian konfigurasi sebelum digunakan untuk dokumen atau proses institusi yang bersifat resmi.
