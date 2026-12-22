# Portfolio Owner Upload Worker

This Worker provides GitHub OAuth and owner-only resume/project uploads for
`vikasverse7/data-analyst-portfolio`.

## Required Cloudflare configuration

Set these variables in the Worker:

- `GITHUB_CLIENT_ID`: `Ov23liPweq1XcyIwAvY3`
- `GITHUB_OWNER`: `vikasverse7`
- `GITHUB_REPOSITORY`: `vikasverse7/data-analyst-portfolio`
- `GITHUB_BRANCH`: `main`
- `PORTFOLIO_ORIGIN`: `https://vikasverse7.github.io`

Set `GITHUB_CLIENT_SECRET` as an encrypted Worker secret. Do not put it in
`worker.js`, `wrangler.toml`, the website, or GitHub.

For contact-form delivery, configure Resend:

- `RESEND_API_KEY`: encrypted Worker secret
- `CONTACT_TO`: recipient email, for example `vikasg16777@gmail.com`
- `CONTACT_FROM`: verified Resend sender, for example `Portfolio <portfolio@example.com>`

Use `wrangler secret put RESEND_API_KEY`, then set `CONTACT_TO` and `CONTACT_FROM`
as Worker variables. The public form returns a setup-delivery error until these
are configured.

## GitHub OAuth App

Use this authorization callback URL:

```text
https://spring-dust-5c82.vikasg16777.workers.dev/auth/callback
```

The OAuth App must allow repository write access. The Worker requests
`public_repo`, appropriate for this public repository. A GitHub App with
repository-specific Contents write permission is safer if you prefer finer
permissions.

## Deploy

Install Wrangler and authenticate Cloudflare:

```powershell
npm install -g wrangler
wrangler login
cd C:\Users\vikas\OneDrive\Desktop\dashboard\worker
wrangler secret put GITHUB_CLIENT_SECRET
wrangler deploy
```

Enter the OAuth App Client Secret when prompted. After deployment, confirm the
route URLs on the deployed Worker and update `index.html` if the Worker URL
differs from `spring-dust-5c82.vikasg16777.workers.dev`.

The Worker implements:

- `/auth/login`
- `/auth/callback`
- `/auth/logout`
- `/api/session`
- `/api/resume/upload`
- `/api/projects/upload`
