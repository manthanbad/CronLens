# Testing CronLens

## Automated checks

Run from the repository root.

```bash
npm install
npm test
npm run lint
npm run build
npm test -w server -- --coverage --collectCoverageFrom="src/**/*.js"
```

Jest starts a separate MongoDB server for each integration suite. The first run downloads the test binary into the ignored `.mongodb` directory. Windows uses MongoDB 8.0.12 by default. Set `MONGOMS_SYSTEM_BINARY` to an installed compatible `mongod` executable to use it directly. Tests do not read the application’s `MONGO_URI`.

| Suite     | Verifies                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth      | Registration, duplicate email, bcrypt storage, login, cookie rotation, logout, role guards, API key hashing and revocation                                          |
| Jobs      | Timezone and cron validation, timer registration, pause/delete/resume, overlaps, retries, timeout, restart recovery, actual capped HTTP reads and redirect behavior |
| Real-time | Authorized socket joins, run transition events, project-scoped history, and job metrics                                                                             |
| Logs      | Single and batch ingestion, payload limits, key status and last use, rate limiting, MongoDB filters, cursor ties, chart aggregation, and TTL setup                  |
| Alerts    | Rate baselines, deduplication, notification reads, consecutive final failures, linked runner logs, and acknowledge/resolve guards                                   |
| Dashboard | Owner-only simulator, persisted traffic, computed counts, and stopping traffic                                                                                      |

## Manual checklist

Start MongoDB, run `npm run seed` and `npm run dev`, and open the app. Enable local demo HTTP targets as described in the README.

- [ ] Register a new user. Refresh the page to verify session restore. Sign out and sign back in.
- [ ] Create a project and use the project switcher. Add an existing account by email as a viewer. Sign in as that viewer and verify write controls are absent. Verify a different account cannot open the project.
- [ ] In Settings, create and copy an API key. Reload and confirm the list shows its prefix. Revoke it after using it for ingestion, then confirm a new ingest request returns HTTP 401.
- [ ] Create a job using `GET http://localhost:4000/api/demo/ok`. Choose a cron preset, confirm the human-readable preview and the five next occurrences, change the timezone, and verify a malformed cron is rejected.
- [ ] Run the job now. Watch the status update, open the attempt, and verify the response. Filter run history by date and status. Open the timeline, heatmap, and related logs tab.
- [ ] Change the target to `/api/demo/fail` with two retries. Confirm attempts 1–3 and increasing delays. Try a second run during execution and confirm CronLens rejects it. Use `/api/demo/slow` with a timeout below three seconds to exercise timeout handling.
- [ ] Pause a job and verify its next run clears. Resume it and verify a new next run. Duplicate it and verify the copy starts paused. Delete the copy.
- [ ] Ingest one event with the README curl example. Send a batch to `/api/ingest/batch` using `{"entries":[...]}`. Inspect metadata and confirm the API key shows a last-used timestamp.
- [ ] In Logs, filter across multiple levels, set the service and date range, search a message term, and filter `version:1.4.2`. Copy the link and reopen it. Load older entries and use the volume chart brush.
- [ ] Start demo traffic on Overview. Watch new entries arrive in Logs. Pause the tail until the new-logs pill appears, then resume. Open a log drawer, copy metadata, and stop traffic.
- [ ] From a failed run, select **View logs** and confirm the results are scoped to the run. Open a job-generated log and follow the link back to the attempt.
- [ ] With the job failure rule enabled, finish two consecutive failed executions. Confirm one alert and a bell notification. Acknowledge and resolve the alert. Mark a notification read and verify the unread count.
- [ ] To exercise the error spike rule, use a quiet project with an API key. Send a batch of at least 20 info logs with timestamps 10 minutes in the past, then at least five current error/fatal logs. With the default five-minute rule, wait for the detector’s next 20-second check. Confirm a spike alert and a marker in the log volume chart.
- [ ] At 360px, 768px, 1024px, and 1440px, open Overview, Jobs, a job detail page, Logs, Alerts, and Settings. Check for horizontal overflow. On mobile, use quick navigation, the side drawer, stacked tables, and the log filter sheet.
- [ ] Tab to the log filter sheet trigger, open the sheet, and dismiss it with Escape. Confirm focus returns to the trigger. Enable reduced motion and confirm essential state changes stay visible without animation.

## Verification performed

Chromium exercised seeded sign-in, project creation, key reveal, cron preview, a real demo HTTP run, Socket.IO updates, simulator controls, tail pause/resume, run-to-log links, alert actions, and six workspace layouts at all four specified widths. The accessibility scan covered six desktop routes and the mobile filter sheet using automated WCAG 2.1 A/AA rules. Keyboard dismissal and focus return were checked separately.
