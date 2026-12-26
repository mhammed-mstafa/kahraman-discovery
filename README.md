# Kahraman Discovery

Arabic RTL client questionnaire and password-protected submissions dashboard.

- Public questionnaire: `/`
- Administrative dashboard: `/admin`
- API: `POST /api/submit`; `/api/admin?action=list|detail|notifications|session|login|logout|delete`
- Database: MongoDB Atlas, database `kahraman_discovery`, collection `responses`.
- Test submissions use a separate collection and the optional test header.

## Deployment
Vercel: no framework, output directory `public`, Node.js 22, Frankfurt region.
Install dependencies with `npm install`. Use Vercel dev or deploy through the Vercel project.
Set the server-only variables from `.env.example` in Vercel (Production). Never commit real values or a database URI. Store a salted scrypt password hash, not the password itself.

Public drafts (answers, notes, optional company, name, current step) are stored in localStorage until the API confirms successful submission, when both the current and previous draft keys are deleted. Names are mandatory on submission. Version 2 saved drafts are migrated into version 3. Existing older submissions remain visible even if they have no respondent name.
Admin authentication uses a signed, short-lived HttpOnly/Secure/SameSite session cookie and a database-backed rate limit for login attempts. The public page never receives admin credentials or database credentials.

The contact section on the confirmation screen is enabled by default. Manage its visibility, labels, values and types in the dashboard (settings stored in `survey_settings`). The public submit endpoint returns only enabled contact fields after a confirmed submission. No admin access is exposed publicly.

## Admin notifications

The admin dashboard polls for new submissions while an admin session is open and shows an unread badge and a list of recent submissions. Opening the notifications menu marks current items as read in the browser. The browser notification button asks for permission and shows system notifications while the dashboard remains open in the background. New production submissions also send a generic email notification (without client answers or identifying details) to `info@muhamed-mustafa.dev` from `notifications@muhamed-mustafa.dev`. Set a sending-only `RESEND_API_KEY` in Vercel Production to enable it; no test submissions or duplicate retries trigger an email.
