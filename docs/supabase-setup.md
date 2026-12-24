# Setting up accounts (Supabase)

This takes about 15 minutes. Until it's done, Decko AI works without accounts and decks are saved in the browser.

## 1. Create the project
1. Go to https://supabase.com and sign in. GitHub sign-in is easiest.
2. Click **New project**.
   - **Name:** `decko-ai`
   - **Database password:** click *Generate a password* and save it in your password manager. The app doesn't need it.
   - **Region:** the one closest to your users, e.g. *Mumbai (ap-south-1)* for India.
   - **Plan:** Free.
3. Wait about 2 minutes while it starts.

## 2. Create the tables
1. Open **SQL Editor** in the left menu, then click **New query**.
2. Open `supabase/migrations/0001_accounts_and_presentations.sql` from this project, copy everything and paste it in.
3. Click **Run**. You should see "Success. No rows returned".
4. Check: **Table Editor** should show `profiles`, `presentations` and `presentation_versions`, each marked as protected by RLS.
5. Do the same with `supabase/migrations/0002_usage_limits_and_account_deletion.sql` (Sprint 6): **New query** → paste → **Run** → "Success. No rows returned".
   - Adds the `ai_usage` table (daily AI limits) and the functions `consume_ai_quota`, `my_ai_usage` and `delete_my_account`.
   - Until it's run, AI generation answers "temporarily unavailable" when accounts are on (it fails closed on purpose, so AI never runs without limits).
   - To change the limits later, add a new numbered migration that redefines `ai_daily_limit` / `ai_site_daily_limit` (see `0004_free_deck_limit_3.sql`) and run it.

## 3. Set up sign-in
In **Authentication**:
1. **Sign In / Providers → Email:** make sure it's enabled and keep **Confirm email** ON.
2. On the same page, set **Minimum password length** to `8`, if the option is shown.
3. **URL Configuration:**
   - **Site URL:** `http://localhost:3000` for now. Change it to the live address in Sprint 6.
   - **Redirect URLs:** add `http://localhost:3000/auth/callback`.

## 3b. Guest trial (v3, migration 0006)
1. Run `supabase/migrations/0006_guest_trial.sql`: **SQL Editor → New query →** paste **→ Run**.
2. Go to **Authentication → Sign In / Providers** and switch on **Allow anonymous sign-ins**.
   - Guests can make 1 deck a day (all guests together: 50 a day) without an account. "Save your work" turns a guest into a normal account and keeps their decks.
   - Until both steps are done, visitors simply see "Sign in to create with AI" as before.

## 3c. Share links (v3 Sprint 13, migration 0007)
1. Run `supabase/migrations/0007_share_links.sql`: **SQL Editor → New query →** paste **→ Run**.
   - It adds the `presentation_shares` table, the `get_shared_presentation` function (speaker notes are removed for viewers) and a storage rule so viewers can load the 3D models in a shared deck.
   - Until it's run, the Share tab says "Sharing isn't set up yet (database migration 0007)".

## 3d. Brand Kit and your own photos (v3 Sprint 14, migration 0008)
1. Run `supabase/migrations/0008_brand_kit_and_photos.sql` (after 0007): **SQL Editor → New query →** paste **→ Run**.
   - It adds the `brand_kits` table (one per person, private) and the private `photos` storage bucket (JPG/PNG, 5 MB each, 200 per person), and lets viewers of a shared deck see the photos in it.
   - Until it's run, the Brand Kit is kept in the browser only, and photo uploads say "Photo uploads aren't switched on yet".

## 4. Connect the app
1. Go to **Project Settings → API Keys**. You'll also need the **Project URL**, found under **Project Settings → Data API** (or on the Connect dialog).
2. Open `.env.local` in VS Code (in `C:\dev\decko-ai`) and fill in the two empty lines:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
   - Use the **publishable** key, which starts with `sb_publishable_`. In older projects it's the **anon public** key.
   - **Never** use the **secret** / **service_role** key. The app doesn't need it.
   - Don't paste keys into the chat. Putting them in `.env.local` is enough.
3. Restart the app: stop `npm run dev` (Ctrl+C) and start it again.

## 5. Check it works
1. Open http://localhost:3000. The sidebar should now say **Guest · Sign in**.
2. Click **Sign in**, then **Create an account**, and sign up with your email.
3. Open the confirmation email. The link signs you in and brings you back.
4. Create a deck with AI. It now opens with "Saved to your account".
5. In Supabase **Table Editor → presentations**, you should see your deck.

**If something goes wrong**
- "Accounts aren't set up yet": the two values in `.env.local` are missing or misspelled. Restart the app after changing them.
- "Email link expired": request a new one. Each link works only once and only in the same browser.
- Emails not arriving: Supabase's built-in email sender is limited to a few emails per hour on the free plan. Check spam, or wait. A custom email sender (SMTP) is a Sprint 6 task.
