# She Store Project State · Local: personal settlement and household accounts, migration 20270103000000 pending. Historical payouts read-only. See supabase/maintenance/personal-settlement.md.
Owner confirmed 20270102000000_finance_events applied; never replay. Rahaf controls, UUID collections, reversals and inactive log boundary. 201 tests/build, 20 focused checks passed. See supabase/maintenance/finance-events.md.
8B: redesign default; rollback via REDESIGN_DEFAULT=false in src/lib/previewRoute.js. Rahaf-only lazy #/help: update src/pages/helpArticles.js guides with every user-facing change and verify labels, role access and links.
2027-01-02 release: lifecycle guards, Rahaf pickup entry/grouped locations, five Finance tabs and optional payout notes. Owner confirmed both 20270101 migrations already applied in production; do not reapply. All 47 orders, six financial fingerprints and trigger states preserved. 200 regression tests and build passed; final zero-postage case passed separately.
Use ?legacy=1 for original UI, ?redesign=1 for explicit redesign, ?workspace=1 for standalone Finance. Pages links normalize before HashRouter.
Isolated navigation checks: tests/auth-preview.browser.mjs, tests/pickup-preview.browser.cjs and tests/finance-workspace.browser.mjs.
7B: preview-scoped redesign/polish.css, accessible names and loading announcements.
Local review (56 views, 5 widths) and fixture scripts stay outside Pages. 194 tests and
production build passed; 509 kB Orders warning remains. No database operations.
7A: App.jsx lazy routes + SessionLoader. main.jsx imports redesign/font.css.
src/components/redesign/feedback.js: RTL modal feedback; preserve legacy native dialogs.
Matched Vite builds, initial gzip JS including page dependencies: 388507 bytes before,
148847 Welcome / 111557 Login after. Orders lazy chunk 509 kB warning, threshold unchanged.
Chrome confirmed direct font downloads and rendering, auth, pickups, cancel/confirm and errors.
194 tests passed. LegacyFrame /legacy/:page remains via /migration or explicit legacy links,
including home.html login next, not the standard preview menus. No live data operations.

Milestone 6: local opt-in auth screens, session loader, access states and order dialogs.
src/components/redesign/AuthExperience.jsx, auth-experience.css and src/lib/previewRoute.js.
Use /#/?legacy=1 or /#/login?legacy=1 for original screens.
Keep session checks, roles, next normalization and destinations in existing controllers.
tests/auth-preview.browser.mjs: use dummy Vite below, AUTH_PLAYWRIGHT and AUTH_CHROME.
Passed 1440/768/390/320px, mock sign-in, blocked account, next, permissions, legacy login,
194 regressions and build (chunk warning). No live auth. Legacy iframe routes unchanged.

Milestones 5A/5B published opt-in: f9a70bf on main, Pages run 52930965071 succeeded.
Verified JS, final scoped CSS, hashed Arabic font and report export chunk on Pages.
FinanceActions.jsx hosts RTL dialogs; ActionConfirmation.jsx provides in-dialog review.
Reuse HomeCashPanel, ProfitDistributionPanel, OrderFinanceRow and OrdersPage save handlers.
Only Rahaf can access Finance actions. Payout retry IDs, explicit cash choice and guards stay intact.
Use /#/finance?view=overview; workspace=1 remains separate.
FinancePage selects FinanceWorkspace, sharing PickupFrame with Milestone 4.
src/components/finance/workspace/FinanceOverview.jsx and finance-preview.css scope preview visuals.
Preserve roles, separate debt and collections, use transaction
timestamps for cash, order dates for orders and current balances only for snapshots.
Run tests/finance-workspace.browser.mjs with FINANCE_PREVIEW=redesign and dummy fixture backend.
Seven tabs passed at 1440/768/390/320px, including restricted access and export checks.
Fixture: 380 before deductions, 144 earned, 20 paid, 124 available in aggregate.
Separate mismatch regression: recorded Mira -80 vs estimate -90. Never auto-reconcile.
5B: 194 regression passes, production build passed (chunk warning), mocked review/cancel,
expense failure/retry and profile checks passed. Desktop expense grid fixed and rechecked
after build. Fresh production build passed with final CSS. Isolated dist checks verified
legacy, workspace and redesign paths. No fixture auth or mock API in dist. Only the isolated
preview rejects writes; production uses existing handlers. No live writes or reconciliation.
Milestones 1-3 established the Orders redesign.
Preserve pre-existing uncommitted Finance work.

## Architecture

- React/Vite, Arabic RTL, hash routes. Explicit interface preferences travel inside the hash.
- Existing page controllers retain data loading, readiness, permissions and actions.
- Redesigned components render those controllers' data; legacy routes retained.
- Dashboard links accept tab=home, pickup or delivery. Nablus and Maryamti retired; historical ledger keys remain.
- Authorized locations count waiting purchases across eligible orders using the existing
  order-loading query. Unvisited locations have no badge. Transfers invalidate cached counts.

## Relevant files

- `src/components/redesign/WorkspaceShell.jsx`: shared Orders navigation and dialog controls.
- `src/components/redesign/PickupWorkspace.jsx`: shell, tabs, filters, summaries and Collections.
- `src/components/redesign/PickupTable.jsx`: responsive rows and collection confirmation.
- `src/components/redesign/pickup.css`: scoped preview styles.
- `src/pages/PickupDashboardPage.jsx`: role-based location tabs.
- `src/pages/HomePickupPage.jsx`: Home and Delivery.
- `src/pages/PickupPointPage.jsx`: طولكرم غير, staff queue in StaffQueue.jsx. After deployment follow supabase/maintenance/activate-tulkarmgher.sql. Keep the existing generic pickup value and cash source.
- `src/pages/CollectionsPage.jsx`: Rahaf-only summary and transfers.
- `src/components/pickup/InstantPickupSection.jsx` and `PurchasePaymentControl.jsx`: shared controls.
- `src/lib/payments.js`, `src/lib/navigation.js`, `src/lib/pickup.js`: existing rules.

## Protected behavior

- Pickup, recorded payment and collection are distinct. Home cash requires explicit collection.
- Preserve the full-payment checkbox, partial installments, payment history, cancellation reasons,
  actor attribution, transfer restrictions, duplicate prevention and error recovery.
- Home and Delivery use arrival readiness; pickup points require placement at pickup.
- Preserve role and location permissions. Do not add collection writes to the Collections summary.
- No live financial mutations. Do not change Supabase, migrations, RPCs, authentication,
  financial calculations or Finance workspace as part of this milestone.

## Verification

PowerShell, from the repository root. Use dummy credentials for isolated checks:

```powershell
$env:VITE_SUPABASE_URL='https://fixture.invalid'
$env:VITE_SUPABASE_ANON_KEY='local-only'
node --test --test-concurrency=2 "tests/*.test.mjs" *> "$env:TEMP/she-regression.log"
npm.cmd run build -- --outDir "$env:TEMP/she-preview-build" *> "$env:TEMP/she-build.log"
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5197 --strictPort
```

In a second terminal, run `node tests/pickup-preview.browser.cjs` with Playwright available.
Set `PICKUP_PLAYWRIGHT` to its module path and `PICKUP_CHROME` to the Chrome executable if needed.
The browser script intercepts backend requests. Dummy credentials do not provide live records.

Last verification: 194 regression tests passed; production build passed with a chunk-size warning.
Isolated desktop and mobile browser checks passed for all five roles and the legacy fallback.
Counter regression passed in isolated desktop and mobile browser checks after the counter changes.
Live database behavior was not tested.
