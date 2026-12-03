# PSK Studio + Website Operations: staging runbook
Branch `feature/website-ops-studio`. Staging only. Nothing here touches production (`main`, Render, the live Supabase project `svijjousbophivmgsftm`, the live Cloudflare site).

## What reaches the public website, and how
1. Staff (owner, authorised social media, digital admin; all with two-step verification) open **PSK Studio** in the dashboard and upload photos. Uploads go to a PRIVATE storage bucket (`studio-private`). The browser first re-encodes each photo, which removes GPS/EXIF data and caps the size.
2. **Publish** calls the `studio` edge function with the staff member's own login. The database checks permission, the function copies that one file to the PUBLIC bucket (`studio-public`) and the database marks it published.
3. The public website calls one read-only database function (`studio_published`, the only anonymous function) when the page loads and fills the board's seven photo slots in order. No Cloudflare deployment is needed per upload.
4. **Unpublish** hides the photo from the list at once, then removes the public file (retried automatically if removal fails). **Delete** is allowed only for an unpublished photo, only for owner and digital admin, needs a written reason, removes both files, and leaves an audit entry.
5. If the list is empty, the request fails or a photo does not load, the website keeps its built-in gallery. Verified on the approved v2.0 master: with no published photos the Studio section is pixel-identical to the original.

## Order of work in PSK-Staging (you run the SQL; Claude never receives credentials)
1. SQL editor, `deploy/supabase-staging/00-mark-staging.sql`: replace `<STAGING_PROJECT_REF>` with the staging project's 20-letter code. It refuses the live project and any database that already holds bookings or vehicles. **This is the identity and isolation check.**
2. `01-prerequisites.sql`, then `02-migration.sql` (includes Studio), then `03-verify.sql` (must print `VERIFY OK`).
3. `06-studio-storage.sql` (creates the two buckets and policies; guarded the same way).
4. `04-owner-setup.sql` for the owner, then add synthetic staff in Auth with two-step verification. Roles are granted in `digital_private.memberships` (`owner`, `digital_admin`, `social_media`). Synthetic data only.
5. Edge functions: `deploy/supabase-staging/build-functions.sh`, then deploy `enquiry`, `notifications` (no JWT check, as documented) and `studio` (KEEP the JWT check on). Studio secrets: `STUDIO_ALLOWED_ORIGINS` (exact staging dashboard origin), `PSK_ENVIRONMENT=staging`, `PSK_PROJECT_REF`.
6. Staging dashboard build: `npm run build:staging` with `VITE_STAGING_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_WEBSITE_OPERATIONS=true`, `VITE_PSK_STUDIO=true`, `VITE_STUDIO_FUNCTION_URL`. The build refuses the live project; the modules also refuse to run in any build that is not a staging build. Host it as a separate staging site, never on the live Render service.
7. Staging website: `deploy/cloudflare/build-staging-site.sh <approved master> <staging origin> <Turnstile SITE key> <anon key>`; upload the folder to Cloudflare Pages as a PREVIEW/branch deploy only. Add the preview address to `ENQUIRY_ALLOWED_ORIGINS`.

## Rollback
`deploy/supabase-staging/99-rollback.sql` (guarded; needs an explicit confirmation setting; destroys staging data only). Proven in the build: apply, verify, rollback restores the catalogue exactly, re-apply.

## Known limits and decisions for management
- Final permissions need PSK management approval. Proposed: owner, digital admin and social media may upload, caption, reorder, publish and unpublish; delete is owner and digital admin only.
- The board has seven slots, so the first seven published photos show; others wait in the library.
- An unpublished photo's file name is a random identifier and is removed from storage, but a CDN edge may keep serving a cached copy for a short time.
- Cloudflare Pages caps a single header at 2,000 characters. The approved page's security policy is about 3,000 characters, so staging builds deliver it in a meta tag with `frame-ancestors` kept in the header. The live site's existing headers should be checked for the same limit.
- The public website now needs the Supabase address and the public anon key. The anon key is public by design and can call only `studio_published` (and nothing in the database is readable by it directly).
