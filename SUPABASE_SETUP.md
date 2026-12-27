# Setup Supabase + Login Google untuk Tradskuy

Login Google memakai **Supabase Auth** sebagai OAuth broker. Google Cloud hanya menyimpan OAuth Client ID/Secret; akun, sesi, profil, dan seluruh data trading tersimpan di Supabase.

> Catatan status (27 Desember 2026): seluruh migration database sudah diterapkan ke proyek Supabase live lewat Supabase MCP, dan tes RLS pgTAP (20 assertion) lulus. Konfigurasi provider Google, URL redirect, env Vercel, dan penonaktifan signup publik masih perlu diselesaikan manual di dashboard masing-masing.

## 1. Buat proyek Supabase

1. Buka <https://supabase.com/dashboard> lalu pilih **New project**.
2. Isi nama proyek (misalnya `tradskuy`), database password yang kuat, dan region terdekat dengan Vercel Functions.
3. Tunggu provisioning selesai.
4. Catat dari **Project Settings → API** (atau tombol **Connect**):
   - **Project URL**: `https://<project-ref>.supabase.co`
   - **Publishable key**: `sb_publishable_...` (aman untuk browser)
   - **Secret key**: `sb_secret_...` (**hanya untuk server**, jangan pernah diberi prefix `VITE_`)

## 2. Jalankan migration database (berurutan)

Proyek yang terhubung lewat Supabase MCP sudah dimigrasikan; untuk proyek baru, jalankan ketiga file berikut berurutan:

1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql): tabel, RLS/policy awal, trigger `handle_new_user` (profil + 8 tag default dari login Google/email), dan proteksi kolom sensitif.
2. [`supabase/migrations/0002_harden_browser_grants.sql`](supabase/migrations/0002_harden_browser_grants.sql): mencabut grant default Supabase yang terlalu luas dan memberi grant minimal ke role `authenticated`; mengunci fungsi internal `rls_auto_enable` dari RPC.
3. [`supabase/migrations/0003_optimize_rls_and_fk_indexes.sql`](supabase/migrations/0003_optimize_rls_and_fk_indexes.sql): membungkus `auth.uid()` dengan initplan `(select ...)` di semua policy dan menambah index foreign key.

Cara termudah: buka **SQL Editor → New query**, salin tempel isi tiap file sesuai urutan, lalu **Run**.

Alternatif lewat CLI `psql` (koneksi session pooler dari menu **Connect** Supabase):

```bash
psql "<connection-string-supabase>" \
  -f supabase/migrations/0001_initial_schema.sql \
  -f supabase/migrations/0002_harden_browser_grants.sql \
  -f supabase/migrations/0003_optimize_rls_and_fk_indexes.sql
```

Verifikasi: jalankan [`supabase/tests/rls_test.sql`](supabase/tests/rls_test.sql) di SQL Editor atau dengan `psql`. Tes pgTAP ini (20 assertion) memakai user sementara dalam transaksi lalu rollback, tidak mengisi data trade palsu. Suite ini sudah lulus terhadap proyek Supabase live; ulangi setelah mengubah schema atau policy.

## 3. Buat OAuth Client di Google Cloud

1. Buka <https://console.cloud.google.com/> lalu buat/pilih project.
2. Buka **Google Auth Platform → Branding / OAuth consent screen** (atau **APIs & Services → OAuth consent screen**):
   - User type: **External**.
   - App name: `Tradskuy`; isi support email dan developer email.
   - Scopes: `openid`, `email`, `profile` (scope dasar Google Sign-In).
   - Selama status masih **Testing**, tambahkan email Google pemilik sebagai test user.
3. Buka **Google Auth Platform → Clients / Credentials → Create Credentials → OAuth client ID**.
   - Application type: **Web application**.
   - Name: `Tradskuy Web`.
   - **Authorized JavaScript origins**:
     - `http://localhost:5173` dan `http://127.0.0.1:5173` (untuk local; sesuaikan origin yang benar-benar dibuka)
     - `https://<domain-production-anda>` (tanpa slash di akhir)
   - **Authorized redirect URIs** (wajib persis):
     - `https://<project-ref>.supabase.co/auth/v1/callback`
     - Nilai `<project-ref>` diambil dari Project URL Supabase. Ini callback Supabase, **bukan** URL aplikasi Vercel.
4. Simpan **Client ID** dan **Client Secret**.

## 4. Aktifkan provider Google di Supabase

1. Supabase Dashboard → **Authentication → Sign In / Providers → Google**.
2. Aktifkan provider Google.
3. Tempel **Client ID** dan **Client Secret** dari Google Cloud, lalu **Save**.
4. Pastikan callback URL yang ditampilkan Supabase sama dengan Authorized redirect URI di Google Cloud:
   `https://<project-ref>.supabase.co/auth/v1/callback`.

### Atur URL redirect aplikasi

1. Supabase Dashboard → **Authentication → URL Configuration**.
2. **Site URL**: isi domain production, misalnya `https://<domain-production-anda>`.
3. **Redirect URLs**: tambahkan
   - `http://localhost:5173/**` dan `http://127.0.0.1:5173/**` untuk local (pakai origin yang sama dengan yang dibuka di browser);
   - `https://<domain-production-anda>/**` untuk production;
   - tambahkan juga URL preview Vercel jika preview ingin dipakai login (misalnya `https://<preview-domain>/**`).
4. Aplikasi mengirim `redirectTo = <origin-aplikasi>/` saat tombol **Continue with Google** ditekan. Origin yang belum terdaftar di Redirect URLs akan ditolak Supabase.

### Batasi hanya untuk pemilik (sesuai requirement private MVP)

Google OAuth secara default bisa membuat akun baru. Untuk menjaga aplikasi tetap private:

1. Biarkan signup menyala, login sekali dengan akun Google pemilik, dan pastikan masuk Dashboard.
2. Logout.
3. Di Supabase Dashboard → **Authentication → User Signups** (atau pengaturan **Allow new users to sign up**), matikan pendaftaran user baru.
4. Uji login Google lagi dengan akun pemilik yang sudah ada. Jika konfigurasi dashboard berbeda versi, gunakan **Authentication Hooks** (`before user created`) untuk mengizinkan hanya email pemilik. Jangan andalkan pembatasan di frontend saja; RLS tetap menjadi batas keamanan data.

## 5. Isi environment variables

### Frontend lokal (`.env.local`)

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
# Kosongkan jika frontend dan API satu origin (Vercel production / vercel dev).
# Untuk Vite dev lokal yang API-nya di origin lain, isi URL API yang sama-origin atau gunakan `vercel dev`.
VITE_API_BASE_URL=
```

### Server/Vercel (server-only, tanpa prefix `VITE_`)

```dotenv
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
# Opsional jika masih memakai key legacy:
# SUPABASE_SERVICE_ROLE_KEY=...
CONNECTOR_TOKEN_PEPPER=<string-acak-panjang>
# Opsional; hanya dibutuhkan untuk AI Insights:
OPENROUTER_API_KEY=
OPENROUTER_DEFAULT_MODEL=
OPENROUTER_ALLOWED_MODELS=
```

Jangan pernah menaruh secret key, connector pepper, atau OpenRouter key di variabel `VITE_*`.

## 6. Jalankan dan uji login Google

Local frontend:

```bash
bun install --frozen-lockfile
bun run dev
```

Untuk memakai Supabase + API asli secara lokal, jalankan frontend dan API pada origin yang sama (misalnya lewat `bunx vercel dev`), atau uji pada deployment preview/production Vercel. Vite dev di port `5173` hanya melayani frontend; tanpa API same-origin, Dashboard tidak bisa mengambil data.

Deploy Vercel:

1. Commit repo beserta `bun.lock`, import ke Vercel.
2. Set environment variables server dan `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` di Vercel (Production, Preview, Development sesuai kebutuhan).
3. Deploy, lalu buka URL deployment.
4. Tambahkan domain tersebut ke Supabase Redirect URLs dan Google Authorized JavaScript origins bila belum.
5. Klik **Continue with Google** → pilih akun Google → kembali ke `/` → Dashboard tampil.
6. Cek user dan profil di Supabase SQL Editor:

```sql
select id, email, raw_app_meta_data->>'provider' as provider, created_at
from auth.users
order by created_at desc
limit 5;

select id, display_name, created_at
from public.profiles
order by created_at desc
limit 5;
```

Jika login Supabase berhasil tetapi Dashboard error, periksa `VITE_API_BASE_URL`, environment server Vercel, dan log function `/api/dashboard/summary`.

### Troubleshooting singkat

| Gejala                                   | Penyebab umum                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `redirect_uri_mismatch` dari Google      | Authorized redirect URI bukan `https://<project-ref>.supabase.co/auth/v1/callback` atau ada typo/slash |
| `Unsupported provider`                   | Provider Google belum di-enable atau Client ID/Secret salah                                            |
| Kembali ke halaman login tanpa sesi      | Origin belum ada di Supabase Redirect URLs / Site URL salah                                            |
| Login sukses tapi Dashboard gagal memuat | API belum deploy, env server belum diisi, atau `VITE_API_BASE_URL` salah                               |
| `Database error saving new user`         | Skema SQL belum diimport atau trigger `handle_new_user` gagal                                          |

## 7. Import / export dan backup

- **Export data aplikasi**: Settings → Export menghasilkan JSON berisi akun, posisi, execution, journal, sync runs, dan AI reports milik user.
- **Import skema**: jalankan `supabase/migrations/*.sql` sesuai urutan (SQL Editor atau `psql`).
- **Backup penuh database** (butuh `pg_dump` yang kompatibel dengan versi PostgreSQL Supabase; gunakan connection string session pooler dari menu **Connect**):

```bash
pg_dump "<session-pooler-connection-string>" --no-owner --no-privileges -f tradskuy-backup.sql
```

- **Restore** ke proyek Supabase kosong:

```bash
psql "<session-pooler-connection-string>" -f tradskuy-backup.sql
```

- **Backup terjadwal / point-in-time recovery**: tergantung plan Supabase. Cek menu **Database → Backups** dan tetap simpan export JSON berkala untuk data yang penting.
