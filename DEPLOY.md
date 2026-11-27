# Deploy CampusLoop

This project uses a React/Vite frontend, an Express API, and PostgreSQL. For a Vercel deployment, use Vercel for the frontend, Render for the Express API, and Neon for managed PostgreSQL. Docker Compose is for local development; the deployed API cannot connect to the database on your computer.

## 1. Push the latest files to GitHub

From the project folder, commit and push the deployment notes and `.env.example`:

```powershell
git add .env.example DEPLOY.md
git commit -m "Add deployment setup guide"
git push
```

Never add `.env` to GitHub. It contains local secrets and is ignored by Git.

## 2. Create a hosted PostgreSQL database

Create a PostgreSQL project on Neon and copy its connection string. Keep it private. Put it in your local `.env` as `DATABASE_URL`, replacing the local Docker URL, then run `npm run db:setup` from PowerShell. This creates the tables and demo accounts in the hosted database.

## 3. Deploy the frontend to Vercel

In Vercel, import the GitHub repository `Abhinesh17/Campus-loop`. Use the repository root, Vite framework preset, build command `npm run build`, and output directory `dist`. Deploy once to get the site's `*.vercel.app` URL. The API connection can be added after deploying the backend.

## 4. Deploy the API to Render

Create a Render **Web Service** from the same GitHub repository and `main` branch. Use:

- Build command: `npm install`
- Start command: `npm start`

Add these environment variables in Render's service settings:

- `DATABASE_URL`: the Neon connection string
- `JWT_SECRET`: a new long random secret (do not reuse the local example)
- `CLIENT_ORIGIN`: the exact Vercel site origin, such as `https://your-project.vercel.app` (no trailing slash)

Copy the deployed Render service URL, such as `https://your-api.onrender.com`.

## 5. Connect Vercel to the API and Google Maps

In Vercel **Project → Settings → Environment Variables**, add:

- `VITE_API_URL`: the Render service URL, with no trailing slash
- `VITE_GOOGLE_MAPS_API_KEY`: your Google Maps browser key
- `VITE_GOOGLE_MAP_ID`: your map ID, or `DEMO_MAP_ID` for prototyping

Redeploy the Vercel project after saving these values. In Google Cloud Console, restrict the Maps key to the Maps JavaScript API and your Vercel site's referrer (`https://your-project.vercel.app/*`).

## 6. Sign in

Use the demo accounts printed by `npm run db:setup`:

- Admin: `admin@campusloop.demo` / `admin123`
- Housekeeping: `housekeeping@campusloop.demo` / `clean123`
- Student: `student@campusloop.demo` / `student123`

Change these passwords before using the site with real users.

## Photo upload note

The API currently saves uploaded report photos on its local filesystem. Render's default filesystem is ephemeral, so uploaded files may disappear when the service restarts or redeploys. For a lasting deployment, connect an object-storage service for photos before relying on report attachments.
