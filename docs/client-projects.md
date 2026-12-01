# Geofox client Hub and Projects

## Open the workspace

- [Sign in](https://www.geofoxapps.com/login): shared Geofox login, password recovery, and email confirmation resend.
- [Create an account](https://www.geofoxapps.com/signup): client registration with email verification.
- [Your Hub](https://www.geofoxapps.com/hub): shows the apps approved for the signed-in account.
- [Projects](https://www.geofoxapps.com/projects): owner management tools or the client's assigned project workspaces.
- Existing staff operations stay at `/admin`; existing personal apps stay at `/apps`. Client signup does not grant either permission.

## Receive an inquiry and start a project

1. A visitor submits the homepage contact form. It is saved in the existing Geofox Services ticket inbox, even when an email notification is unavailable.
2. Open **Projects → Inquiries** to read the request. Update its status to New, Reviewing, Waiting for reply, Resolved, or Archived.
3. Choose **Create client & project**, enter the project title and description, and either select an existing client or create one from the inquiry. A second conversion attempt returns the existing project.
4. The original inquiry and its complete ticket conversation remain in the owner inbox. Only its opening public customer message is imported into the shared project conversation; internal ticket notes are excluded. Conversion does not grant the sender account access.

Clients and projects can also be created directly from **Clients → New client** and **Projects → New project**. Each client record can contain multiple projects. Client notes are visible only to the owner.

## Approve a client's account

For a new account:

1. Create or select the client record.
2. Open **Users & access → Approve email**. Choose the correct client and enter the exact email the client will use for their Geofox account.
3. Copy the signup link and share it with the client. **This approval screen does not send an invitation email.** The link is the public signup URL, not a secret that grants access.
4. The client registers and confirms that same email. At sign-in, their pending approval connects the verified account to the selected client and enables Projects. An account registered without approval sees a waiting state.

For an existing verified account, use **Assign client** on its account card. This also enables Projects for that account. A client assignment gives access to all projects for that client, so select the customer record carefully when a company has several contacts.

There are two separate permissions:

| Permission | What it does |
| --- | --- |
| Projects app approval | Makes Projects available in the Hub. It reveals no customer data on its own. |
| Client assignment | Identifies which customer's projects, conversations, and shared files the account may access. |

**Pause access** disables Projects while retaining client assignments, and cancels pending email approvals so the next login cannot restore access. **Remove assignment** removes access to one client's workspaces. Removing the last active assignment also disables Projects. **Cancel** on a pending email approval prevents it from being claimed; it does not remove a membership already granted. Use the account's assignment controls for an existing member.

## Work together

Inside a project, the owner and assigned clients can exchange messages and upload shared files. The owner can also save **internal notes** and **internal files**; these are excluded from client responses and downloads.

- Files support common images, MP4/MOV/WebM videos, PDF, ZIP, text/CSV, and Office documents, up to **50 MB per file**. Uploads are checked against the stored object before appearing as available.
- Publish a shared file as a **deliverable** when it is ready for client review. Finishing that upload moves the project to Ready for review. Clients can approve it or request changes with feedback. Review feedback is retained in the conversation as well as on the file; approving one deliverable does not automatically finish the entire project.
- The owner manages project details, dates, and the full status sequence: Planned, In progress, Ready for review, Changes requested, Completed, and On hold. Clients can request review or changes.
- The workspace refreshes updates automatically and shows unread activity. Messages and project files remain in the Hub; this version does not send an email for every project update.
- **Archive project** preserves its history for authorized clients and prevents new messages, uploads, reviews, or removals until reopened. **Archive client** preserves the owner's records and pauses that client's workspace access; restoring the client restores access for still-approved accounts.
- Removing a file hides it and stops issuing new download links. Its stored object is retained for administrator recovery. A download link already issued has a maximum lifetime of 60 seconds.

## Email setup and production onboarding

The Projects database, shared conversations, and inquiry inbox do not depend on Resend. **Account confirmation, confirmation resend, and password recovery still need working Supabase Auth email delivery.** Supabase's built-in sender is restricted; onboarding arbitrary customer addresses requires a configured custom SMTP service or supported email hook. See [Supabase Auth SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp).

Before opening registration to customers, verify the existing Geofox Supabase project has email/password signup enabled, email confirmation enabled, and a working sender. Use `https://www.geofoxapps.com` as the production Site URL and allow these Auth callback destinations:

- `https://www.geofoxapps.com/auth/callback?next=/hub`
- `https://www.geofoxapps.com/auth/callback?next=/account/password`
- `https://www.geofoxapps.com/auth/callback?next=/admin/password` for the existing staff invitation flow.

The application also supports token-hash links through `/auth/confirm` and preserves existing staff invite/recovery handling. Keep the redirect allowlist limited to intended destinations.

Optional homepage email notifications use `RESEND_API_KEY`, `INQUIRY_FROM_EMAIL`, and `INQUIRY_TO_EMAIL` on Vercel. Those variables do not configure Supabase Auth SMTP. Adding a new app does not itself complete either mail setup. SMTP delivery and domain verification must be checked independently; code/build checks alone do not establish mail delivery. The rollout handoff should identify any sender configuration or end-to-end email verification still pending.

## Implementation and deployment notes

- Repository: `dendy989-sudo/geofox-hub`; Geofox Supabase project: `phaithviavxegmhemqmu`. Apply this migration to Geofox, not to the separate NovaNook database.
- Migrations: `supabase/migrations/20261201135644_geofox_client_projects.sql` adds the portal tables and private `hub-projects` bucket; `supabase/migrations/20261201140823_geofox_projects_complete_upload.sql` makes upload publication and its activity atomic. Apply both additive migrations before deploying the corresponding application code. Existing inquiry data remains in `hub_tickets` and `hub_ticket_messages`.
- Core paths: `lib/projects/server.ts`, `lib/projects/validation.ts`, `lib/projects/types.ts`, `app/api/projects/[...path]/route.ts`, and `components/projects/`.
- Every API request verifies the signed-in Auth user and current database grants. New tables have RLS enabled and no direct browser grants. Service keys stay server-side. SQL functions independently check owner/client access for grants, conversion, messages, and reviews. User-editable profile metadata never grants permissions.
- Inquiry conversion, membership/app changes, invitation claims, message publication, upload completion, and deliverable reviews use database transactions. Retry handling avoids duplicate conversions, messages, and identical consecutive reviews. Private uploads/downloads use scoped signed URLs.
- `robots.ts` and page metadata discourage indexing of account and private routes. They supplement authentication; they do not grant or revoke access.
- Run `npm run test:projects`, `npm run typecheck`, and `npm run build`. The feature tests cover auth return paths, validation, API isolation, actual SQL permissions, invitation revocation, atomic retries, private storage, and inquiry persistence. Browser and email delivery checks are separate deployment checks.
