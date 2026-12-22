# Prowider — Lead Generation & Automatic Distribution System

A full-stack Next.js (App Router, TypeScript), Tailwind CSS, Prisma 6, and PostgreSQL application for customer lead capture, deterministic transactional lead distribution, real-time provider dashboards, and HMAC-verified payment webhook processing.

## Live Demo URL
- **Live URL:** `<Add your Vercel deployment URL after deploying>`

---

## Tech Stack
- **Frontend & Backend:** Next.js 15 (App Router, TypeScript, React 19)
- **Styling:** Tailwind CSS v4
- **Database & ORM:** PostgreSQL (Supabase) + Prisma 6 (`directUrl` + pooled `DATABASE_URL`)
- **Validation:** Zod
- **Testing:** Vitest

---

## Local Setup & Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your values:
   ```env
   DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"
   DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres"
   WEBHOOK_SECRET="your-strong-webhook-secret"
   ADMIN_PASSWORD="your-strong-admin-password"
   ```

3. **Run database migrations and seed initial data:**
   ```bash
   npx prisma migrate deploy
   npx prisma db seed
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```

5. **Run tests & production build:**
   ```bash
   npm test
   npm run build
   ```

---

## Deployment (Supabase + Vercel)
1. Create a PostgreSQL database on Supabase and copy both the **Transaction Pooler URL** (`DATABASE_URL`, port `6543` with `?pgbouncer=true`) and **Direct Connection URL** (`DIRECT_URL`, port `5432`).
2. Run `npx prisma migrate deploy` and `npx prisma db seed` against the database.
3. Push this repository to GitHub and import it into Vercel.
4. Set `DATABASE_URL`, `DIRECT_URL`, `WEBHOOK_SECRET`, and `ADMIN_PASSWORD` in Vercel Project Settings → Environment Variables.
5. Vercel runs `npm run build` (`prisma generate && next build`).

---

## API Documentation

### 1. `POST /api/leads`
Submits a customer enquiry, validates fields with Zod, enforces `(mobile, serviceId)` uniqueness, and atomically distributes the lead to 3 providers.
- **Body:** `{ customerName, mobile, city, serviceCode: "SERVICE_1" | "SERVICE_2" | "SERVICE_3", description }`
- **Responses:** `201 Created` (with `status: "ASSIGNED" | "PENDING"`), `400 Bad Request`, `409 Conflict` (duplicate mobile + service).

### 2. `GET /api/dashboard`
Returns all 8 providers with quota stats, services offered, and paginated/filtered leads.
- **Query Params:** `search`, `serviceCode` (`ALL | SERVICE_1 | SERVICE_2 | SERVICE_3`), `page`, `pageSize`.
- **Headers:** `Cache-Control: no-store`.

### 3. `POST /api/subscribe`
Creates a `PENDING` payment record for a provider.
- **Body:** `{ providerNumber: 1..8, amount?: number }`
- **Response:** `201 Created` with `payment.id` and `status: "PENDING"`.

### 4. `POST /api/webhook/payment-success`
Processes simulated payment gateway callbacks.
- **Headers:** `x-webhook-signature` (HMAC SHA-256 hex digest of raw request body).
- **Body:** `{ eventId, eventType: "payment_succeeded" | "payment_failed", paymentId }`
- **Behavior:** Verifies signature with `crypto.timingSafeEqual`, deduplicates by `WebhookEvent.eventId`, activates provider and resets monthly quota to `10` only once per payment.

### 5. `/api/test-tools/*` (Admin Protected)
All endpoints require `x-admin-password` matching `ADMIN_PASSWORD`:
- `GET /api/test-tools/state`
- `POST /api/test-tools/simulate-leads`
- `POST /api/test-tools/webhook`
- `POST /api/test-tools/retry-allocations`
- `POST /api/test-tools/retry-notifications`
- `POST /api/test-tools/toggle-provider`

---

## Database Design
- **Models:** `Service`, `Provider`, `ProviderService`, `Lead`, `Assignment`, `RotationState`, `Payment`, `WebhookEvent`, `Notification`.
- **Unique Constraints:**
  - `Lead(mobile, serviceId)` — prevents duplicate enquiries for the same mobile & service at the DB level.
  - `Assignment(leadId, providerId)` — guarantees a provider never receives the same lead twice.
  - `WebhookEvent(eventId)` — enforces idempotent webhook event storage.
- **Check Constraint:** `Provider_usedQuota_check` enforces `0 <= "usedQuota" <= 10` at the PostgreSQL level.
- **Row Level Security:** Enabled on all 9 tables in the migration SQL (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).

---

## Lead Distribution & Concurrency
- **Allocation Rules:**
  - **Service 1:** Provider 1 (mandatory) + 2 rotating from Providers 2, 3, 4.
  - **Service 2:** Provider 5 (mandatory) + 2 rotating from Providers 6, 7, 8.
  - **Service 3:** Providers 1 & 4 (mandatory) + 1 rotating from Providers 2, 3, 5, 6, 7, 8.
- **Transactional Locking:** Each distribution runs in a single Prisma interactive transaction (`maxWait: 20000`, `timeout: 20000`) using `SELECT ... FOR UPDATE` in a fixed lock order (`Service` → `RotationState` → `Provider` ordered by `providerNumber ASC`) to prevent deadlocks and race conditions under 20+ simultaneous requests.
- **Quota & IST Month Rollover:** Monthly quota (10) is tracked against the current `Asia/Kolkata` (IST) month (`YYYY-MM`).
- **Pending Fallback:** If a mandatory provider is inactive or exhausted, or 3 active providers cannot be selected, nobody is assigned and the lead is saved as `PENDING` with `pendingReason`.
- **Notifications:** Simulated emails are dispatched *after* transaction commit. Failures are recorded in `Notification` and can be retried without creating duplicate `Assignment` rows.

---

## Webhook Security & Duplicate Prevention
- Raw request body is read via `req.text()` and verified against `WEBHOOK_SECRET` using HMAC SHA-256 and `crypto.timingSafeEqual`.
- Invalid signatures return `401` and are logged as `REJECTED`.
- `WebhookEvent.eventId` is unique; duplicate events return `200` (`duplicate_ignored`) without re-processing.
- Even if a different `eventId` arrives for an already-`SUCCEEDED` payment, the locked `Payment` row prevents resetting the provider's quota a second time.

---

## Known Limitations
- Email delivery is simulated (stored in the `Notification` table) rather than connected to a live SMTP provider.
- Dashboard real-time updates use 3-second polling (`no-store`) rather than WebSockets for serverless compatibility on Vercel.
