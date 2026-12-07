# Sandy Velora

Sandy Velora uses Next.js, Prisma 7, MySQL, and private filesystem uploads.

## Run locally

1. Copy `.env.example` to `.env`. Point `DATABASE_URL` at a local MySQL database, generate a fresh `AUTH_SECRET` with `openssl rand -hex 32`, and set `APP_URL` to the browser-facing origin.
2. Run `npm ci`, `npm run db:migrate`, and `npm run dev`.
3. Set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` (a verified sender) to send verification and password reset links. Use a dedicated sending key. Configure the reverse proxy to replace incoming `X-Forwarded-For` headers with its trusted client information.
4. For a disposable empty database only, set `VELORA_DEMO_PASSWORD`, then run `npm run db:seed`. `npm run test:smoke` targets a running instance at `SMOKE_BASE_URL` and uses a disposable seeded database.

## Deploy and restore

- Use a Node.js 24 host with HTTPS, a private MySQL connection, and a persistent private filesystem mount. Point `FILE_STORAGE_DIR` at the mount. Deploy one app instance unless the mount is shared. Set the production `APP_URL`, mail configuration, and a newly generated `AUTH_SECRET` through the host's secret settings. Treat database, session and email secrets as private.
- Build with `npm ci` and `npm run build`. Run `npm run db:migrate` as a separate release step, then start with `npm run start`. Keep the upload request limit at the proxy slightly above 5 MiB for multipart overhead.
- Restore backups into a new private database before any cutover. The original MySQL dump includes database selection and destructive table statements and uses lowercase table names from Windows. Initialize the empty target with the committed migrations, then load a data-only export from an isolated restore using the canonical table names in `prisma/schema.prisma`. Verify row counts and foreign keys and restore the files named in `StoredFile` to the mounted storage directory. An existing database with the exact baseline schema can instead be marked with `npx prisma migrate resolve --applied 20261207000000_baseline` before applying later migrations.
- Do not carry old session or password and email verification tokens into production. Revoke the archived demo invitation and rotate any account credentials shipped with the archive before public access. Confirm the intended owner of the restored admin account and verify sign-in and attachment downloads before switching traffic.
