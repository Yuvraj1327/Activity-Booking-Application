# ZURUV — Discover. Book. Play.

ZURUV is a sports, fitness and leisure **venue booking platform**. Players find a venue, pick a court and a time slot, pay online and get a QR code. Venue owners list and manage their venues and see their bookings and earnings. The ZURUV team runs the whole platform from an admin website.

It has four parts:

| Part | Tech | Who uses it |
|---|---|---|
| **Mobile app** (`apps/mobile_app`) | Flutter, Riverpod, go_router | Customers (players) **and** venue owners, in one app |
| **Admin website** (`apps/admin_web`) | Next.js 16, TypeScript, Tailwind, Recharts | ZURUV admins only |
| **Backend API** (`backend`) | FastAPI, SQLAlchemy 2 (async), Alembic | Used by the mobile app and the admin website |
| **Database, Auth, Storage** | Supabase (PostgreSQL + RLS) | Reached only through the API; clients use Supabase for sign-in only |

External services: **Razorpay** (payments and refunds), **Firebase Cloud Messaging** (push notifications), **Resend** (e-mail), **Google Maps / Places** (maps and address search).

---

## How the app is used

### One app, two roles

There is a single login screen. When registering, the user picks **Player** or **Venue owner**. After sign-in the app asks the backend for the account's role (the role always comes from the database, never from the app or the token) and opens the right dashboard:

| Role | Lands on | Bottom tabs |
|---|---|---|
| Customer | Customer dashboard | Home · Explore · Bookings · Favorites · Profile |
| Owner | Owner dashboard | Dashboard · Venues · Bookings · Earnings · Profile |
| Admin | Signed out of the app: "Admin accounts sign in on the ZURUV admin website" | — |

A suspended account sees an "Account suspended" screen.

### As a customer (player)

1. **Sign up / log in** with e-mail and password. Google, Apple and phone sign-in exist but are switched off until configured. Password reset is supported.
2. **Discover venues** on Home (categories, nearby, popular) or Explore: search by name, filter by sport, city, price and rating, sort, or show only venues **available today**. A map view shows venues around you.
3. **Open a venue**: photo gallery, amenities, price, rating, reviews and a *Directions* button that opens Google Maps.
4. **Pick a court, date and time slot.** Slot availability is live, and the server quotes the exact price (you can apply a **coupon code**).
5. **Pay** with Razorpay. The slot is held for a short time while you pay. The backend verifies the payment signature, and only then is the booking **confirmed**. You get a push notification and an e-mail.
6. **Show your QR code** at the venue. The owner scans it to check you in (valid from 30 minutes before the slot starts until it ends, usable once).
7. **Manage bookings**: history, details, status timeline, payment history, and cancel a booking that is not yet paid.
8. **After you play**, rate and review the venue (once per completed booking).
9. **Favorites**, notifications, profile with photo, settings, support tickets.

### As a venue owner

1. **Register as a venue owner** with a business name.
2. **Create a venue**: name, description, sport categories, amenities, pricing and contact. Search an address (Google Places) to fill address, postal code and map coordinates. Upload photos, choose a cover photo, reorder or delete them.
3. **Set up courts**: each court has a slot length and a price per slot.
4. **Set availability**: weekly opening hours, special dates, and blocked times for a court or the whole venue (the app refuses a block that clashes with existing bookings).
5. **Publish** the venue once it is complete. If the platform has *venue approval* switched on, publishing sends the venue to an admin for review first.
6. **See incoming bookings** (Upcoming / Past / Cancelled) with customer details and status history.
7. **Check customers in** by scanning their booking QR code in the app.
8. **Dashboard, earnings and analytics**: venue and booking counts, ratings, payment history, performance.
9. **Reviews**: see the rating summary, filter reviews and reply once to each review.
10. **KYC**: upload identity/business documents that admins review (needed before payouts).
11. **Notifications** with push and e-mail switches, business profile, settings.

An owner can only ever see and change their own venues and bookings.

### As an admin (website)

Admins sign in on the admin website with **MFA** and see only the sections their role allows (roles and permissions are editable in the console).

| Area | What you can do |
|---|---|
| **Dashboard & analytics** | KPIs and charts for bookings, transactions, the platform, sports, cities and venues, with date filters (today, 7 / 30 days, this month, custom) |
| **Customers & owners** | Search, filter, view history, suspend and reactivate accounts |
| **KYC** | Review owner documents (private storage, every view is audited), verify or reject |
| **Venues** | Approve / reject / suspend / reinstate, mark as verified, see moderation history, handle venue reports |
| **Bookings** | List and filter, view detail, cancel on a customer's or owner's behalf (never moves money by itself) |
| **Payments & refunds** | Payment list and gateway events, issue and reconcile refunds (off until the refund policy is approved) |
| **Finance** | Finance configuration (fee, tax, commission) with four-eyes approval, append-only ledger, owner payouts, reconciliation |
| **Commission** | Versioned rules: global, per sport, per venue. Each booking stores an immutable snapshot of the rate |
| **Coupons** | Create and manage discount codes |
| **Disputes & support** | Resolve disputes and answer customer support tickets |
| **Sports (categories)** | Manage the list of sports |
| **CMS** | Terms, privacy policy and FAQs shown in the apps |
| **Roles & platform switches** | Admin roles and permissions; switches for venue approval, refunds, payouts |
| **Notifications, monitoring, audit log** | Admin notifications, system health and gateway mode, full audit trail of admin actions |
| **CSV exports** | Bookings, refunds, ledger, payouts, analytics (formula-injection safe, row-capped) |

Admins are created by an operator script, never from the app, and an admin cannot suspend themselves or grant permissions they do not hold.

---

## Feature summary

- Venue discovery with search, filters, map and distance sort
- Court-level booking with live availability and server-side pricing
- **No double booking**, enforced by a database constraint, not only application code
- Razorpay payments with server-side signature verification, webhooks (idempotent) and automatic reconciliation
- Booking hold, idempotent booking creation, status timeline
- **QR check-in** (once only, time-window limited)
- Reviews with one owner reply per review; favorites
- Coupons, commission rules, ledger, refunds, payouts, finance configuration
- Push notifications (FCM) and e-mail (Resend) with retry
- Owner KYC with private document storage
- Role-based access (customer / owner / admin) with admin permission sets and MFA
- Audit log, rate limiting, CORS allow-list, row-level security on every table
- Light and dark themes

Some money rules are deliberately **not guessed**: until the business answers them (see [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md)), paid bookings cannot be cancelled online, refunds and payouts are switched off, and platform revenue shows "Not available".

---

## Repository layout

| Path | What |
|---|---|
| `apps/mobile_app` | The Flutter app (`lib/customer`, `lib/owner`, `lib/core`) — one APK / one AAB |
| `apps/admin_web` | Next.js admin console (with Vitest and Playwright tests) |
| `packages/flutter_shared` | Shared Flutter code: auth, theme, API client, push |
| `backend` | FastAPI service on port **8008**: `api/`, `services/`, `repositories/`, `gateways/`, `models/`, `domain/`; Alembic migrations (`alembic/versions`); operator scripts |
| `supabase` | Local config, SQL migrations and sync checks |
| `scripts` | Flutter bootstrap, local Postgres helper, secret scanner |
| `docs` | Architecture, API, database, workflows, deployment and reports |
| `.github/workflows` | CI for backend, admin web and Flutter |

More: [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md), [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md).

---

## Quick start (local development)

Prerequisites: Python 3.13, Node 20.9+, Flutter 3.27+, Git. Docker is optional. Full guide: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md).

```bash
# 1. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                     # fill in YOUR Supabase values
alembic upgrade head                     # create the database schema
python -m scripts.create_admin --email you@example.com --name "Your Name" --role super_admin
uvicorn app.main:app --reload --host 0.0.0.0 --port 8008
# http://localhost:8008/health    http://localhost:8008/docs

# 2. Admin website
cd apps/admin_web
cp .env.example .env.local && npm install && npm run dev      # http://localhost:3000

# 3. Mobile app
./scripts/bootstrap_flutter.sh
cd apps/mobile_app && cp .env.example .env && flutter run
```

Build release binaries with `flutter build apk --release` or `flutter build appbundle --release`.

`make help` lists the shortcut commands (`make backend-run`, `make backend-test`, `make admin-dev`, `make flutter-analyze`, `make db-up`, ...).

### Tests

```bash
scripts/dev_pg.sh start                  # throwaway local Postgres for tests (never your Supabase project)
export TEST_DATABASE_URL=postgresql://zt@127.0.0.1:54399/postgres
cd backend && pytest && ruff check . && mypy app
cd apps/admin_web && npm test && npm run test:e2e
make flutter-test
```

### Configuration

Each app has its own `.env.example`; copy it to `.env` (or `.env.local` for the admin site) and fill in your own values. Every variable is explained in [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md).

| Service | Needed for |
|---|---|
| Supabase | Database, sign-in, file storage |
| Razorpay | Payments and refunds (use test keys first) |
| Firebase | Push notifications |
| Resend | E-mail |
| Google Cloud | Maps, Places address search, Google sign-in |

---

## Rules the code follows

- **Secrets** live only in git-ignored `.env` files. The Supabase service-role key exists only on the backend. Values in Flutter `.env` and `NEXT_PUBLIC_*` are public by design.
- **Apps never read the database directly.** Clients use Supabase for sign-in only; all data goes through the FastAPI API, so the mobile app and the admin website always see the same data.
- **The backend decides every permission** from the role stored in the database. App-side routing is only a UX convenience.
- **Money is integer paise.** Booking status changes only through the booking state machine and payment state only through the payment service.
- **Schema changes go through Alembic only.**
- **An integration that is not configured says "not configured"** — it never fakes success.

---

## Project status

All three clients and the backend are built, and the backend and admin website have extensive automated tests (see [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md)). Before production:

- Run the Flutter app on real devices against a staging API.
- Test every external integration (Supabase, Razorpay, FCM, Resend, Google) in test mode with your own credentials.
- Answer the open business questions (refund policy, commission, payouts, venue approval).

Details: [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md), [docs/FINAL_FEATURE_CHECKLIST.md](docs/FINAL_FEATURE_CHECKLIST.md), [docs/MANUAL_DEPLOYMENT_GUIDE.md](docs/MANUAL_DEPLOYMENT_GUIDE.md).

## Documentation

[Project handover](docs/PROJECT_HANDOVER.md) · [Mobile app](docs/MOBILE_APP.md) · [Owner features](docs/OWNER_APP.md) · [Admin dashboard](docs/ADMIN_DASHBOARD.md) · [Admin operations](docs/ADMIN_OPERATIONS.md) · [API](docs/API_DOCUMENTATION.md) · [Database](docs/DATABASE_SCHEMA.md) · [Authentication](docs/AUTHENTICATION_FLOW.md) · [Permissions](docs/ROLE_PERMISSION_MATRIX.md) · [Booking engine](docs/BOOKING_ENGINE.md) · [Payments](docs/PAYMENT_ARCHITECTURE.md) · [Commission](docs/COMMISSION_MANAGEMENT.md) · [Storage](docs/STORAGE_CONFIGURATION.md) · [End-to-end workflows](docs/END_TO_END_WORKFLOWS.md)
