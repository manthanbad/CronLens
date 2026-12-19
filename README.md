# CronLens

CronLens is a MERN observability workspace for developers and small teams. CronPilot schedules HTTP jobs and records every attempt. LogLens collects service events and lets you search them or follow them live. A failed job takes you directly to its logs.

## Features and functionality

- JWT sessions, project membership with owner/member/viewer roles, and revocable API keys.
- Timezone-aware schedules with live cron previews, manual runs, pause and resume, duplication, bounded responses, and exponential retries.
- Project-scoped single and batch ingestion, text search, metadata filters, virtualized live tail, and log volume charts.
- Structured job logs, consecutive-failure alerts, rolling error-rate alerts, notifications, and an acknowledge/resolve workflow.
- Dashboard metrics, a live schedule, service health, seeded history, and an owner-controlled traffic simulator.

## Technologies used

React, Vite, React Router, Axios, TanStack Query, Tailwind CSS, Framer Motion, Recharts, lucide-react, react-window, cronstrue, and cron-parser. Express, Node.js ES modules, MongoDB, Mongoose, Socket.IO, Zod, bcrypt, JWT, Helmet, CORS, express-rate-limit, and express-mongo-sanitize. Jest, Supertest, mongodb-memory-server, ESLint, Prettier, nodemon, dotenv, and npm workspaces.

The scheduler uses process-local timers with cron-parser. The same parser computes the server’s next run and the browser’s schedule preview.

## Application architecture

### System diagram

```mermaid
flowchart LR
    Browser["React workspace"] <-->|REST + Socket.IO| API["Express API"]
    Producer["Service or simulator"] -->|Ingestion API| API
    API --> Scheduler["Single-instance scheduler"]
    Scheduler --> Runner["HTTP runner"]
    Runner --> Targets["HTTP target"]
    API --> DB[("MongoDB")]
    Runner --> DB
    DB --> Detector["Error-rate detector"]
    Detector --> API
```

### Schedule to alert

```mermaid
flowchart LR
    Schedule["Schedule or Run now"] --> Attempt["Create and execute JobRun"]
    Attempt -->|Failed and retries available| Backoff["Exponential backoff"]
    Backoff --> Attempt
    Attempt -->|Start, retry, result| Logs["Structured LogEntries"]
    Attempt -->|Final outcome| Failure["Consecutive failure rule"]
    Logs --> Spike["Rolling error-rate rule"]
    Failure --> Alert["Alert and per-user notifications"]
    Spike --> Alert
    Alert --> Browser["Project room and alerts center"]
    Logs -->|Batched events| Browser
```

### Collections

```mermaid
erDiagram
    USER ||--o{ PROJECT : owns
    USER }o--o{ PROJECT : joins
    USER ||--o{ SESSION : authenticates
    PROJECT ||--o{ API_KEY : authorizes
    PROJECT ||--o{ JOB : schedules
    JOB ||--o{ JOB_RUN : executes
    PROJECT ||--o{ JOB_RUN : scopes
    PROJECT ||--o{ LOG_ENTRY : scopes
    JOB_RUN o|--o{ LOG_ENTRY : produces
    PROJECT ||--o{ ALERT_RULE : configures
    ALERT_RULE ||--o{ ALERT : raises
    JOB_RUN o|--o{ ALERT : references
    ALERT ||--o{ NOTIFICATION : delivers
    USER ||--o{ NOTIFICATION : receives
```

### How MongoDB works here

Express connects through Mongoose using `server/.env` and the `MONGO_URI` variable. With `mongodb://127.0.0.1:27017/cronlens`, MongoDB listens locally on port 27017 and `cronlens` is the database name. With Atlas, use its `mongodb+srv://` connection string and specify the database name after the hostname. The React client communicates with Express and never receives the MongoDB connection string.

- **Access** lives in `users`, `projects`, `sessions`, and `apikeys`. Users store bcrypt password hashes. Projects store owner and member ObjectIds. Sessions store a hash of the rotating refresh token. API keys store only a hash and a display prefix. Express checks access before building project-scoped queries.
- **CronPilot** stores definitions and upcoming execution times in `jobs`. On startup it reads active definitions and registers one timer per job. Every attempt gets a `jobruns` document. Retries share an execution ID, and the final attempt supplies the job’s outcome.
- **LogLens** stores incoming application events and runner events in `logentries`. Runner entries carry both job and run ObjectIds, so opening a failed run’s logs is a filtered query. Compound indexes cover project and time, level and time, service and time, and job/run links. MongoDB’s text index searches message terms. The cursor combines timestamp and document ID to handle timestamp ties.
- **Alerts** live in `alertrules`, `alerts`, and `notifications`. Aggregations calculate recent metrics and error rates from persisted documents. A unique alert fingerprint prevents duplicate alerts for one incident. Each recipient has an independent read timestamp.
- **Retention** is configured by `LOG_RETENTION_DAYS`, which defaults to 14. The time-to-live index on `logentries.timestamp` is applied by MongoDB in the background. Older events may remain visible briefly after expiry. If the configured duration changes, startup updates the named TTL index using `collMod`. The database user needs permission for that operation. Session expiry has its own TTL index. Jobs and run history are retained independently. [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

To inspect a running database in Compass, use the same URI as the API. With `mongosh`, start with `use cronlens` and run `show collections`, `db.jobs.find({}, {name: 1, nextRunAt: 1})`, or `db.logentries.getIndexes()`. Automated tests start isolated MongoDB instances and leave the application database alone.

### Repository layout

```text
client/src/
  components/    UI, layout, charts, jobs, and logs
  context/       Authentication and selected project
  hooks/         Queries, sockets, live tail, and display state
  pages/         Application routes
  services/      HTTP client and session handling
  lib/, styles/  Formatting, animation, and design tokens
server/src/
  config/        Environment, connection, and index setup
  routes/        Request routing, guards, and validation
  controllers/   HTTP request and response handling
  services/      Business logic and project-scoped database access
  middleware/    Authentication, security, limits, and errors
  models/        Mongoose schemas and indexes
  validators/    Zod schemas
  scheduler/     Persistent schedule registration and timer lifecycle
  sockets/       Authenticated project rooms
  seed/          Repeatable demo data
  simulator/     Shared traffic generator, API controls, and CLI
  utils/         HTTP errors and response helpers
server/tests/    Jest and Supertest integration tests
docs/            Testing notes, bug log, and screenshots
```

## Setup and installation

1. Install Node.js 22.12 or later, npm, and MongoDB Community 7+ (or use Atlas). The patched database and router dependencies require a newer runtime than Node 18.
2. Install packages from the repository root.

   ```bash
   npm install
   ```

3. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Fill in `MONGO_URI`, and generate distinct values for `JWT_SECRET` and `JWT_REFRESH_SECRET` by running the command below twice. `JOB_HEADER_SECRET` is a separate optional secret for encrypting sensitive job headers. Configure it on a persistent deployment so auth-secret rotation leaves existing job headers readable.

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. Start MongoDB. For local seed jobs only, set `ALLOW_PRIVATE_TARGETS=true` and `PUBLIC_API_URL=http://localhost:4000` in `server/.env`. Production rejects the private-target flag. For non-default local ports, set `PORT`, `CLIENT_URL`, `PUBLIC_API_URL`, and the corresponding client URLs or Vite proxy values together.

## Run the application

```bash
npm run seed
npm run dev
```

Open [the development app](http://localhost:5173). The [API health endpoint](http://localhost:4000/api/health) answers when MongoDB is connected. Seed before starting the scheduler, or restart the server after seeding so the sample jobs register.

For a local single-origin build, omit the client API/socket URL overrides when building, then run:

```bash
npm run build
npm start
```

Express serves the built app on the API port when `client/dist` exists. Set `PUBLIC_API_URL` and `CLIENT_URL` to that origin when using the single-origin build. Set `NODE_ENV=production` for hosted HTTPS and keep it at `development` for the local HTTP demo.

Demo credentials are public sample data.

| Role   | Email                  | Password             |
| ------ | ---------------------- | -------------------- |
| Owner  | `owner@cronlens.test`  | `CronLens-demo-2026` |
| Viewer | `viewer@cronlens.test` | `CronLens-demo-2026` |

The seed adds six jobs, roughly seven days of history, around 4,200 external service logs, linked job logs, and sample alerts. It prints a new key once. Create another key in **Settings → API keys** if you need a copy later.

Use **Start demo traffic** on the dashboard, then **Stop demo traffic** to end the session. For the CLI, export `SIMULATOR_API_KEY` or set it in the ignored `server/.env`, then run `npm run simulate`. The CLI uses the API endpoint in `SIMULATOR_API_URL` or the public API URL. Press Ctrl+C to stop.

Send a log with curl. This example uses Bash syntax. On PowerShell, use `curl.exe` and `$env:CRONLENS_API_KEY`.

```bash
curl http://localhost:4000/api/ingest \
  -H "x-api-key: $CRONLENS_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"service":"api-gateway","level":"info","message":"Deployment finished","meta":{"version":"1.4.2"}}'
```

Batch requests use `{"entries":[...]}` with up to 500 entries. A request accepts at most 256 KB of JSON. A message accepts up to 4,096 characters and metadata up to 8 KB. Ingestion is limited to 120 requests per minute per client IP.

## API reference

All API routes use `/api`. In project-scoped rows, **P** means `/projects/:projectId`. Responses use `{ success: true, data, meta? }` or `{ success: false, message, errors? }`.

| Method           | Route                                                          | Auth                                              | Description                                       |
| ---------------- | -------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| GET              | `/health`                                                      | Public                                            | Database-backed readiness                         |
| POST             | `/auth/register`, `/auth/login`                                | Public                                            | Start a session and set the refresh cookie        |
| POST             | `/auth/refresh`, `/auth/logout`                                | Refresh cookie                                    | Rotate or revoke the refresh session              |
| GET              | `/auth/me`                                                     | Bearer                                            | Get the current user                              |
| GET, POST        | `/projects`                                                    | Bearer                                            | List accessible projects or create one            |
| GET              | `P`, `P/members`                                               | Project member                                    | Get project details or members                    |
| POST             | `P/members`                                                    | Owner                                             | Add an existing user by email                     |
| GET, POST        | `P/keys`                                                       | Owner                                             | List keys or create a key and reveal it once      |
| DELETE           | `P/keys/:keyId`                                                | Owner                                             | Revoke a key                                      |
| GET, POST        | `P/jobs`                                                       | Member or viewer reads, writer creates            | List or create jobs                               |
| GET, PUT, DELETE | `P/jobs/:jobId`                                                | Project reads, writer changes                     | Read, replace, or delete a job                    |
| PATCH            | `P/jobs/:jobId/status`                                         | Writer                                            | Pause or resume a job                             |
| POST             | `P/jobs/:jobId/run`, `P/jobs/:jobId/duplicate`                 | Writer                                            | Queue an execution or create a paused copy        |
| GET              | `P/jobs/:jobId/runs`                                           | Project member                                    | Query history by status, date, and cursor         |
| GET              | `P/jobs/:jobId/metrics`, `P/runs/:runId`                       | Project member                                    | Get job metrics or an execution attempt           |
| POST             | `/ingest`, `/ingest/batch`                                     | `x-api-key`                                       | Store a single event or a batch                   |
| GET              | `P/logs`, `P/logs/stats`, `P/logs/:logId`                      | Project member                                    | Search, aggregate, or inspect logs                |
| GET              | `P/alerts`, `P/alerts/:alertId`                                | Project member                                    | List or read alerts                               |
| PATCH            | `P/alerts/:alertId`                                            | Writer                                            | Acknowledge or resolve an alert                   |
| GET              | `P/alert-rules`, `P/retention`                                 | Project member                                    | Read project rules or the server retention period |
| PUT              | `P/alert-rules/:type`                                          | Owner                                             | Update an alert rule                              |
| GET              | `P/notifications`                                              | Project member                                    | Read the user’s notifications and unread count    |
| PATCH            | `P/notifications/read`, `P/notifications/:notificationId/read` | Project member                                    | Mark notifications as read                        |
| GET              | `P/dashboard`, `P/simulator`                                   | Project member for dashboard, owner for simulator | Read dashboard or demo traffic status             |
| POST             | `P/simulator/start`, `P/simulator/stop`                        | Owner                                             | Start or stop demo traffic                        |
| GET              | `/demo/ok`, `/demo/flaky`, `/demo/slow`, `/demo/fail`          | Public                                            | Exercise job outcomes with built-in HTTP targets  |
| POST             | `/demo/ok`                                                     | Public                                            | Exercise a JSON HTTP target                       |

A writer is the project owner or a member with the member role. Alert rule settings use a whole-number failure threshold, or an error-rate multiplier above 1. The detector compares the current window with the four preceding windows, uses a 1% floor for the baseline, and requires at least three error/fatal entries.

Socket.IO uses the access JWT and project ID in the handshake. The authenticated room receives `log:new` (arrays), `run:update`, `job:update`, `alert:new`, `alert:update`, and `stats:update`.

## Screenshots and demo

![Dashboard](docs/screenshots/dashboard.png)

![Job details](docs/screenshots/job-detail.png)

![Log explorer](docs/screenshots/logs.png)

Demo GIF or video link — **pending upload**.

## Live demo

| Item             | Value                                                             |
| ---------------- | ----------------------------------------------------------------- |
| Frontend URL     | Pending deployment                                                |
| Backend URL      | Pending deployment                                                |
| Demo video URL   | Pending recording                                                 |
| Demo credentials | Use the seeded owner and viewer accounts above for the local demo |

### Deploy

1. Create an Atlas database user with access to the CronLens database, allow the server’s outbound address, and set the driver URI with the database name in `MONGO_URI`. [Atlas connection setup](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
2. Import [render.yaml](render.yaml) as a Render Blueprint. It builds the React app, serves it from Express, runs one scheduler instance, and checks `/api/health`. Set `CLIENT_URL` and `PUBLIC_API_URL` to the service’s HTTPS origin. On Railway, use `npm ci --include=dev && npm run build` as the build command, `npm start` as the start command, and the same env and health settings. [Render Blueprint reference](https://render.com/docs/blueprint-spec)
3. For a separate Vercel frontend, import the repository root. [vercel.json](vercel.json) sets the build output and SPA fallback. Set `VITE_API_URL=https://<api-host>/api` and `VITE_SOCKET_URL=https://<api-host>`. Set the backend’s `CLIENT_URL` to the frontend origin. Prefer the same site for cookies, such as custom subdomains under one root domain. A cross-site setup requires `COOKIE_SAME_SITE=none` and browsers that accept the refresh cookie. [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json)

Use a dedicated demo database if you choose to enable production seeding with `SEED_DEMO_IN_PRODUCTION=true`. The demo password is public and unsuitable for a real workspace.

## Testing

```bash
npm test
npm run lint
npm run build
npm test -w server -- --coverage --collectCoverageFrom="src/**/*.js"
```

The integration suites exercise authentication, role guards, real database writes, scheduling, HTTP execution, target checks, project socket updates, ingestion, cursor pagination, alert rules, and dashboard simulation. The final run passed 18 tests across six suites with 75.16% statement and 79.04% line coverage across server source. See [Testing checklist](docs/TESTING.md) and [Bug log](docs/BUGS.md).

## Known limitations and future improvements

- Jobs support HTTP and HTTPS targets. Redirect responses are recorded as failures. Jobs skipped during downtime are not replayed. An interrupted request can leave side effects at the destination.
- Scheduling, the simulator, rate limiting, and Socket.IO rooms are process-local. Run one server instance. A distributed lease, shared queue, and Socket.IO adapter are the next steps for scaling.
- Target checks reject special-purpose addresses, verify resolved addresses before connecting, pin the chosen address, and disable redirects. Public endpoints and surrounding network routing can still reach infrastructure with its own permissions. Deploy strict outbound network policies for environments where tenants control targets. Target responses can contain application data, so keep credentials out of response bodies. [OWASP SSRF prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- Retention is global and log charts aggregate at most 30 days. Batch, request, message, response, and metadata size limits apply. MongoDB text search matches indexed terms, and metadata filters match top-level scalar values.
- Project roles provide application-level scoping. The app has no billing or dedicated per-tenant databases.
- Optional webhook delivery, command palette, light theme, CSV export, Docker/Compose, GitHub Actions, and frontend component tests are outside this release.

## AI Development Experience

**TODO — complete this section manually.**

### How I used Code0

#### Activity 1

- Task
- How Code0 helped
- What I independently verified
- Final outcome

#### Activity 2

- Task
- How Code0 helped
- What I independently verified
- Final outcome

#### Activity 3

- Task
- How Code0 helped
- What I independently verified
- Final outcome

#### Activity 4

- Task
- How Code0 helped
- What I independently verified
- Final outcome

#### Activity 5

- Task
- How Code0 helped
- What I independently verified
- Final outcome

Transparency note. Parts of this project were scaffolded with ChatGPT Codex.
