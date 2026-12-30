# She Store Project State

## Current milestone

Milestone 4: Pickup & Collections implemented and approved for opt-in publication.
Milestones 1-3 established the Orders preview. Regular visitors retain the original interface.
Uncommitted Finance work predates Milestone 4. Keep it separate.

## Architecture

- React/Vite, Arabic RTL, hash routes. Pickup preview requires `?redesign=1` inside the hash.
- Preview routes: `/#/pickup-dashboard?redesign=1` and `/#/collections?redesign=1`.
- Existing page controllers retain data loading, readiness, permissions and actions.
- Preview components render those controllers' data; regular visitors retain the legacy UI.
- Dashboard links accept tab=home, pickup, nablus or delivery alongside redesign=1.
- Authorized locations count waiting purchases across eligible orders using the existing
  order-loading query. Unvisited locations have no badge. Transfers invalidate cached counts.

## Relevant files

- `src/components/redesign/WorkspaceShell.jsx`: shared Orders navigation and dialog controls.
- `src/components/redesign/PickupWorkspace.jsx`: shell, tabs, filters, summaries and Collections.
- `src/components/redesign/PickupTable.jsx`: responsive rows and collection confirmation.
- `src/components/redesign/pickup.css`: scoped preview styles.
- `src/pages/PickupDashboardPage.jsx`: role-based location tabs.
- `src/pages/HomePickupPage.jsx`: Home and Delivery.
- `src/pages/PickupPointPage.jsx`: Maryamti and Nablus.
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
