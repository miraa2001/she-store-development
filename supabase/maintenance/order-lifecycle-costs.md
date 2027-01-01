# Order Lifecycle Costs

Run the entire transaction as the orders table owner during a write freeze. Record the following result before and after; require identical modes (O normal, A always, R replica, D disabled). Only the named order-hook is paused for historical backfill. Never disable other triggers. If any statement fails, roll back the transaction before retrying and verify modes, costs, cash and accruals against the preflight snapshot.

```sql
select tgrelid::regclass, tgname, tgenabled from pg_trigger
where tgrelid in ('public.orders'::regclass,'public.purchases'::regclass)
and not tgisinternal order by 1,2;
```

Normal corrections emit order updates for real changes. The pre-guard revision passed two-session PostgreSQL 17.12 tests for duplicate retries, different request IDs, competing cash debits, corrections, reversals and failed transactions. Legacy direct cost edits are now rejected immediately, even before the first lifecycle operation.

## Cutover and rollback

Use only on a database without an earlier draft of this migration. Freeze order and cash writes and drain old sessions. Compare pre/post order costs, accruals, payouts and cash before reopening. Do not run the old cost editor on managed orders. Existing nonzero costs remain read-only; zero historical totals cannot establish a funding source.

On failure before commit, roll back the transaction. After commit, pause writes, capture a fresh backup including lifecycle operations, events and linked cash rows, and revert only the frontend release. Keep the schema, guards and RPC intact. Keep lifecycle and financial editing suspended until the corrected client is available. Do not drop columns, delete transactions, replay expenses or restore an older backup over intervening writes. Reconcile order totals, event IDs, cash links, accruals and payouts against the post-incident backup before resuming. This is a degraded-mode rollback, not a down migration.

Check deployed grants and trigger drift on staging. Separately run the complete transaction in ../migrations/20270101010000_profit_payout_notes.sql after the home-recipient migration and before publishing the new client. Verify public.profit_payouts.note and public.record_profit_payout_with_note(uuid,text,numeric,boolean,text,text) exist. Existing payouts remain null; retain both objects during frontend rollback.

Apply `../migrations/20270101000000_order_lifecycle_costs.sql` in the Supabase Dashboard SQL Editor before deploying the matching frontend. Do not run it against production until you have reviewed the file and confirmed a current backup.

The migration is transactional and rerunnable. It adds the preparation/waiting stage and records baseline spending and postage from existing totals without changing those totals or recalculating profits. Existing cost breakdowns remain unknown; no historical gift-card or additional-spending values are inferred. Future changes use `transition_order_lifecycle`, which requires Rahaf, serializes Home-cash debits, updates order costs/status together, preserves reversal history and uses existing profit recalculation triggers.

After running, verify the RPC and columns:

```sql
select to_regprocedure('public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric)') as lifecycle_rpc;

select column_name
from information_schema.columns
where table_schema='public' and table_name='orders'
  and column_name in ('purchase_stage','gift_card_amount','additional_spending_amount','postal_fee_source','legacy_spent_amount','legacy_postal_fee','postal_cash_transaction_id')
order by column_name;
```

The RPC must be present and the query should return all seven columns. If the migration errors, stop and share the full error; do not apply partial statements manually. The repository migration has been tested with isolated PGlite fixtures only and has not been run on live Supabase.
