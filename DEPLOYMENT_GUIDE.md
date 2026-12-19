# Footfrica — Live Deployment & Services Guide

This guide covers everything needed to take **Footfrica** (Web App, Admin Console, Fastify API, Supabase Database, and iOS/Android Mobile Apps) live.

---

## 1. Required & Optional Services to Register / Pay For

### A. Required to Go Live (Core Stack)

| Service | Purpose | Free Tier? | Estimated Cost at Launch |
|---|---|---|---|
| **Domain Registrar** (Namecheap / Cloudflare Registrar) | Custom domains (`footfrica.com`, `api.footfrica.com`) + DNS | No | ~$10–$15 / year |
| **Supabase** | PostgreSQL database, Auth (JWT, Google/Apple OAuth, MFA, Email/Phone), Storage buckets (`avatars`, `covers`, `post-images`, `message-attachments`) | Yes (Free up to 500MB DB, 50k MAU) | $0 (Free) → $25/mo (Pro) when scaling |
| **Vercel** | Hosts the Web App & Admin Console (`/admin`) with automatic HTTPS and SPA routing (`app/vercel.json`) | Yes (Hobby) | $0 (Hobby) → $20/mo (Pro for commercial teams) |
| **Railway or Render** | Hosts the Fastify TypeScript Backend API (`app/server`) | Render has free tier (sleeps); Railway $5/mo | ~$5–$20 / month |
| **Resend** (or Postmark / SendGrid) | Production transactional emails: signup verification, password reset, notification digests | Yes (Resend: 3,000 emails/mo free) | $0 → $20/mo |
| **SMS Provider** (Twilio or Termii) | Phone OTP verification & phone sign-up/change (configured inside Supabase Auth → Phone) | Pay-as-you-go | ~$0.03–$0.08 per SMS in Nigeria (Termii is often cheaper for Africa) |

### B. Required for Video, Mobile Store Publishing & Growth

| Service | Purpose | Free Tier? | Estimated Cost |
|---|---|---|---|
| **Cloudflare Stream** | Highlight video uploads, transcoding, adaptive bitrate playback (`CLOUDFLARE_*`) | No | $5/mo per 1,000 mins stored + $1 per 1,000 mins delivered |
| **Apple Developer Program** | Sign in with Apple + publishing iOS app to the App Store | No | **$99 / year** |
| **Google Play Console** | Publishing Android app to Google Play Store | No | **$25 one-time** |
| **Google Cloud Console** | Sign in with Google OAuth credentials (Web, iOS, Android) | Yes | $0 |
| **Firebase (FCM)** | Push notifications for iOS, Android, and Web | Yes (Spark plan free) | $0 |
| **Expo Application Services (EAS)** | Cloud builds & submissions for iOS/Android (`mobile/eas.json`) | Yes (30 builds/mo free) | $0 → $19/mo (Production) |

### C. Optional / Scale-Up Services (Activate When Needed)

| Service | Purpose | Free Tier? | Estimated Cost |
|---|---|---|---|
| **Upstash Redis** | Feed & profile caching (`UPSTASH_REDIS_REST_*`) | Yes (10k commands/day free) | $0 → $10/mo |
| **Algolia** | Instant player search (Postgres full-text fallback works without it) | Yes (10k search requests/mo free) | $0 → usage-based |
| **Stripe** | Paid subscriptions (`Scout Pro`, `Club Pro`, `Player Boost`, `Fan Premium`) | No monthly fee (2.9% + 30¢ per tx; or Paystack/Flutterwave for NGN) | Per-transaction |
| **TURN Server** (Metered.ca / self-hosted `coturn`) | Reliable WebRTC audio/video calls across mobile carrier NATs | Metered has 50GB/mo free | $0 → ~$10–$20/mo |
| **Sentry** | Error tracking across Web, API, and Mobile | Yes (Developer free) | $0 → $26/mo |

---

## 2. Step-by-Step Live Deployment

### Step 1 — Database & Auth (Supabase)
1. Open your Supabase project (`oxdnavtmnwfwquyserhy`).
2. Run the latest additive migration in **SQL Editor**:
   - `app/server/supabase/migrations/20261217000001_admin_console_and_communities.sql`
3. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://footfrica.com`
   - Add **Redirect URLs**:
     - `https://footfrica.com/auth/callback`
     - `https://footfrica.com/reset-password`
     - `footfrica://auth/callback` (for mobile)
4. In **Authentication → Providers**:
   - Enable **Google** and **Apple** OAuth with your client IDs/secrets.
   - Enable **Phone** and connect Twilio or Termii for SMS OTP.
5. In **Authentication → SMTP Settings**:
   - Connect **Resend** SMTP so confirmation and password-reset emails deliver reliably.
6. Grant your admin account access in SQL Editor:
   ```sql
   UPDATE public.profiles SET is_admin = true WHERE username = 'your_username';
   ```

### Step 2 — Deploy the Backend API (`app/server`)
Deploy to **Render** (using `render.yaml` at repo root) or **Railway** (using `app/server/Dockerfile`):
- **Root Directory**: `app/server`
- **Build Command**: `npm ci && npm run build`
- **Start Command**: `npm start`
- **Health Check**: `/health`
- **Required Environment Variables**:
  - `NODE_ENV=production`
  - `PORT=3001`
  - `API_BASE_URL=https://api.footfrica.com`
  - `FRONTEND_URL=https://footfrica.com`
  - `SUPABASE_URL=https://oxdnavtmnwfwquyserhy.supabase.co`
  - `SUPABASE_ANON_KEY=...`
  - `SUPABASE_SERVICE_ROLE_KEY=...` *(keep strictly server-side)*
- **Optional Environment Variables** (add as you activate services):
  - `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN`
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
  - `ALGOLIA_APP_ID`, `ALGOLIA_ADMIN_API_KEY`, `ALGOLIA_SEARCH_API_KEY`
  - `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`
  - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`
  - `STUN_URL`, `TURN_URL`, `TURN_SECRET`
  - `JOBS_SECRET` (32+ random chars for scheduled `/api/jobs/*` cron calls)

### Step 3 — Deploy Web App & Admin Console (`app`) on Vercel
1. Connect the GitHub repo in **Vercel**.
2. Set **Root Directory** to `app` (Vite preset is auto-detected).
3. Add Environment Variable:
   - `VITE_API_URL=https://api.footfrica.com`
4. Deploy. `app/vercel.json` handles SPA rewrites so `/`, `/feed`, `/communities`, and `/admin/*` all resolve cleanly.
5. Attach custom domain `footfrica.com` (and `api.footfrica.com` CNAME to Railway/Render).

### Step 4 — Build & Submit Mobile App (`mobile`) for iOS & Android
1. Install EAS CLI: `npm install -g eas-cli` and `eas login`.
2. Set `EXPO_PUBLIC_API_URL=https://api.footfrica.com` in `mobile/.env` or EAS environment secrets.
3. Build production binaries:
   ```bash
   cd mobile
   eas build --platform all --profile production
   ```
4. Submit to stores:
   ```bash
   eas submit --platform ios
   eas submit --platform android
   ```
