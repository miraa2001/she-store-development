# Coordinated finance release

Production migration already applied per owner. Do not repeat the installation steps below on production.

First run finance-events-preflight.sql read-only. Confirm payment_target returns full row JSON for both tables and no missing fields. Pause old collection clients: the new RPC requires a request UUID. Retry the same selection in the same tab after timeout; a different selection or tab constitutes a new request. A replay returns the original amount, not a second credit.

1. Rehearse on a private production clone. Verify the Jan 1 lifecycle and payout-note migrations are present; never replay them. Check the Tulkarmgher staff mapping, payment RPC grants, existing triggers and get_profit_balances definition. The migration expects the existing payout join and aborts on incompatible definitions. Compare historical cash, accruals, payments and payout totals with an owner-approved baseline; stop on unexplained differences.
2. Arrange a write pause covering old clients. Take a recoverable database backup, export schema including grants, and retain the prior frontend artifact. Old clients cannot provide the new reversal reason/expected effect or call the revoked expense cancellation RPC.
3. As owner run only supabase/migrations/20270102000000_finance_events.sql as one transaction. No row replay, trigger suppression or activation is required. On failure roll back the session; inspect drift before retrying.
4. Run supabase/maintenance/reconcile-finance.sql read-only. Compare to baseline and review exclusions and differences manually. An owner session without a Rahaf JWT may lack the application balance comparison; missing results are not proof of equality. Check updated RPC signatures and role grants before publishing the matching frontend. Require stale tabs to reload. Keep writes paused if any check fails.
5. Activation is a separate, explicit, one-time Rahaf decision. Never activate for verification. Old receipts are not inferred from timestamps. Do not retry a timed-out collection blindly after intervening payments: refresh receipts first. Batches with zero-value handovers or changed dependencies require review; never cancel customer payments to undo remittance.

## Rollback

Before commit use ROLLBACK. After commit freeze writes, preserve a fresh backup and export new events and linked transactions. A frontend rollback is for read-only access only; it does not undo database guards. Before any new writes a verified pre-release restore is possible only after confirming no intervening changes. Otherwise retain the migration and ledger, repair forward on a clone, reconcile again and redeploy compatible clients. Never drop history, reset activation, restore stale balances or re-enable bypass RPCs.
