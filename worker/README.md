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

## GitHub OAuth App

Use this authorization callback URL:

```text
https://spring-dust-5c82.vikasg16777.workers.dev/auth/callback
```

The OAuth App must have the repository write scope. The Worker requests `repo`,
which includes private-repository access and is broader than needed for a
public repository. For a public repository, a GitHub App with Contents write
permission is safer. If using this OAuth App, review the repository/credential
permissions carefully.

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
