# Admin can use a customer's account
No SQL. Needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server (already required for payments and the security dashboard).

## How it works
- **Admin -> Customers**: every customer card has a new **Use account** button (admin accounts have none). Confirm, and the browser signs in as that customer and opens the shop.
- A **bar across the top** ("You are using the account of ...") stays on every customer page. **Back to admin** returns to Admin -> Customers.
- The customer's **Log out** buttons (shop header, Profile) do the same as Back to admin while this is on. They never sign the customer out of their own phone or computer.
- The admin's own login is saved on this device first, so going back needs no password. If that saved login has expired, you are sent to the sign-in page.

## What it does and does not do
- Everything done while using the account (orders, wallet payments, profile edits) happens **on the customer's account**, exactly as if they did it.
- Only **customer** accounts can be opened. Admin accounts and your own account are refused by the server.
- The visit is **not** counted on Admin -> Live visitors.
- Each use is recorded in the security event log (`admin_action` / `view_as_customer`, with the admin id and the customer id) and in the server log (`[view-as] ...`).
- Going back revokes only the session that was created for the visit (`signOut` scope `local`). The customer's own sessions are untouched.
- The customer needs an email address on their sign-in account (everyone who signed up in the app has one).

## Under the hood
- `POST /api/admin/view-as { user_id }` in `server/viewAs.js`, mounted under `/api/admin` so it is admin-only by the existing default-deny. It reads the customer's email from Supabase Auth, asks Supabase for a one-time sign-in token (`auth/v1/admin/generate_link`, which sends no email) and returns only the token hash. Rate limited to 20 per minute per address.
- `src/viewAs.ts` trades that token for a session with `supabase.auth.verifyOtp`, and keeps the admin's session under the `yn-view-as` key in `localStorage` for the way back.
- `src/ViewAsBar.tsx` + `src/viewAs.css` (the bar; amber, so it can't be mistaken for the shop), `src/livePresence.ts` (skips the visitor beat), `src/main.tsx` (button, bar, and the four sign-out buttons).
- Tests: `tests/view-as.test.mjs` (part of `npm test`).
