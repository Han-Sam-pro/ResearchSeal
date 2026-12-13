import app, { ensureReady } from './app.js'

// Menjalankan API secara lokal (npm run dev / npm start).
// Di Vercel, file ini tidak dipakai: api/index.js mengimpor app.js langsung.
const PORT = Number(process.env.PORT || 4000)
try {
  await ensureReady()
} catch (err) {
  console.error('Gagal menyiapkan database. Periksa DATABASE_URL di server/.env (untuk Neon gunakan sslmode=verify-full).')
  console.error(err.message)
  process.exit(1)
}
app.listen(PORT, () => console.log(`ResearchSeal API berjalan di http://localhost:${PORT}`))
