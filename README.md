<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/ce824ca2-ee55-4a40-b72c-3f176353af0a

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Production central database

The ERP production server is an Express + PostgreSQL application. Vite builds the browser UI,
and `server.ts` serves it together with the authenticated ERP API.

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `SESSION_SECRET`.
2. Create the PostgreSQL database.
3. Run `npm run db:migrate`.
4. Run `npm run build`.
5. Run `npm start`.

See [DEPLOYMENT.md](DEPLOYMENT.md) for Oracle Always Free deployment, first-start migration,
backups, upgrades, rollback, cost guardrails, and resource limits.
