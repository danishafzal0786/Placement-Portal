# Placement Portal System

A production-shaped, full-stack campus placement platform: **students**, **recruiting
companies** and the **placement cell (admin)** work in one system — a public landing page with
live numbers, verified recruiters,
server-enforced eligibility, **online screening tests**, an application pipeline with **Google Meet / Zoom video
interviews**, in-app notifications, an audit trail and live placement analytics.

Two independent applications talking over HTTP:

```
placement-portal/
├── backend/     Node.js + Express REST API      → http://localhost:5000
└── frontend/    HTML5 + CSS3 + vanilla JS app   → http://localhost:5173
```

Deploy them anywhere: the frontend on any static host (Netlify, Vercel, GitHub Pages,
nginx), the API on any Node host (Render, Railway, EC2). Only the HTTP API and its URL are
shared.

## Stack (as per the project synopsis)

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript — no framework, no build step, no CDN |
| Backend | Node.js + Express.js REST API |
| Database | MongoDB with Mongoose (5 collections) |
| Authentication | JWT + bcrypt password hashing (`bcryptjs`) |
| File upload | Multer (PDF resumes, 5 MB cap) |
| Hardening | Helmet, CORS allow-list, compression, rate limiting, request IDs |
| Tools | VS Code, Postman, Git, MongoDB Compass |

---

## 1. What the system does

### Student
- Register / log in, maintain an academic profile (roll number, branch, CGPA, active
  backlogs, graduation year, phone, skills).
- Upload a **PDF resume**; a profile-strength meter shows what is still missing.
- Browse open jobs with filters (search, branch, package, sort) and pagination. Every card
  shows **eligibility plus the exact reason** when you are not eligible.
- **Take the online screening test** when a job requires one: timed MCQ test, auto-submit on
  expiry, instant score, one attempt per job. The Apply button unlocks only after passing.
- Apply — the **server re-checks eligibility** (including the screening test) before saving,
  so the UI cannot be bypassed.
- Track status (`applied → shortlisted → selected / rejected`) with a per-application
  timeline, company notes and withdrawal while still `applied`.
- See interview slots with the **mode and provider** (Google Meet / Zoom / in person / phone),
  a **Join Google Meet** or **Join Zoom meeting** button, the passcode when there is one, and
  the same details in the notification.
- **Placement wall**: every offer from the batch, a branch leaderboard and a personal
  "you're placed" banner — with confetti the first time a selection lands.
- **In-app chat** with the company inside each application thread.
- Personal dashboard: KPIs, upcoming interviews, profile completeness, recent applications.

### Company
- Register; the account stays **pending** until the placement cell verifies it. Pending
  companies can log in but cannot post jobs or read applicants (403 at the API).
- Post jobs with eligibility rules: minimum CGPA, max backlogs, eligible branches, deadline,
  openings, package, location, description.
- Hiring funnel, top jobs by applicants, upcoming interviews and recent applicants on the
  dashboard.
- **Build an online screening test per job**: questions, options, correct answers, marks,
  duration and pass mark. Results table shows every attempt with score and pass/fail.
- **Schedule interviews** from the applicant row: video call, in person or phone, with
  date/time, duration and notes. For a video call pick **Google Meet**, **Zoom** or **Jitsi**
  and the meeting is created through that provider's API (a real Meet link / Zoom meeting),
  or paste your own link. Reschedule and cancel in one click — cancelling also deletes the
  remote meeting.
- Interview schedule view listing every booked interview with its join link.
- **Message candidates** directly from the applicant row.
- **Bulk actions**: shortlist / select / reject many applicants in one call.
- Soft-remove a posting (hidden from students, history kept).

### Screening tests and interviews (how they fit together)

```
Job posted ──▶ (optional) screening test ──▶ student takes it ──▶ passed? ──▶ Apply unlocks
                                                                    └─▶ failed ─▶ apply blocked (server-side)
Company reviews applicants ──▶ schedules video / in-person / phone interview
                            ──▶ student gets a notification + join link
                            ──▶ status moves applied → shortlisted automatically
```

### Public landing page
`index.html` is a marketing page anyone can open: live student/company/offer counts pulled from
`/api/public/overview`, current openings from `/api/public/jobs`, the placement wall, feature
cards and animated stats. Sign-in lives at `login.html`.

### Admin (Placement Cell)
- **Company verification**: approve / reject / revoke; revoking also pulls the company's live
  jobs. Company detail view shows its jobs, funnel and recent applicants.
- **Student accounts**: search by name/email/roll, filter by branch and placed status,
  block/unblock, delete (cascades to applications).
- **Analytics dashboard**: students, companies, pending approvals, jobs, applications,
  students placed, placement rate, offer conversion.
  - 6-month application/selection trend (line chart)
  - Pipeline status split (donut)
  - Branch-wise placement with rates
  - Package stats (average / highest / lowest)
  - Top recruiters by selections
- **Application monitor** across every company, with status filters and pagination.
- **Audit log**: every approval, job post, application and status change, with actor and time.
- **CSV export** of placed students.

---

## 2. Architecture

```
┌───────────────────────────┐        HTTPS / JSON        ┌────────────────────────────┐
│  frontend/ (static app)   │  ───────────────────────▶  │  backend/ (Express API)     │
│  HTML + CSS + JS          │   Bearer JWT, CORS-listed  │  routes → controllers →     │
│  js/api.js (fetch layer)  │  ◀───────────────────────  │  services → Mongoose models │
└───────────────────────────┘                            └──────────────┬─────────────┘
                                                                        │
                                    ┌───────────────────────────────────┴──────────────┐
                                    │ MongoDB: users · jobs · applications ·           │
                                    │          assessments · assessmentattempts ·      │
                                    │          notifications · activitylogs            │
                                    └──────────────────────────────────────────────────┘
```

Request path: `route → protect (JWT) → authorize (role) → requireApprovedCompany → controller → model`.
Cross-cutting: `utils/eligibility.js` (rules), `utils/pagination.js` (page/limit/sort),
`utils/notify.js` (notifications), `utils/activity.js` (audit), `services/analyticsService.js`
(aggregations).

### Folder layout

```
backend/
├── server.js                 # app, helmet, CORS, rate limits, error handler
├── seed.js                   # admin + 40 students + 10 companies + 14 jobs + ~150 applications
├── config/db.js
├── models/                   # User, Job, Application, Assessment,
│                             # AssessmentAttempt, Notification, ActivityLog
├── middleware/               # auth.js (JWT + RBAC), upload.js (Multer)
├── utils/                    # eligibility, pagination, notify, activity, meeting
├── services/analyticsService.js
├── controllers/              # auth, student, company, admin, assessment, notification
├── routes/                   # auth, student, company, admin, notifications
└── uploads/resumes/          # PDFs served at /uploads/resumes/...

frontend/
├── index.html                # public landing page (hero, live stats, wall)
├── login.html                # split-screen sign in / register
├── student.html · company.html · admin.html
├── css/style.css             # app-shell design system
└── js/
    ├── config.js             # >>> API_BASE_URL lives here <<<
    ├── api.js                # fetch wrapper, auth, formatting, notifications
    ├── charts.js             # dependency-free SVG line/bar/donut/sparkline
    ├── shell.js              # sidebar, topbar, notification drawer, modal, hash routing
    ├── landing.js             # landing page data + count-up animations
    ├── fx.js                  # confetti, reveal-on-scroll, gradient avatars
    ├── chat.js                # application messaging component
    ├── student.js · company.js · admin.js
    └── server.js             # zero-dependency static server (dev)
```

---

## 3. Running it

### 3.1 Backend

```bash
cd backend
npm install
cp .env.example .env      # set MONGO_URI, JWT_SECRET, CORS_ORIGIN
npm run seed              # admin + realistic demo data
npm start                 # http://localhost:5000   (npm run dev → nodemon)
```

Requires Node.js 18+ and a running MongoDB (local or Atlas).

### 3.2 Frontend

```bash
cd frontend
npm start                 # http://localhost:5173
```

No dependencies — `server.js` is a small static file server. VS Code Live Server, `npx serve`
or nginx work just as well.

### 3.3 Connect the two

`frontend/js/config.js`:

```js
window.APP_CONFIG = { API_BASE_URL: 'http://localhost:5000' };
```

`backend/.env`:

```
CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
```

Add every origin the frontend is served from. A request from an unlisted origin gets **403**
`Origin ... is not allowed by CORS`.

### Demo logins (`npm run seed`)

| Role | Email | Password |
|---|---|---|
| Admin (placement cell) | `admin@college.edu` | `Admin@12345` |
| Student | `asad@college.edu` | `Student@123` |
| Company (approved) | `hr@acmetech.com` | `Company@123` |
| Company (pending) | `hr@zenithlabs.com` | `Company@123` |

Change these before any real use.

### Environment variables

| Key | Default | Purpose |
|---|---|---|
| `PORT` | 5000 | API port |
| `MONGO_URI` | local | MongoDB connection string |
| `JWT_SECRET` | — | Token signing secret (set a long random value) |
| `JWT_EXPIRES_IN` | 7d | Token lifetime |
| `MAX_RESUME_MB` | 5 | Resume size cap |
| `CORS_ORIGIN` | localhost:5173 | Comma-separated allowed frontend origins |
| `MEETING_PROVIDER` | google_meet | Default provider in the interview form (`google_meet`, `zoom`, `jitsi`) |
| `ZOOM_ACCOUNT_ID` / `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET` | — | Zoom Server-to-Server OAuth app |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` | — | Google Calendar OAuth (Meet links) |
| `GOOGLE_CALENDAR_ID` | primary | Calendar the Meet events are created on |
| `MEETING_BASE_URL` | https://meet.jit.si | Base URL for the Jitsi fallback |
| `MEETING_TIMEOUT_MS` | 10000 | Outbound API timeout |
| `AUTH_RATE_LIMIT` | 50 | Login/register attempts per 15 min per IP |
| `API_RATE_LIMIT` | 300 | API requests per minute per IP |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | Used by `npm run seed` |

---

## 4. API reference

Base URL `http://localhost:5000/api`. Protected routes need `Authorization: Bearer <token>`.
List endpoints accept `?page=&limit=&sort=` (`sort=-createdAt` for newest first) and return
`{ items-ish array, page, limit, total, pages, hasNext, hasPrev }`.

### Auth — `/api/auth`
| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/register` | public | Student or company signup (company → pending) |
| POST | `/login` | public | JWT |
| GET | `/me` | any | Current user |
| PUT | `/password` | any | Change password |

### Student — `/api/student`
| Method | Route | Purpose |
|---|---|---|
| GET | `/dashboard` | KPIs, funnel, completeness, interviews |
| GET | `/wall` | Placement wall, leaderboard, my offers |
| GET | `/profile` | Profile + completeness |
| PUT | `/profile` | Update academics |
| POST | `/resume` | Upload PDF (`resume` field) |
| GET | `/jobs` | `?q=&branch=&minPackage=&sort=&onlyEligible=true&page=` |
| GET | `/jobs/:id` | Detail + eligibility + alreadyApplied + assessment status |
| POST | `/jobs/:id/apply` | Apply (eligibility + screening test enforced) |
| GET | `/jobs/:id/assessment` | Screening test meta + my attempt (answers stripped) |
| GET | `/assessments` | My attempts and scores |
| POST | `/assessments/:id/start` | Start / resume a timed attempt |
| POST | `/assessments/:id/submit` | Submit answers, get score and pass/fail |
| GET | `/applications` | `?status=` |
| DELETE | `/applications/:id` | Withdraw while `applied` |

### Company — `/api/company`
| Method | Route | Purpose |
|---|---|---|
| GET | `/dashboard` | Funnel, top jobs, recent applicants, interviews |
| GET | `/stats` | Counters |
| GET | `/jobs` | My postings + applicant counts (`?status=&page=`) |
| POST | `/jobs` | Create job (**approved only**) |
| PUT | `/jobs/:id` | Edit job |
| DELETE | `/jobs/:id` | Soft-remove |
| GET | `/jobs/:id/applicants` | Applicants grouped by status |
| PATCH | `/applications/:id` | Status update |
| PATCH | `/applications/bulk` | `{ ids: [], status }` |
| GET | `/jobs/:id/assessment` | Read the screening test (with answers) |
| PUT | `/jobs/:id/assessment` | Create / update the screening test |
| DELETE | `/jobs/:id/assessment` | Remove the test and its attempts |
| GET | `/assessments/:id/results` | Attempts, scores, pass rate |
| GET | `/interviews` | Booked interviews (`?from=&to=`) |
| GET | `/meeting-providers` | Which providers are configured on this server |
| PATCH | `/applications/:id/interview` | Schedule / reschedule (`mode`, `provider`, `scheduledAt`, `meetingLink`, …) |
| DELETE | `/applications/:id/interview` | Cancel the interview |

### Admin — `/api/admin`
| Method | Route | Purpose |
|---|---|---|
| GET | `/dashboard` | Everything for the overview screen |
| GET | `/stats` | Counters + funnel |
| GET | `/companies` | `?status=pending&q=&page=` |
| GET | `/companies/:id` | Company detail (jobs, funnel, applicants) |
| PATCH | `/companies/:id/approval` | `{ status: approved \| rejected \| revoked \| pending }` |
| GET | `/students` | `?q=&branch=&placed=&minCgpa=&page=` |
| PATCH | `/users/:id/active` | Block / unblock |
| DELETE | `/users/:id` | Delete + cascade |
| GET | `/applications` | `?status=&company=&job=&page=` |
| GET | `/jobs` | `?status=&company=` |
| GET | `/activity` | `?action=&role=&page=` |
| GET | `/reports/branch-wise` | Branch report |
| GET | `/reports/company-wise` | Company report |
| GET | `/reports/placed.csv` | CSV export |

### Public — `/api/public` (no auth)
| Method | Route | Purpose |
|---|---|---|
| GET | `/overview` | Counts, placement wall, branch rates, top companies |
| GET | `/jobs` | A few live openings for the landing page |

### Messages — `/api/messages` (student or company)
| Method | Route | Purpose |
|---|---|---|
| GET | `/threads` | Conversation list with unread counts |
| GET | `/unread` | Total unread messages |
| GET | `/application/:id` | One thread (marks read) |
| POST | `/application/:id` | Send `{ body }` |

### Notifications — `/api/notifications`
| Method | Route | Purpose |
|---|---|---|
| GET | `/` | `?unread=true&page=` |
| GET | `/count` | Unread badge count |
| PATCH | `/:id/read` | Mark one read |
| PATCH | `/read-all` | Mark all read |
| DELETE | `/:id` | Remove |

---

## 5. How screening tests work

1. A company attaches an assessment to a job (`PUT /company/jobs/:id/assessment`). That flips
   `job.assessmentRequired = true`.
2. The student opens the job card, sees the test details and presses **Take screening test**.
   The server creates a single attempt with `expiresAt = now + durationMinutes`.
3. Questions are sent **without** `correctIndex` — answers never reach the browser.
4. On submit the server grades the attempt, stores score/percentage and sets `passed`
   against the job's pass mark. Late submissions (past expiry + 60s grace) are marked
   `expired` and cannot pass.
5. `POST /student/jobs/:id/apply` refuses the application unless a **passed** attempt exists,
   and the job list shows the reason inline.

## 6. How video interviews work

The interview form asks for a provider. Three paths:

| Provider | What happens |
|---|---|
| **Google Meet** | Server exchanges `GOOGLE_REFRESH_TOKEN` for an access token, creates a Calendar event with `conferenceData.createRequest` (`hangoutsMeet`) and stores the returned `hangoutLink`. |
| **Zoom** | Server gets a Server-to-Server OAuth token, calls `POST /v2/users/me/meetings` (type 2, scheduled, Asia/Kolkata) and stores `join_url` + passcode. |
| **Jitsi** | Fallback: a public room `https://meet.jit.si/placement-portal-…` is generated locally, no credentials needed. |
| **Paste a link** | Anything you already created (Meet, Zoom, Teams) — the provider is detected from the URL. |

If a provider's credentials are missing, the API answers **400** with a clear message and the
UI tells the company to paste a link instead. Rescheduling or cancelling deletes the previous
Zoom meeting / Calendar event when it was created through the API.

`GET /api/company/meeting-providers` returns which providers this deployment can create
meetings with, so the UI only offers working options.

### Setting up Google Meet

1. Google Cloud Console → create a project → enable **Google Calendar API**.
2. OAuth consent screen → add scope `https://www.googleapis.com/auth/calendar.events`.
3. Create **OAuth client ID** (Web application) → note client id and secret.
4. Authorise once with that client (Postman / OAuth playground) for the scope above and keep
   the **refresh token**.
5. Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` in `backend/.env`
   (optionally `GOOGLE_CALENDAR_ID`, default `primary`) and set `MEETING_PROVIDER=google_meet`.

### Setting up Zoom

1. Zoom App Marketplace → **Build App** → **Server-to-Server OAuth**.
2. Copy **Account ID**, **Client ID**, **Client Secret**.
3. Add scopes `meeting:write:admin` (and `meeting:delete:admin` for cancellation).
4. Put them in `backend/.env` as `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`
   and set `MEETING_PROVIDER=zoom`.

Both integrations call out to the internet from the API server, so the host needs outbound
HTTPS to `oauth2.googleapis.com`, `www.googleapis.com`, `zoom.us` and `api.zoom.us`.

## 7. How eligibility works

`backend/utils/eligibility.js` is the single source of truth, called twice: when jobs are
listed (to disable Apply and explain why) and when an application is submitted (so a tampered
client cannot bypass it).

Eligible when **all** hold:
- roll number, branch and resume exist in the profile;
- `CGPA >= job.minCGPA`;
- `active backlogs <= job.maxBacklogs`;
- branch is in `job.eligibleBranches` (empty list = all branches);
- deadline is in the future and the job is `open`.

---

## 8. Security model

- bcrypt hashing in a `pre('save')` hook; password field is `select: false`.
- `protect` (JWT + live user lookup) then `authorize(...roles)` on every protected route.
- `requireApprovedCompany` blocks pending/rejected/revoked companies server-side.
- Deactivated accounts are rejected in middleware, so old tokens stop working.
- Helmet headers, CORS allow-list, gzip compression, per-IP rate limits on auth and API.
- Resumes validated by MIME **and** extension, renamed on disk, size-capped, served with
  `cross-origin-resource-policy: cross-origin` so the frontend host can open them.
- Every sensitive action writes an audit row (actor, action, entity, IP).

---

## 9. Interface and UX

The frontend is a small design system, not a pile of pages.

- **Light / dark theme** — one click in the top bar (or the OS preference), remembered in
  `localStorage`. Charts, tables and badges all re-colour because colours come from CSS
  variables.
- **App shell** — collapsible sidebar (icon-only rail, `⌘/Ctrl + B` or the top-bar toggle,
  remembered per browser) with active-state indicator and pending-approval badge,
  sticky top bar with page title + subtitle, notification bell with unread count and a
  slide-in notification drawer.
- **Feedback** — skeleton loaders instead of "Loading…" text, inline button spinners,
  toast messages with icons, and styled confirm dialogs (no browser `alert`/`confirm`).
- **Dense, scannable data** — sticky table headers, tabular numerals, status badges with
  dots, chips for eligibility rules, progress bars for rates, hover states on every row.
- **Charts without dependencies** — line, bar, donut and sparkline are hand-written SVG, so
  the app works offline and stays tiny.
- **Mobile** — sidebar becomes a drawer behind a hamburger, grids collapse, tables scroll
  horizontally, modals go full-height.
- **Accessibility** — visible focus rings, `aria-label`s on icon buttons, `role="status"` on
  toasts, keyboard `Esc` closes drawers/modals, reduced-motion support, and a print
  stylesheet that drops the chrome and prints the data.
- **Forms** — password reveal on the sign-in page, inline validation on blur, required-field
  hints and help text under every rule field.
- **Delight** — animated landing page (gradient blobs, count-up stats, reveal-on-scroll),
  confetti when an offer lands, gradient avatars, hover lift on cards.
- **Command palette** — `Ctrl/⌘ + K` jumps between pages from anywhere.
- **First-run tour** — a four-step spotlight walks a new user through the workspace once.

Design tokens live at the top of `frontend/css/style.css`; change `--brand` and the whole app
follows.

**Visual language** — a warm, editorial look: paper-toned background, deep forest sidebar,
teal/emerald accent with an amber highlight, serif display type on the landing page and
crisp sans-serif everywhere in the app. Both light and dark themes share the same tokens, so
switching themes re-colours charts, badges and tables without touching a component.

## 10. Out of scope (documented future work)

- Email / SMS delivery of notifications (in-app notifications are implemented).
- Resume parsing and skill-based recommendations.
- Outlook / Teams calendar invites (Google Meet events are created on the configured Google
  Calendar; Outlook sync is not implemented).
- Proctoring / webcam monitoring for the screening tests.
- Alumni module; PDF/Excel report exports (CSV export is included).
- Cloud deployment and a mobile app.

---

## 11. Troubleshooting

| Symptom | Fix |
|---|---|
| `blocked by CORS policy` in console | Add the frontend origin to `CORS_ORIGIN`, restart the API. |
| `Failed to fetch` on login | API down, or wrong `API_BASE_URL` in `frontend/js/config.js`. |
| `MongoDB connection failed` | Start MongoDB or fix `MONGO_URI`. |
| Company cannot post a job | Admin must approve it (Companies → Approve). |
| Student cannot apply | Read the reason chips on the job card (profile, CGPA, backlogs, branch, resume, deadline). |
| Resume opens blank | Check `API_BASE_URL`; PDFs are served by the API. |
| `429 Too many requests` | Rate limit hit — wait, or raise `AUTH_RATE_LIMIT` / `API_RATE_LIMIT`. |
| Apply button locked | The job needs a passed screening test — take it from the job card. |
| Screening test says "already attempted" | One attempt per test by design; the score is final. |
| "Google Meet is not configured" | Add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN`, or paste a link. |
| "Zoom is not configured" | Add `ZOOM_ACCOUNT_ID` / `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET`, or paste a link. |
| Zoom error `Invalid access token` | Check the app is **Server-to-Server OAuth** and the scopes `meeting:write:admin`, `meeting:delete:admin`. |
| Google error `invalid_grant` | The refresh token was revoked or belongs to a different client — re-authorise. |
