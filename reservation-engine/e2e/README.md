# Browser end-to-end tests (mocked backend)
Runs the real Website Operations and technical-console screens in headless Chrome. The Supabase network calls are intercepted and answered by the test,
so these tests prove what the browser shows and sends (confirmation steps, exact amounts, friendly errors, no script execution, CSV safety, which calls
each role's screen makes). They do NOT prove database behaviour; the SQL suites in `../staging` do that.
Run: `npm ci` here, then `node --test e2e.test.mjs` (set `CHROME_PATH` if Chrome is not at /usr/bin/google-chrome).
Not covered yet: real Supabase auth/MFA sign-in, a real staging database behind the screens, cross-browser and mobile layouts.
