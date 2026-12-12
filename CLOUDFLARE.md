# Sandy Velora on Cloudflare

This deployment branch uses the existing D1 database `sandy-velora`, binding `DB`. Do not run the original MySQL migrations or seed script against production.

Build command: `npm run build:cloudflare`
Deploy command: `npm run deploy:cloudflare`
Node: 22 or 24. Install dependencies with npm install (the legacy MySQL lockfile was removed).

Runtime secrets: set AUTH_SECRET to a cryptographically random value of at least 32 bytes. Set APP_URL to the HTTPS site origin. Email registration, verification and password reset also require RESEND_API_KEY and AUTH_EMAIL_FROM (a verified sender). The owner can explicitly provision an identity-verified account from Users without an email provider. Do not commit secrets or temporary passwords.

Apply the additive StoredFileChunk migration before uploads. It stores private attachment chunks in D1, so no R2 bucket is needed. Existing filesystem files, if any, require a separate migration.

The existing owner account and tables are preserved. Validate build and login, then test account provisioning, permissions, password reset and file upload before production use. The D1 adapter does not provide ACID guarantees for Prisma interactive transactions; security-sensitive workflows use D1 batches directly. Other nested writes still need integration testing.
