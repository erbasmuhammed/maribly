# Security rollout and initial setup

## Existing deployment

1. Take a recoverable database backup before applying production migrations. Verify the current cron job reads the destination from app_meta and the bearer from cron_tokens on each run. Preserve any operator-managed protection-bypass header.
2. Run the security migration as the database operator. In a SQL editor, execute this sequence as one transaction, replacing the example origin with the deployment's verified origin:

       begin;
       select set_config('maribly.trusted_ingest_url',
         'https://your-app.example/api/public/hooks/feed-ingest', true);
       -- Paste db/migrations/20261106010000_security_boundaries.sql here.
       commit;

   The migration overwrites the old destination, restricts writes to reserved metadata, and rotates the cron bearer in the database. An existing destination without a trusted replacement makes the migration stop.
3. Deploy the corresponding application commit and purge cached responses for the former public AIS endpoint. Verify with a signed-out request that the endpoint returns 401 with private, no-store and without any vessel positions. After the private reader migration, verify only the owner gets a snapshot. All other accounts must get 403.
4. Rotate any configured provider keys that could have been sent through editable sources. Check prior source URL changes and scheduler history for unexpected destinations. Verify the next scheduled run and the configured providers.
5. Verify an editor cannot insert, rename, update or delete the reserved app_meta rows, including ingest_url. The operator still controls the cron destination through SQL.

## Fresh installation

Registration requires an active invitation even when the workspace is empty. Use the Supabase dashboard or an administrative process you control to provision the first owner.

1. Keep public sign-ups disabled during first-owner provisioning. As the database operator, create a short-lived viewer invitation for the intended email in public.user_invites.
2. Use Supabase Auth administration to create or invite that user. Verify the intended account and its UUID in Auth. The application trigger creates a viewer role.
3. As the database operator, update public.user_roles to owner for that verified UUID, checking that exactly one row was changed. Use the owner interface to manage subsequent invitations.
4. Set public.app_meta.ingest_url as the database operator after the application is deployed. Use the verified HTTPS origin and /api/public/hooks/feed-ingest path.

Sources fetched by the server must use public HTTPS on the default port. The server checks the addresses used by each connection and validates every permitted redirect. Credentialed provider requests use fixed endpoints and refuse redirects. Configure the provider query in the source record and the credentials in the server environment.

## Private reader and contact inbox

Apply 20261218212000_private_reader.sql once, as a single transaction, after earlier migrations. It adds restrictive owner policies to workspace tables. Explicitly protect new tables in future migrations. Keep maribly_private outside the exposed schemas. Do not grant the member action RPC to either browser role. The app supplies the verified session ID and checks MFA. The database verifies membership and allows three contact messages per account per 15-minute window. Only the owner can read inbox messages. There is no email forwarding.

The reader and the legacy editor role both get reading access. The owner retains the full workspace. Scheduled ingestion continues with the server role. Keep exactly one owner and provision new invitations as viewers. Apply 20261218214500_member_views.sql before deploying the shared workspace. The server verifies membership and limits each account by operation. Navigation uses a display index, with evidence and scenarios restricted to a single selected news story. Preview uses the same server functions but does not change the owner’s database privileges. People can still copy what they read. No UI restriction guarantees prevention of redistribution.

The migration leaves existing policies and data intact. Keep the restrictions in place when rolling back a frontend build. If the reader needs maintenance, suspend invitations and keep direct access closed.

## Continuous checks

GitHub Actions audits production and development dependencies on pushes and pull requests and every six hours at minute 23 UTC. Any reported advisory fails the job. The live checks use ordinary signed-out requests to the Maribly sign-in page and AIS endpoint from this repository on pushes, manual runs and scheduled runs. They check the HTTP status, security headers and AIS cache policy. They send no credentials and never record response bodies. Review failures in Actions under CI and dependency-audit. The schedule is a periodic check and may be delayed by GitHub.

On code changes, Gitleaks scans a temporary snapshot with redaction. The only normalized field is a known repeated fixture identifier, matched by its exact line digest. The original fixture stays unchanged. CI also tests role boundaries, multi-factor authentication, member quotas and access to the private contact schema in a disposable PostgreSQL instance. The checks do not inspect production accounts or continuously monitor traffic.
