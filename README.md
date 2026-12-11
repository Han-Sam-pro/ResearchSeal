# ResearchSeal — Sistem Autentikasi Dokumen Penelitian

ResearchSeal adalah MVP aplikasi web untuk membuat dan memverifikasi detached digital signature pada dokumen penelitian. Implementasi mengikuti SRS ResearchSeal v1.0 dan ketentuan tugas SHA-256 + ECDSA.

## Fitur yang tersedia

- Registrasi dan login berbasis JWT; akun baru otomatis menjadi `researcher`.
- Manajemen pasangan kunci ECDSA P-256 melalui Web Crypto API.
- Ekspor private key dan public key ke file JWK. Private key tidak dikirim ke server.
- Publikasi, pencarian, dan pencabutan public key pada direktori.
- Penandatanganan file PDF, DOCX, TXT, dan gambar (maksimum 20 MB) di browser.
- Detached signature JSON berisi SHA-256 digest, signature P1363 (`r || s`), metadata penandatangan, timestamp aplikasi, fingerprint, dan public JWK.
- Verifikasi digest + fingerprint + ECDSA. Hasil `VALID` hanya jika ketiganya lolos.
- Cryptographic inspector untuk digest, `r`, `s`, dan public JWK.
- Riwayat metadata signing/verification.
- Administrasi pengguna untuk mengubah peran dan status akun.

## Arsitektur

- **Frontend:** React + TypeScript + Vite
- **Kriptografi sisi klien:** Web Crypto API (SHA-256, ECDSA P-256)
- **Backend:** Node.js + Express
- **Database:** PostgreSQL

Dokumen asli tidak diunggah ke backend. Backend menyimpan data akun, public key, signature JSON/metadata signing, hasil verifikasi, dan audit log. Private key tidak pernah dikirim ke backend.

## Prasyarat

- Node.js 20 atau lebih baru
- npm 10 atau lebih baru
- Docker Desktop (untuk menjalankan PostgreSQL) atau server PostgreSQL 13+
- Browser modern yang mendukung Web Crypto API (Chrome, Edge, Firefox, Safari)

> Web Crypto API memerlukan secure context. `localhost` diperbolehkan untuk pengembangan. Deployment harus menggunakan HTTPS.

## Menjalankan aplikasi di Windows

### 1. Ekstrak project dan buka terminal

Masuk ke folder `researchseal`.

### 2. Buat file environment backend

Salin `server/.env.example` menjadi `server/.env`, kemudian ubah setidaknya `JWT_SECRET` dan `ADMIN_PASSWORD`.

Contoh PowerShell:

```powershell
Copy-Item server/.env.example server/.env
```

Contoh nilai rahasia untuk pengembangan (buat nilai unik sendiri):

```env
JWT_SECRET=isi-dengan-random-secret-minimal-32-karakter
ADMIN_PASSWORD=GantiDenganPasswordAdminYangPanjang123!
```

Jangan menggunakan contoh rahasia di atas untuk deployment.

### 3. Jalankan PostgreSQL

```powershell
docker compose up -d postgres
```

Tunggu sampai container sehat. Pengaturan database lokal default:

- Database: `researchseal`
- User: `researchseal`
- Password: `researchseal_dev`
- Port: `5432`

Ubah `DATABASE_URL` pada `server/.env` apabila menggunakan konfigurasi berbeda.

### 4. Install dependency

Dari folder root project:

```powershell
npm install
```

### 5. Jalankan frontend dan backend

```powershell
npm run dev
```

Buka frontend: <http://localhost:5173>

API backend: <http://localhost:4000/api/health>

Tabel database dibuat otomatis ketika backend pertama kali dijalankan.

### 6. Login administrator

Akun admin awal dibuat otomatis dari `ADMIN_NAME`, `ADMIN_EMAIL`, dan `ADMIN_PASSWORD` pada `server/.env`. Nilai default contoh:

- Email: `admin@researchseal.local`
- Password: sesuai nilai `ADMIN_PASSWORD` yang Anda atur

Gunakan akun admin untuk mengubah peran akun lain menjadi `reviewer` apabila identitasnya sudah dikonfirmasi.

## Alur demo yang disarankan

1. Daftarkan akun Alice dan Bob (atau buat dua akun browser/session berbeda).
2. Login sebagai Alice, buka **Manajemen Kunci**, buat pasangan kunci, unduh private JWK, dan publikasikan public key.
3. Buka **Tanda Tangani**, pilih dokumen PDF/TXT, muat private key Alice, lalu unduh file signature JSON.
4. Buka **Verifikasi Dokumen**, pilih dokumen asli dan signature JSON, gunakan public key Alice dari direktori. Hasil harus `VALID`.
5. Ubah satu karakter pada salinan dokumen dan verifikasi ulang. Hasil harus `TIDAK VALID` karena digest berubah.
6. Pilih public key Bob untuk signature Alice. Hasil harus `TIDAK VALID`.
7. Buka **Cryptographic Inspector** pada hasil signing/verification untuk menunjukkan digest, `r`, `s`, dan public key.

## Format signature JSON

File signature menggunakan schema `researchseal.signature.v1`. Signature ECDSA P-256 dari Web Crypto API disimpan sebagai IEEE-P1363 fixed-width 64 byte (`r || s`) dalam Base64 dan juga ditampilkan sebagai komponen hexadecimal `r` dan `s`.

Web Crypto `sign()` / `verify()` menerima byte dokumen asli dengan parameter `{ name: "ECDSA", hash: "SHA-256" }`. Digest SHA-256 dihitung terpisah untuk inspeksi dan perbandingan. Jangan memasukkan digest tersebut kembali ke operasi ECDSA-SHA256 karena akan membuat proses hashing ganda.

## Keamanan dan batasan MVP

- Private key hanya diekspor ke perangkat pengguna dan dimuat sementara ke memori browser pada saat signing. Aplikasi tidak menyimpannya di localStorage atau backend.
- Public key yang disertakan di signature JSON belum membuktikan identitas penandatangan. Untuk memercayai identitas, cocokkan fingerprint melalui direktori tepercaya atau kanal akademik yang telah diverifikasi. Kunci yang telah dicabut pada direktori membuat hasil akhir ditandai `TIDAK VALID` sesuai kebijakan MVP; kunci yang belum terdaftar diberi peringatan identitas belum terkonfirmasi.
- Timestamp adalah waktu yang dicatat browser/aplikasi, bukan trusted timestamp independen.
- Signature JSON adalah detached signature; aplikasi tidak menempelkan tanda tangan visual ke PDF. Tanda tangan kriptografis mengikat byte dokumen ke public key. Timestamp, nama tampilan, dan email pada metadata bukan trusted timestamp atau bukti identitas yang berdiri sendiri.
- MVP mencatat metadata dan signature JSON di database. Dokumen asli tetap lokal.
- Token login disimpan pada `sessionStorage` untuk sesi browser. Untuk produksi, lakukan security review menyeluruh, pertimbangkan cookie HttpOnly/SameSite, CSP, rate limiting terukur, backup database, kebijakan retensi, dan HTTPS.
- Proyek ini membuktikan integritas dan validitas tanda tangan terhadap sebuah public key; tidak membuktikan kebenaran ilmiah, bebas plagiarisme, atau identitas hukum penandatangan secara otomatis.

## Struktur folder

```text
researchseal/
├─ client/                 # React + TypeScript + Vite
│  └─ src/
│     ├─ lib/crypto.ts      # Web Crypto signing / verification
│     ├─ lib/api.ts         # REST API client
│     ├─ auth.tsx           # Authentication context
│     ├─ App.tsx            # Pages and app shell
│     └─ styles.css
├─ server/                 # Express REST API
│  └─ src/
│     ├─ db.js             # PostgreSQL schema initialization
│     └─ index.js          # Auth, keys, history, admin endpoints
├─ docker-compose.yml
└─ README.md
```

## API utama

| Method | Endpoint | Fungsi |
|---|---|---|
| POST | `/api/auth/register` | Registrasi researcher |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Profil sesi |
| GET | `/api/keys` | Direktori public key aktif |
| GET | `/api/keys/mine` | Public key milik pengguna |
| POST | `/api/keys` | Publikasi public key |
| PATCH | `/api/keys/:id/revoke` | Mencabut public key milik sendiri/admin |
| POST | `/api/history/sign` | Mencatat metadata signing |
| POST | `/api/history/verify` | Mencatat hasil verifikasi |
| GET | `/api/history` | Riwayat akun |
| GET | `/api/admin/users` | Daftar pengguna (admin) |
| PATCH | `/api/admin/users/:id` | Ubah role/status (admin) |

## Catatan pengembangan

Ini adalah MVP siap dijalankan lokal untuk demonstrasi akademik. Sebelum deployment publik, konfigurasi rahasia, HTTPS, CORS, kebijakan admin, backup/retensi data, dan pemeriksaan keamanan perlu disesuaikan dengan lingkungan target.
