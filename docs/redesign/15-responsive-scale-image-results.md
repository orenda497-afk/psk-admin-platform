# Responsive, large-dataset and image-heavy baseline (synthetic data, current `main` UI)

Script: `redesign-harness/scale-responsive.mjs` (`--part responsive|scale|images`). Raw results: `baseline/a/responsive/*.json`; screenshots at 390, 768 and 1920 px for four screens. Browser timings are from a headless Chrome in a cloud machine, so use them to compare builds, not as absolute user experience.

## 1. Responsive layouts: 15 screens × 6 widths (390, 768, 1024, 1280, 1440, 1920)
- No page-level horizontal scrollbar at any width (0 of 90).
- **The sidebar never collapses.** At 390 px a ~210 px fixed navigation column leaves about 180 px for content; there is no mobile menu. Tables sit inside the content area and run past its right edge: 15 of 15 screens at 390 px, 14 of 15 at 768 px, 5 of 15 at 1024 px (agreements, handover, drivers, home, vehicles); clean at 1280 px and above.
- Screens with the widest overflow at 390 px: Registry board (+190 px), Bookings (+142), Clients (+103), Home (+66), Finance (+59).
- Implication for the redesign: a collapsible navigation and responsive tables are new work, not a restyle. The HTML master should say what it expects below 1024 px.

## 2. Large datasets (3,000 bookings, 2,000 clients, 5,000 expenses, 3,000 M-Pesa rows, 2,000 documents, 1,500 each of agreements/handover/maintenance, 3,000 fuel logs)
| Screen | Table rows | DOM nodes | Main-thread blocking | Finding |
|---|---|---|---|---|
| **Finance → M-Pesa** (3,002 rows) | 3,002 | **1,049,396** | **10.0 s** | Each unmatched row renders its own invoice drop-down listing every unpaid invoice (rows × invoices). The screen would freeze a normal computer |
| Reminders | 0 shown | 8,205 | 0.6 s, **7.7 s load** | Auto-generation runs one existence query per vehicle, driver and overdue booking, one after another |
| Bookings (3,008 rows) | 3,008 | 54,328 | 0.8 s | All rows rendered, no pagination |
| Finance → Expenses (5,002) | 5,002 | 55,219 | 1.0 s | no pagination |
| Clients (2,006) | 2,006 | 36,285 | 0.3 s | no pagination (list correctly avoids loading photos) |
| Agreements / Handover (1,501) | 1,501 | 36,198 / 33,199 | 0.5 / 0.4 s | no pagination |
| Registry, Drivers, Owners, Documents, Home | | ≤ 6,700 | ≤ 0.2 s | fine at this size |
Every list loads all rows with no limit or paging. At today's volumes this is acceptable; the M-Pesa drop-down and the Reminders loop will fail first as data grows. The redesigned tables should page or virtualise, and the M-Pesa matcher should become a single searchable control.

## 3. Image-heavy data (1.1 MB photos stored as data URIs, as the app saves them)
- Analytics downloads **27 MB** for 20 clients with photos, because it asks for every column of every client (`select *`). It needs only counts and a few columns.
- Handover loads all photos of every checklist with the list (4.5 MB for one checklist with three photos). Load only photo counts for the list and fetch images when a checklist is opened, as the Clients screen already does.
- Clients list, Documents and Home are unaffected (they select named columns).
- Storing photos as database text is the root cause; moving them to storage with small thumbnails is a separate, approved-first change.

None of these were changed. They are the performance acceptance baseline: the redesign must not be slower on any screen above.
