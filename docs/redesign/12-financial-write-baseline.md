# Financial write baseline (synthetic data, nothing applied)

Captured by `redesign-harness/financial-payloads.mjs`: drives the real screens, records every request the app would send, normalises random receipt numbers, and compares later builds against `baseline/a/financial-writes-baseline.json`.
Two consecutive runs: **0 differences**. Any redesigned screen must reproduce these payloads exactly (`node financial-payloads.mjs --dist <build> --out x.json --compare baseline/a/financial-writes-baseline.json`; exit 1 on a difference).

| Scenario | Writes sent, in order |
|---|---|
| Expense (Finance modal) | `POST expenses` {date, account, category, description, amount, branch, receipt_url, notes, submitted_by} |
| Expense (staff Add Expense page) | same shape, `submitted_by` = signed-in staff name |
| M-Pesa logged and matched to invoice | `POST mpesa_transactions` (matched=true) → `PATCH psk_documents` (status paid, amount_paid, balance 0) → `POST psk_documents` (receipt) → WhatsApp message → `PATCH mpesa_transactions` (receipt_sent) |
| M-Pesa logged, unmatched | `POST mpesa_transactions` (matched=false) |
| Reconcile existing M-Pesa to invoice | `PATCH mpesa_transactions` → `PATCH psk_documents` → `POST psk_documents` (receipt) → WhatsApp → `PATCH mpesa_transactions` |
| Owner payout created | `POST owner_payouts` (net = gross − expenses; owner_share = round(70% of net); psk_share = round(30%)) |
| Owner payout marked paid | `PATCH owner_payouts` {paid, paid_date} → WhatsApp |
| Documents: create invoice | `POST psk_documents` (random `PSK-INV-<year>-<4 digits>` reference, line items `{description, qty, unitPrice}`) |
| Documents: Mark Paid on an invoice | `PATCH psk_documents` {status:"paid"} only → `POST psk_documents` (receipt, `amount_paid` = invoice total) → WhatsApp |

Nine scenarios in total.

## Observations about current behaviour (recorded, not changed; financial logic is escalated to you)
1. **Receipt numbers are random** (`PSK-REC-<year>-<4 random digits>`). `doc_ref` is unique in the schema, so a collision makes the receipt insert fail. The code does not check the result, so the invoice is still marked paid, the WhatsApp message still quotes a receipt number that was never saved, and no receipt exists. With a few hundred receipts a year, a collision is likely within a year or two. Proposed fix: a server-side sequence (needs approval, financial logic).
2. **A third receipt path exists** (Documents → Mark Paid). Its code comment says "create receipt if not exists" but there is no existence check, so an invoice paid through M-Pesa matching and then marked paid by hand gets **two receipts**. This path also changes only `status`, not `amount_paid`/`balance`, so the invoice record disagrees with the receipt.
3. **Partial payment closes the invoice**: paying KES 5,000 against a KES 30,000+ invoice sets `status=paid, balance=0`, and the receipt carries the invoice total with `amount_paid` = the smaller amount.
4. **Not atomic**: matching is 3-4 separate requests with no error checks; a failure part-way can leave a transaction matched with no receipt, or an invoice paid with the transaction unmatched.
5. **Duplicates**: `mpesa_ref` is unique in the schema (production unverified), so a second entry of the same reference fails, and the screen only offers unpaid invoices for matching, which limits double receipts. Two people acting at the same moment are not protected beyond the receipt-number luck in item 1.
6. **No audit rows** are written by any of these screens. The proposed hardening adds database triggers for expenses, M-Pesa and payouts.
7. The payout WhatsApp text contains a literal `70%` that is not URL-encoded, so the message shows `70%%`-style text on the receiving phone (cosmetic).
8. The 70/30 split is hard-coded in the screen (existing business rule, unchanged).
