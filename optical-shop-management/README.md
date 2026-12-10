# Optical Shop Management System (v1.0 MVP)

Production-ready optical shop counter and clinical record management system built with Node.js, Express, TypeScript, Prisma, PostgreSQL (`vision_plus_db`), and React 19 + Vite + Tailwind CSS v4 + shadcn/ui.

## Architecture Overview

- **Backend (`backend/`):** Node.js (ESM), Express, TypeScript (`strict: true`), Prisma ORM, PostgreSQL (`vision_plus_db`, `pg_trgm`), Zod, Argon2, `express-rate-limit`, `cookie-parser`, `helmet`, `cors`, `multer`.
- **Frontend (`frontend/`):** React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui, React Router v7, TanStack Query, React Hook Form + Zod, Axios, Lucide React.
- **File Storage:** Secure local disk storage under `UPLOAD_DIR` (default `./uploads`, organized into `photos/`, `prescriptions/`, and `documents/`), served strictly through authenticated backend routes (`GET /api/attachments/:id/file`).

---

## Local Development Setup

### 1. Prerequisites
- Node.js 20+ (tested on Node v22)
- PostgreSQL 15+ (with `pg_trgm` extension available)

### 2. Create Database & Configure Environment Variables
Create the PostgreSQL database `vision_plus_db` (if not already created):
```sql
CREATE DATABASE vision_plus_db;
```

Copy the environment template:
```bash
cd backend
cp .env.example .env
```

Edit `backend/.env`:
```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:5173
SERVE_FRONTEND=false
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/vision_plus_db?schema=public
SESSION_SECRET=replace-with-a-strong-random-secret-at-least-32-chars
UPLOAD_DIR=./uploads
```

### 3. Install, Migrate & Seed
```bash
cd backend
npm install
npx prisma migrate deploy
npx prisma generate
npm run prisma:seed
```

### 4. Start Development Servers
```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd backend
npm run dev

# Terminal 2 — Frontend Vite Dev Server (http://localhost:5173, proxies /api -> http://localhost:5000)
cd frontend
npm install
npm run dev
```

---

## Production Build & Single-Port Counter Deployment

To run the entire app on a single port on the shop counter PC:

1. **Build frontend and backend:**
   ```bash
   cd frontend
   npm run build

   cd ../backend
   npm run build
   ```
2. **Configure `backend/.env` for production:**
   ```env
   NODE_ENV=production
   PORT=5000
   FRONTEND_URL=http://localhost:5000
   SERVE_FRONTEND=true
   DATABASE_URL=postgresql://postgres:your_strong_password@localhost:5432/vision_plus_db?schema=public
   SESSION_SECRET=<64-char-cryptographic-random-hex>
   UPLOAD_DIR=./uploads
   ```
   > Note: When `NODE_ENV=production`, session cookies set `Secure=true` (required over HTTPS; if running plain HTTP on a local LAN counter PC without TLS termination, keep `NODE_ENV=development` or put a local reverse proxy like Caddy/Nginx in front).
3. **Start the production server:**
   ```bash
   cd backend
   npm start
   ```
   Health check: `GET http://localhost:5000/api/health` (verifies server uptime and PostgreSQL `SELECT 1`).

---

## Authentication, Rate Limiting & Security
- Passwords are hashed with Argon2id (`argon2`).
- `POST /api/auth/login` is rate-limited to **10 attempts per 15 minutes per IP** (`express-rate-limit`).
- Sessions use HMAC-signed HTTP-only cookies (`SameSite=Lax`, `Secure` in `production`).
- `helmet()` and strict `cors({ origin: FRONTEND_URL, credentials: true })` are enabled.
- Uploaded attachments (JPG, PNG, PDF up to 10 MB) are stored outside static roots under `UPLOAD_DIR/{photos,prescriptions,documents}` with UUID filenames and served only to authenticated users.

---

## Automated Local Backups (`scripts/backup.ps1` & `scripts/backup.sh`)

Backups are saved to `backups/` (ignored by Git) and files older than **30 days** are automatically pruned.

### Manual / Dry-Run Execution
- **Windows (PowerShell):**
  ```powershell
  .\scripts\backup.ps1 -DryRun
  .\scripts\backup.ps1
  ```
- **Linux / macOS (Bash):**
  ```bash
  chmod +x scripts/backup.sh
  ./scripts/backup.sh --dry-run
  ./scripts/backup.sh
  ```

### Daily Scheduling

- **Windows Task Scheduler (Daily at 9:30 PM after shop close):**
  1. Open **Task Scheduler** → **Create Task...**
  2. Trigger: **Daily** at `21:30`.
  3. Action: **Start a program**
     - Program/script: `powershell.exe`
     - Arguments: `-NoProfile -ExecutionPolicy Bypass -File "D:\VS projects\VISION+\optical-shop-management\scripts\backup.ps1"`
- **Linux / macOS `cron` (Daily at 21:30):**
  ```cron
  30 21 * * * /path/to/optical-shop-management/scripts/backup.sh >> /path/to/optical-shop-management/backups/backup.log 2>&1
  ```

### Restore Procedure (`vision_plus_db` + `uploads/`)

1. **Restore PostgreSQL (`vision_plus_db`):**
   - Windows (`.sql`):
     ```powershell
     psql "postgresql://postgres:your_password@localhost:5432/vision_plus_db" -f ".\backups\vision_plus_db_YYYYMMDD_HHMMSS.sql"
     ```
   - Linux / macOS (`.sql.gz`):
     ```bash
     gunzip -c ./backups/vision_plus_db_YYYYMMDD_HHMMSS.sql.gz | psql "postgresql://postgres:your_password@localhost:5432/vision_plus_db"
     ```
2. **Restore `backend/uploads/`:**
   - Windows:
     ```powershell
     Expand-Archive -Path ".\backups\uploads_YYYYMMDD_HHMMSS.zip" -DestinationPath ".\backend\uploads" -Force
     ```
   - Linux / macOS:
     ```bash
     mkdir -p ./backend/uploads
     tar -xzf ./backups/uploads_YYYYMMDD_HHMMSS.tar.gz -C ./backend/uploads
     ```

---

## Counter Launch Checklist

- [ ] **Change default seeded owner password** (`owner@visionoptical.in` / `ChangeMe123!`) before taking live patient records.
- [ ] **Generate a 64-character `SESSION_SECRET`** (e.g., `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
- [ ] **Confirm PostgreSQL `vision_plus_db` migrations & seed** (`npx prisma migrate deploy && npm run prisma:seed`).
- [ ] **Configure `ShopSettings`** from the `OWNER` **Settings** page (Shop Name, Phone, Address, GSTIN, Review Cycle).
- [ ] **Verify `GET /api/health`** returns `{ status: "ok", database: "connected" }`.
- [ ] **Verify daily backups** (`scripts/backup.ps1` or `scripts/backup.sh`) and sync/copy `backups/` to an external USB drive or cloud-synced desktop folder (e.g., Google Drive / OneDrive local folder) daily.
