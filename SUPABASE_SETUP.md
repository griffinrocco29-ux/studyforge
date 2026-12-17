# Enable StudyForge Friends

The Friends screen uses Supabase Auth + Postgres. The website can remain hosted on Render; no OpenAI credits are used by this feature.

## 1. Create a Supabase project
1. Create a free project at https://supabase.com/.
2. Open **SQL Editor** in the Supabase dashboard.
3. Open `supabase/friends-schema.sql` from this repository, copy the full contents, paste into SQL Editor, and run it.
4. Open **Project Settings → API** (or **Data API**) and copy the Project URL, publishable/anon key, and legacy `service_role` JWT key.

## 2. Add Render environment variables
In the Render StudyForge service, open **Environment** and add:

- `SUPABASE_URL` — the Supabase Project URL
- `SUPABASE_ANON_KEY` — the publishable/anon key
- `SUPABASE_SERVICE_ROLE_KEY` — the legacy `service_role` JWT key (not the publishable key)

Save changes and let Render redeploy. The service-role key must stay in Render only. Never paste it into browser code, GitHub, or a public chat.

## 3. Configure email sign-in
In Supabase **Authentication → URL Configuration**, set the Site URL to your Render website URL. For early testing, you can turn off email confirmations in **Authentication → Providers → Email**; turn confirmations back on before inviting the public.

## 4. Test
1. Open the deployed StudyForge website and select **Friends**.
2. Create an account with a unique username (3–20 lowercase letters, numbers, or underscores).
3. Create a second test account in another browser/incognito window.
4. Send a friend request using the second account's exact username, then accept it from the first account.

## Notes
- Friend accounts, requests, and accepted friendships are stored in Supabase, so they are shared across browsers and devices.
- Study sets remain in the existing browser-local library; this change does not upload or share private study sets.
- The Friends feature does not call the OpenAI API.
- The server validates Supabase sessions and uses the service-role key only on the server. Keep all three settings private, especially the service-role key.
