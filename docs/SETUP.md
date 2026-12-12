# CRYO service setup

## Supabase Auth
1. Open Authentication → URL Configuration.
2. Set Site URL to the production Vercel domain.
3. Add redirect URLs:
   - `https://cryo-hosting-bee2.vercel.app/auth/callback`
   - `https://cryo-hosting-bee2.vercel.app/auth/callback?next=/reset-password`
   - Your Vercel preview callback URL pattern for preview testing.
4. Keep email confirmation enabled.
5. Configure a production SMTP provider before public launch so verification and recovery emails are deliverable.

## MongoDB Atlas
- Use the CRYO project and `cryo-free` cluster.
- Keep the database user limited to read/write on the `cryo` database.
- Do not open Atlas to all IP addresses just to make Vercel connect. Configure an appropriate Vercel static outbound IP / Secure Compute route or another restricted network path first.
- Keep `MONGODB_URI` as a sensitive Vercel environment variable.

## Vercel
The GitHub repository is linked to the `cryo` project. Pushes to `main` trigger production deployments.
