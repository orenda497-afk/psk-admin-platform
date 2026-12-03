# Print-preview baselines: rental agreement and handover

`redesign-harness/print-baseline-2.mjs` renders the rental agreement preview and the check-out / check-in handover reports from synthetic rows, saves an image and a hash of the rendered markup for each, and compares later builds (`--compare`; exit 1 on a difference). Two runs: **0 differences**. Files: `baseline/a/printed2/`.

| Document | Markup hash | On-screen size | Print route |
|---|---|---|---|
| Rental agreement (Eldoret) | `4cf7794c33f784cd` | 794 × 2272 px (a long A4-width page) | "Print" opens a new window, clones `#agreement-doc` onto A4 pages and calls print there |
| Handover check-out, Kisumu, with damage noted | `1b7b3be58a4991f4` | 720 × 776 px | "Print / PDF" calls `window.print()` on the app page |
| Handover check-in, Eldoret | `a868f03f06404ee5` | 720 × 598 px | same |

The Step 0 baseline already covers the quotation, invoices, receipt, credit note and debit note (6 templates). Together, all 9 approved printed documents are now locked.

## Finding: handover "Print / PDF" prints a blank page (pre-existing)
`src/index.css` has a global print rule that hides everything except elements with the class `psk-document`. Only the Documents screen uses that class. The handover report does not, so printing it from the app produces blank pages (confirmed by rendering the page in print media to PDF: navy blank pages). It is not a redesign regression. Fixing it changes a printed document's behaviour, so it is **not changed here and needs your approval** (a one-line class addition plus a check).
The rental agreement is not affected because it prints through its own window.
