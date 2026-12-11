# Casuals by Jasmine (CBJ) — cPanel PHP 8.2+ & MySQL Deployment Guide

This folder contains the standalone, zero-dependency PHP 8.2+ REST API and MySQL schema for **Casuals by Jasmine (CBJ)**. It is designed for subfolder hosting under cPanel (`/home/vantaget/public_html/clientapis/cbj/`) while your React frontend runs on Vercel and/or AI Studio Live Preview.

---

## Folder Structure

```text
php-api/
├── .htaccess                # Blocks config/database/src/storage/.env/.sql & preserves Authorization header
├── .env.example             # 12-line environment template (copy to .env on cPanel; never commit .env)
├── README_CPANEL.md         # This guide
├── config/
│   └── Env.php              # Zero-dependency .env parser
├── database/
│   ├── schema.sql           # Complete MySQL 8.0+ / MariaDB 10.6+ InnoDB schema (27 tables)
│   └── seed_export.sql      # Full catalog, pages, settings & navigation exported from dev/Postgres
├── public/
│   ├── .htaccess            # Front-controller rewrite rules + Authorization header pass-through
│   └── index.php            # PHP 8.2+ REST API router
├── src/
│   ├── Auth.php             # PBKDF/bcrypt verification, HMAC-SHA256 tokens, admin sessions & RBAC
│   ├── Cors.php             # Strict origin validation + HTTPS enforcement
│   ├── Database.php         # PDO MySQL singleton with prepared statements & transactions
│   ├── Mappers.php          # JSON entity mappers matching the CBJ frontend contract
│   ├── PdfInvoice.php       # Zero-dependency pure PHP PDF invoice generator (CAD)
│   ├── Response.php         # JSON / text HTTP response helpers
│   ├── StoreHelpers.php     # Cart validation, shipping & Canadian/US tax quote calculation
│   └── Routes/
│       ├── AdminRoutes.php
│       ├── CheckoutRoutes.php
│       ├── CustomerRoutes.php
│       ├── MediaRoutes.php
│       └── PublicRoutes.php
└── storage/
    └── uploads/             # Writable upload directory (0755) for product/site images
```

---

## Step 1: Upload & Extract on cPanel

1. Open **cPanel → File Manager** and navigate to `/home/vantaget/public_html/`.
2. Create (or open) the subfolder `clientapis/cbj/` so the full path is `/home/vantaget/public_html/clientapis/cbj/`.
3. Upload `cbj-php-api-cpanel.zip` into `/home/vantaget/public_html/clientapis/` and extract it, OR upload the contents of `php-api/` directly into `/home/vantaget/public_html/clientapis/cbj/`.
4. Verify **Show Hidden Files (dotfiles)** is enabled in File Manager Settings and confirm `.htaccess` and `.env.example` exist inside `cbj/`, plus `public/.htaccess` inside `cbj/public/`.
5. Confirm `storage/` and `storage/uploads/` have permissions `0755`.

---

## Step 2: Create the MySQL Database & Import Data

1. Open **cPanel → MySQL Databases**:
   - Create database: `vantaget_cbj`
   - Create user: `vantaget_cbj_user` with a strong password
   - Assign `vantaget_cbj_user` to `vantaget_cbj` with **ALL PRIVILEGES**.
2. Open **cPanel → phpMyAdmin**, select `vantaget_cbj`, and click **Import**:
   - First, import `php-api/database/schema.sql`.
   - Second, import `php-api/database/seed_export.sql` (exported via `npm run db:export-mysql` from the existing Postgres/SQLite database).

---

## Step 3: Configure `.env` on cPanel

1. Rename `.env.example` to `.env` inside `/home/vantaget/public_html/clientapis/cbj/`.
2. Edit `.env` and fill in the secret values:

```ini
APP_ENV=production
FORCE_HTTPS=true
ALLOWED_ORIGINS=https://casuals-by-jasmine.vercel.app,https://ais-dev-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app,https://ais-pre-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app
APP_URL=https://vantagetalentsearchglobal.com/clientapis/cbj
DB_HOST=localhost
DB_PORT=3306
DB_NAME=vantaget_cbj
DB_USER=vantaget_cbj_user
DB_PASS=YOUR_STRONG_MYSQL_PASSWORD
SESSION_SECRET=GENERATE_AT_LEAST_32_RANDOM_CHARS
ADMIN_PASSCODE=CHOOSE_A_STRONG_ADMIN_PASSCODE
INITIAL_ADMIN_EMAIL=vantagetalentsearchglobal.com@gmail.com
```

> **Optional Payment Keys:** If processing live Square or Flutterwave transactions through this PHP API, you may also append `SQUARE_ACCESS_TOKEN`, `SQUARE_LOCATION_ID`, `SQUARE_APPLICATION_ID`, `SQUARE_ENVIRONMENT=production`, `SQUARE_WEBHOOK_SIGNATURE_KEY`, or `FLUTTERWAVE_SECRET_KEY` / `FLUTTERWAVE_PUBLIC_KEY` / `FLUTTERWAVE_CAD_VERIFIED` / `FLUTTERWAVE_WEBHOOK_HASH` to `.env`.

### Admin Sign-In & Password Setup
- On `/admin`, sign in using `INITIAL_ADMIN_EMAIL` (`vantagetalentsearchglobal.com@gmail.com`) and your `ADMIN_PASSCODE` from `.env`, or call `POST /api/admin/reset-password` with `{ email, passcode, newPassword }` to store a hashed password in `admin_users`.

---

## Step 4: Verify PHP Version & Test Live Endpoints

1. In **cPanel → MultiPHP Manager**, ensure PHP **8.2** (or 8.3) is active for `vantagetalentsearchglobal.com`.
2. Open a browser or run `curl` against:
   - `https://vantagetalentsearchglobal.com/clientapis/cbj/` → should return `{"status":"ok","service":"Casuals by Jasmine (CBJ) PHP API","version":"1.1.0","currency":"CAD"}`
   - `https://vantagetalentsearchglobal.com/clientapis/cbj/api/health` → should return `{"status":"ok","version":"1.1.0","database":"mysql",...}`
   - `https://vantagetalentsearchglobal.com/clientapis/cbj/api/storefront` → should return storefront settings, collections, and products JSON.

---

## Step 5: Safe Upgrade Procedure (Preserving Production `.env` & Uploads)

Whenever upgrading an existing cPanel installation:
1. **Back up current files and `.env` first**:
   ```bash
   STAMP=$(date +%Y%m%d-%H%M%S)
   cp -a /home/vantaget/public_html/clientapis/cbj "/home/vantaget/cbj-api-backup-$STAMP"
   ```
2. **Verify and preserve `.env`**:
   - Never overwrite your live `.env` with `.env.example` (production `DB_PASS`, `SESSION_SECRET`, `ADMIN_PASSCODE`, and Square keys must remain untouched).
   - Ensure `ALLOWED_ORIGINS` preserves all existing frontend origins and includes exact URLs for every deployed frontend (no `*` wildcard):
     `ALLOWED_ORIGINS=https://casuals-by-jasmine.vercel.app,https://ais-dev-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app,https://ais-pre-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app`
3. **Extract `cbj-php-api-cpanel.zip`** into `/home/vantaget/public_html/clientapis/cbj/` (the zip excludes `.env` and preserves `storage/uploads/`).
4. **Verify CORS, session, and `.env` protection after upgrade**:
   ```bash
   for ORIGIN in \
     "https://casuals-by-jasmine.vercel.app" \
     "https://ais-dev-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app" \
     "https://ais-pre-qg26akfajwjkh2dumpx4ts-575580280493.europe-west2.run.app"; do
     curl -i -X OPTIONS -H "Origin: $ORIGIN" -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: Authorization, Content-Type" https://vantagetalentsearchglobal.com/clientapis/cbj/api/admin/session
     curl -i -H "Origin: $ORIGIN" https://vantagetalentsearchglobal.com/clientapis/cbj/api/admin/session
   done
   curl -o /dev/null -w "%{http_code}\n" https://vantagetalentsearchglobal.com/clientapis/cbj/.env
   ```

---

## Step 6: Connect Frontend (AI Studio Preview & Vercel Cutover)

### Live Sync in AI Studio Preview
1. Open **AI Studio → Secrets** (Settings).
2. Add/update key `VITE_API_BASE_URL` = `https://vantagetalentsearchglobal.com/clientapis/cbj`.
3. Refresh/restart the preview server; every API call and uploaded media asset now reads and writes directly against cPanel MySQL.

### Production Cutover on Vercel
1. Open **Vercel Dashboard → Your Project → Settings → Environment Variables**.
2. Add `VITE_API_BASE_URL` = `https://vantagetalentsearchglobal.com/clientapis/cbj` as a **Config (Plaintext) Environment Variable** (not a sensitive/secret-only var, since Vite bundles `VITE_*` variables into client JS).
3. Ensure your exact Vercel domain is listed in `ALLOWED_ORIGINS` inside `/home/vantaget/public_html/clientapis/cbj/.env`.
4. Trigger a fresh Vercel deployment so the frontend builds with the PHP API URL.
