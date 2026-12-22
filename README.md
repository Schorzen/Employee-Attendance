# Barangay Talisay — Employees and ID Cards

A private list of Barangay Talisay's active employees, with printable ID cards. Runs on **GitHub Pages** + **Supabase**.

- **Employees** (`admin.html`): add, edit, deactivate or delete employees, and take or upload their ID photo.
- **ID cards** (`idcards.html`): print cards for all active employees, or for one person.
- `index.html` opens the employee list.

This app no longer records attendance. The time in/out scanner, face recognition and attendance records pages were removed. The last version that had them is in the Git history (commit `d63b4c9`).

## Setup
1. Supabase → **SQL Editor**: run `supabase/schema.sql`, then `002`, `003`, `004` and `005` in order. The attendance tables and functions they create are no longer used by the app.
2. Supabase → **Authentication → Users**: create the admin account, then give it the admin role:
   ```sql
   insert into public.app_users (user_id, role)
   select id, 'admin' from auth.users where email = 'admin@example.com';
   ```
3. Turn off "Allow new users to sign up" in Supabase → Authentication → Sign In / Providers.
4. Put the project URL and **publishable** key in `js/config.js`. Never use the secret / service_role key.

## Data privacy (RA 10173)
Names and photos are personal information. Keep the admin password private, and set people to inactive or delete them when they leave.
