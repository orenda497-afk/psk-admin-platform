# Owner-only pilot: proposed secure mechanism (needs approval)

`VITE_OPS2` is decided when the app is built, so it switches the redesign on or off for **everyone using that build**. It cannot give one person the new UI.

## Options
| | How | Per-user | Needs DB change | Risk |
|---|---|---|---|---|
| A. Separate preview deployment (recommended first stage) | Deploy the branch with `VITE_OPS2=true` to its own URL (Render/Netlify preview), pointing at the **staging** database. Production stays untouched. | By URL: only people given the address; sign-in still required | No | Lowest. Needs a staging Supabase project |
| B. Runtime per-user flag | New table `ui_feature_flags(user_id, flag, enabled)`. After sign-in the app reads the user's own row; the redesign shows only if build flag **and** row are true. Owner manages rows. | Yes | Yes (migration, approval needed) | Low if fail-closed |
| C. Hidden URL or localStorage switch | | | No | **Rejected**: anyone could flip it; not a control |

## Proposed design for B (after A has passed)
```sql
create table public.ui_feature_flags (user_id uuid references auth.users on delete cascade, flag text not null, enabled boolean not null default false, updated_at timestamptz default now(), primary key (user_id, flag));
alter table public.ui_feature_flags enable row level security;
create policy "read own flags" on public.ui_feature_flags for select to authenticated using (user_id = auth.uid());
create policy "owner manages flags" on public.ui_feature_flags for all to authenticated using (public.is_owner()) with check (public.is_owner());
```
Rules: **fail closed** (no row, error or timeout means old UI); flags change presentation only and are never used for access control (the permission matrix and RLS remain the control); the flag read happens after authentication; every change is audited by the existing audit trigger pattern; rollback is deleting rows (instant, no deploy) or turning the build flag off.

## Rollout order
1. Merge nothing. Deploy branch to preview with the flag on, staging database, synthetic data. 2. Owner review of the HTML-master match. 3. Only then, with approval: ship build with flag on plus table B in production, owner row enabled. 4. Widen to named users one at a time. 5. Remove the flag after full rollout.

## Rollback test (to run at step 1)
Toggle build flag off, redeploy: harness comparison must show 0 differences (already demonstrated for flag-off against the baseline, see 10-design-foundation.md).
