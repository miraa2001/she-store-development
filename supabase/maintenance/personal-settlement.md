# Household accounts and personal pickup

Local only. Do not run the private eight-purchase repair again. Test on a clone with the production exclusion, profit advances and finance events already installed. Verify purchases.customer_id permits NULL, no extra customer triggers require a phone, and the pickup and accrual triggers match the fixture. Check recorded balances before and after; never reallocate historical orders.

Pause writes, back up first, apply only 20270103000000_personal_settlement.sql as owner then deploy matching frontend. Old clients cannot correctly display individual balances. Existing orders and payouts retain null period markers. New orders require the household split before profit-funded settlement. Manual deductions must not include automatic amounts. Personal bank portions are recorded in personal_settlements and identified on payments; they do not enter Home cash. No general bank ledger. Cash portions still require collection.

Afterwards run reconcile-finance.sql and compare the aggregate Home balance to previous Home plus the three current balances. No automatic historical corrections. If checks fail before commit roll back; after use pause writes and repair forward, never drop records or replay payments. Personal settlement is final; do not cancel individual legs.
