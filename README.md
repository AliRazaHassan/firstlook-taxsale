# FirstLook — Tax-sale Bid Discipline OS

**Positioning (from market research):**  
PropStream (~$99) = general data + outreach.  
FastLien (~$49) = sale list aggregation.  
**Gap:** auction-day decision + max-bid discipline on the *official* county list.

FirstLook fills that gap.

Live: https://firstlook-taxsale.onrender.com

## Why this sells

#1 money leak in tax deeds = **overbidding under adrenaline**.  
Investors also waste 10–20 hours/county cleaning junk parcels.  
FirstLook automates: rank → walk-away max bid → county rules → diligence checklist → bid sheet.

## Phases

| Phase | Problem killed | Status |
|-------|----------------|--------|
| 1 | Whole list feels urgent | Live |
| 2 | Scores ≠ how you buy | Live |
| 3 | Overbid / weak diligence | Live (rules + checklist + bid sheet + valuation confidence) |
| 4 | Miss next county posting | Persistence-ready; alert worker/adapters pending |

## App features

- Demo + live CSV research (≤100)
- Buy box + max-bid settings (localStorage)
- Impact: % noise cut / hours saved
- County rule packs (GA Clayton, FL/TX patterns)
- Pre-bid diligence checklist
- Overbid guard
- Auction **bid sheet** export
- **Auction Day** mode: type the bid called in the room and get GO / CAUTION / STOP against your walk-away price (the lower of the max bid and your remaining budget); record each lot as won, lost, withdrawn or skipped; wins over max bid are flagged; results export to CSV and the session is saved in the browser
- **County list import**: upload the county's own CSV, TSV or TXT (title lines above the header are skipped, any delimiter) and review a column mapping before research; county/state can be set for the whole list; "$1,234.56" amounts and tax-year ranges are normalized; rows with no parcel, duplicates, bad amounts or no address are set aside with the line number and reason; mappings are remembered per column layout; lists over 100 rows are researched in batches of 100
- **Parcel risk flags**: every parcel is checked for problems that make it worthless or unbuyable, read from the list wording, owner name, value, geocode and tract data: common areas, easements and drainage land, slivers, possible landlocked lots, partial interests, mobile homes, government, association, utility and religious owners, estates, lenders, one owner with many parcels, bids above value, values far off the neighborhood, unverified locations and thin buyer pools. Each flag says skip, verify or note, with the evidence and the next step; parcels flagged skip are left out of Look first and the bid sheet. Liens, access, condition, flood zone and environmental risk are always listed as not checked, with links
- CSV template download
- **County Watch**: register a county and confirm from your inbox; once a day FirstLook reads the official tax sale pages of Fulton GA, Harris TX, Maricopa AZ, Cook IL and Wayne MI and emails confirmed watchers when a new list file or sale date appears. Other counties are saved and only registered until they are added (see County Watch below)
- Research-session persistence API
- Fail-safe jurisdiction rules: unknown counties never inherit another state's rule pack
- Evidence-aware valuation confidence (ACS tract data is not treated as property comps)
- Per-parcel evidence for the max bid: apply a comp ARV and an itemized rehab from the workspaces; every max bid is marked **provisional** until both come from your evidence and the county's redemption terms are loaded
- Sold-comps import: in Comps & ARV, load a Redfin "Download all" sold export or an MLS CSV. Columns are detected automatically; each sale gets its distance from the parcel (when both have coordinates), age and size difference, and the closest recent similar sales are ticked (filters: months, miles, size band). Chosen comps fill the comps table with their sold date and source file; a comp without a measured distance keeps the ARV at low confidence. The file is read in the browser only.
- Redemption-aware max bid: it assumes the owner does not redeem, so it carries the county's redemption period and time to clear title (statewide packs for 18 states: GA with a Clayton pack, FL, TX, AL, AZ, CA, CO, IL, IN, IA, MD, MI, NJ, NC, OH, PA, SC, TN; see `lib/engine/countyRules.ts` and `lib/engine/statePacks.ts`). Each pack cites its statutes and records when and how it was checked and what is still uncertain; none is attorney-reviewed yet. In tax lien states the max bid is the foreclose case and the interest rate shown is the legal maximum; the first-year redemption premium is shown as the other outcome. These figures are planning assumptions from the cited statutes and must be verified
- **Holdings**: after the sale, add won lots from Auction Day (or by hand) and follow each parcel to a redemption payoff or a clear title: redemption end date, what a redemption pays today, planned clear-title date, the next step (barment notice, quiet title) with overdue and due-soon warnings, notes, realized gain and CSV export. Kept in the browser
- **Notifications**: a bell in the top bar lists what is due, worked out in the browser from data already there: overdue and due-soon Holdings deadlines, the loaded sale's countdown (from 45 days out), a missing auction budget inside two weeks, parcels marked skip, look-first parcels to verify and provisional max bids. Each item opens the right screen (and filter); read state is remembered. Optional browser alerts for urgent and due-soon items work while the app is open in a tab. With a database and a mail provider, the same urgent and due-soon items can also be emailed once a day (see Email alerts below)
- Lists from any county: assessor links and geocoding no longer fall back to Clayton; counties without a known assessor site get a parcel search link

## Run

```bash
npm install
npm run dev
```

## Production configuration

Set `DATABASE_URL` to a PostgreSQL database (Render Postgres or compatible). The app creates its minimal watch/session tables on first use. County-watch registration is persisted only when the database is configured; County Watch emails also need the email settings below.

### County Watch

1. In the Watch tab the user enters an email, county and state. The watch is saved as pending and a confirmation link is emailed (at most one every 10 minutes per watch; at most 20 counties per email). Nothing else is sent until the link is opened. The Watch tab says plainly which counties are checked and that any other county is only registered for now.
2. Once a day, `POST /api/monitor/run` (same workflow and cron secret as email alerts) reads each covered county's official page (`lib/watch/counties.ts`), finds list files (PDF, CSV, Excel) and sale dates written next to "sale" or "auction", and compares them with the last check. The first successful read is the baseline; after that, new links or new upcoming sale dates are emailed to the county's confirmed watchers, with the county page link and an unsubscribe link (`List-Unsubscribe` headers too).
3. The run's JSON reports each county as `baseline`, `no-change`, `news` or `failed`; counties failing 3 or more days running are listed under `failing` and their page URL needs checking. The Watch tab shows "page not readable lately" for them.

Adding a county: add an entry to `WATCH_COUNTIES` with the county's own tax sale page (and a `listLinkPattern` if its list is a web page rather than a file), then add a fixture check in `scripts/qa.ts`. Watches already saved for that county are linked on the next run.

The worker reads public pages only and does not parse parcel rows: the email says a list was posted, and the user imports it in FirstLook. A daily check can miss a change, and the emails say so.

### Email alerts

Deadline emails (the bell's urgent and due-soon items) work like this:

1. In the bell, the user enters an email. The browser gets a sync token; a confirmation link goes to the address. Nothing else is emailed until that link is opened.
2. While set up, the browser sends the server what the notifications need: Holdings, and per list row only the sale date, look-first flag, max-bid status and risk verdict. No owner names or notes from the list.
3. Once a day, `POST /api/alerts/run` (called by `.github/workflows/alerts.yml`) emails each confirmed user one digest of urgent and due-soon items not emailed before, at most once every 20 hours. Every email has an unsubscribe link and one-click `List-Unsubscribe` headers. "Stop and delete" in the bell removes the subscription and its data. Unconfirmed sign-ups are deleted after 7 days.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | any of it | Without it the email form is hidden. |
| `ALERTS_CRON_SECRET` | the daily job | Long random string. Also set it as a GitHub repository secret, with `ALERTS_URL` (the site's address). Signs unsubscribe links unless `ALERTS_SIGNING_SECRET` is set. |
| `APP_URL` | real sending | The site's public address, used in email links. |
| `RESEND_API_KEY`, `ALERTS_FROM` | real sending | Resend key and a sender on a domain verified in Resend, e.g. `FirstLook <alerts@yourdomain.com>`. |

With a database but no Resend key, alerts run in **test mode**: sign-ups and the daily job work, and emails are logged (address masked) instead of sent. The bell says so.


### Copilot (AI)

Set `OPENAI_API_KEY` to an OpenAI API key to turn on Copilot answers; `OPENAI_CONCIERGE_MODEL` picks the model (default `gpt-4.1-mini`). Without a key the Copilot falls back to built-in rules, and `/api/health` reports `aiConcierge: "missing-key"`. Create the key in the OpenAI dashboard and paste it into Render's environment settings only, never into code or chat. `FIRSTLOOK_ADMIN_KEY` protects the admin-only engineer route.

### Terms, Privacy and contact

`/terms` and `/privacy` are drafted from what the app actually stores and sends (local storage, accounts, alerts, Render, Resend, OpenAI, Census). Set `LEGAL_COMPANY_NAME`, `SUPPORT_EMAIL` and `LEGAL_GOVERNING_LAW` (e.g. `Georgia`); until all three are set the pages show a "Draft" note, and the footer's Contact link appears once `SUPPORT_EMAIL` is set. **Have a lawyer review both pages before selling**, and update `LEGAL_EFFECTIVE_DATE` in `lib/legal.ts` when the wording changes.

### Accounts and cloud sync

Without an account, everything a user saves lives only in their browser. With accounts switched on, a **Sign in** button appears in the top bar:

1. The user enters an email and gets a one-time sign-in link (valid 20 minutes, links to one address at most once a minute). Opening the link shows a button; only pressing it signs in, so mail scanners that open links cannot spend it. No passwords are stored.
2. The session is an HttpOnly, SameSite=Lax cookie that lasts 30 days from last use. Sign-in links and session tokens are stored only as SHA-256 hashes.
3. Holdings, buy box, bid settings, valuation overrides, column mappings, per-parcel workspaces, pipeline stages, checklists and auction sessions sync to the account (`lib/accounts/syncKeys.ts` is the list; the server refuses other keys). On first sign-in the browser's data is uploaded. Saves go up every few seconds; each key carries a version, and if two devices edit the same item the copy saved first wins and the other is kept in a backup in that browser. Another device's newer data is offered with a "Reload to get it" prompt.
4. Limits: 512 KB per item, 8 MB per account. Users can sign out, sign out and clear the browser (shared computers), or delete the account and everything synced to it.

Accounts need `DATABASE_URL` plus real email sending (`RESEND_API_KEY`, `ALERTS_FROM`, `APP_URL`, the same as email alerts). Without email sending, sign-in is hidden. For local testing only, `ACCOUNTS_DEV_LINKS=1` with `next dev` shows the sign-in link in the page instead of emailing it; it is ignored in production because anyone could sign in as any address.

`npm run qa:accounts-db` (with `DATABASE_URL`) tests sign-in, sessions, sync conflicts, quota, sign-out and delete against a real Postgres; CI runs it.

`TRUSTED_PROXY_HOPS` (default `1`) tells the rate limiter how many proxies sit in front of the app; it reads the client address that many entries from the end of `X-Forwarded-For`, which a client cannot forge. Raise it only if you add another proxy (for example a CDN) in front of Render.

**Auction day on the free plan:** Render's free plan sleeps after inactivity and the first request can take close to a minute. Open the app and load your list before the sale starts; Auction Day and Holdings run in the browser once the page has loaded.

## Code layout

- `lib/engine/`: pure scoring, max-bid, risk, import, auction and holdings logic, shared by the API routes, the UI and `scripts/qa.ts`.
- `app/app/page.tsx`: the app page; it only composes the sections.
- `app/app/useFirstLookApp.ts`: the page's state, effects and actions, with `hooks/usePropertyWorkspace.ts` (deal inputs, comps, rehab, autosaved per parcel) and `hooks/usePipeline.ts`.
- `app/app/model.ts`: the page's types, constants and pure helpers (filters, comp analysis, bid settings).
- `app/app/AppContext.tsx` and `app/app/_components/`: one component per section (top bar, module nav, Tax Sale columns, each Real Estate OS module, Copilot), reading state through `useApp()`.
- `lib/accounts/` and `lib/client/account*.ts`: sign-in, sessions and the browser sync.
- `components/`: self-contained screens and widgets (Auction Day, Holdings, list import, risk panel, charts).

## CI

`.github/workflows/ci.yml` runs the typecheck and `npm run build` (which runs both QA suites and `npm audit --audit-level=high`) on every pull request and on pushes to `master`.

## Safety / diligence

FirstLook is a screening and bid-discipline tool, not legal, title, appraisal, or investment advice. County/state rule packs are informational and must be verified against current official auction notices and qualified local guidance before bidding. ACS tract medians provide neighborhood context and are not comparable-sales appraisals.
