# Putting Decko AI online (Vercel)

About 15 minutes. Vercel's free **Hobby** plan is enough for v1. Every push to `main` then updates the live site automatically.

## Before you start
- The Supabase project is set up, and **both** migrations (`0001`, `0002`) have been run (see `supabase-setup.md`).
- The code you want online is merged into `main` on GitHub.
- You have your `.env.local` open. You'll copy values from it into Vercel. **Never paste keys into chat, issues or commits.**

## 1. Create the Vercel project
1. Go to **vercel.com** → **Sign Up** → **Continue with GitHub**, and choose the Hobby plan.
2. **Add New… → Project** → find **Decko-ai** → **Import**. If it isn't listed, choose "Adjust GitHub App Permissions" and allow the repository.
3. Framework preset: **Next.js** (detected). Leave the build settings as they are.

## 2. Add the environment variables
Open **Environment Variables** on the same screen. Add each one for *Production* and *Preview*:

| Name | Value |
|---|---|
| `AI_PROVIDER` | `gemini` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | copy from `.env.local` |
| `NEXT_PUBLIC_SUPABASE_URL` | copy from `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | copy from `.env.local` |

Optional: `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `AI_TIMEOUT_MS`, if you set them locally.

**Do not add** the Supabase secret / service-role key. The app doesn't use it.

Click **Deploy**. The first build takes about 2 minutes. You get an address like `https://decko-ai-xxxx.vercel.app`. You can rename it in **Settings → Domains**, for example to `decko-ai.vercel.app` if it's free.

## 3. Tell Supabase about the live address
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL:** your live address, e.g. `https://decko-ai.vercel.app`
- **Redirect URLs:** add `https://decko-ai.vercel.app/**`. Keep `http://localhost:3000/**` so local development still works.

Without this, links in password-reset emails would point to localhost.

### Email links that work in any browser
Supabase's default emails only work in the browser that asked for them. On a phone, the Gmail app often opens links in its own browser, and the reset then fails with "We couldn't sign you in from that link". To fix this, go to **Authentication → Emails → Templates** (sometimes shown as **Email Templates**) and change these two templates. Change only the link and keep the rest of the text:

- **Reset Password:** replace the link with
  ```html
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
  ```
- **Confirm signup:** replace the link with
  ```html
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Confirm your email</a>
  ```

Click **Save** on each one. Links in emails sent before the change still use the old style, so request a new email to test. The app accepts both styles (`/auth/confirm`, ADR-027).

## 4. Check it works
Open the live address:
1. Sign in, create a deck, edit it, present it, and export PowerPoint and PDF.
2. Open **Account & usage**. The counters should have gone up.

## Optional: put functions near the database
In **Settings → Functions → Function Region**, choose the region closest to your Supabase project's region (shown in Supabase → Project Settings). That makes saving faster.

## Later: your own domain and real email
1. Buy a domain, e.g. at Cloudflare Registrar or Porkbun.
2. Add it in Vercel → **Settings → Domains**.
3. Create a Resend account, verify the domain there, and put Resend's SMTP details into Supabase → **Authentication → SMTP Settings**.
4. Turn **"Confirm email"** back on.
5. Update the Site URL and Redirect URLs to the new domain.
