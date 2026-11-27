# CampusLoop — Green Campus Waste & Recycling Tracker

Full-stack campus sustainability tracker using **React + Vite**, **Node.js + Express**, **PostgreSQL**, **Google Maps**, and **Chart.js**. It includes a responsive dashboard, searchable bin map, issue reports with photos and map/GPS locations, housekeeping scheduling and completion with measured weights, block leaderboard, analytics, and admin tools.

For production deployment, follow [DEPLOY.md](./DEPLOY.md). It uses Vercel for the frontend, Render for the API, and Neon for PostgreSQL; the Docker database is local development only.

## Run locally

Requirements: Node.js 20+, npm, and Docker Desktop (or a local PostgreSQL 16 database).

1. In this folder, copy `.env.example` to `.env`. Replace `JWT_SECRET` with a long random value and paste your Google Maps API key into `VITE_GOOGLE_MAPS_API_KEY`. The example database URL matches the included Docker Compose service.
2. Start PostgreSQL: `docker compose up -d postgres`
3. Install dependencies: `npm install`
4. Create the tables and sample records: `npm run db:setup`
5. Start the API and React development server: `npm run dev`
6. Open `http://localhost:5173`.

The Express API runs at `http://localhost:4000`. Docker exposes its PostgreSQL service on port `5433` to avoid conflicts with a PostgreSQL installation already using port `5432`. For a local PostgreSQL installation, create a database named `campusloop` and set `DATABASE_URL` in `.env` to match your local credentials.

## Google Maps key

In Google Cloud Console, create a project, enable **Maps JavaScript API**, enable billing, and create an API key. Restrict the key to the Maps JavaScript API and to your local website referrers (`http://localhost:5173/*` and `http://127.0.0.1:5173/*`). Paste the key into `VITE_GOOGLE_MAPS_API_KEY` in `.env`, save, then restart `npm run dev`. The map is centered on Lovely Professional University, Phagwara. `DEMO_MAP_ID` is used for Advanced Marker prototyping; configure a map ID of your own for deployment.

## Demo logins

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@campusloop.demo` | `admin123` |
| Housekeeping | `housekeeping@campusloop.demo` | `clean123` |
| Student | `student@campusloop.demo` | `student123` |

Students can submit overflow, misuse, damaged-bin, or missing-bin reports. Reports can include a photo and location selected from an existing bin, the map, or browser GPS. Housekeeping and admins can schedule reports and mark them complete with actual collected weights and notes. Completing a collection updates the bin reading and records collection data and status history. Admins can manage users, add bins, and record manual fill readings. Sample values and sample locations are labelled as demo data; they are not sensor readings or surveyed bin positions.

## Project structure

- `src/` — React interface, Google Maps markers, and Chart.js visualizations
- `server/index.js` — Express REST API and JWT authentication
- `server/schema.sql` — PostgreSQL tables and indexes
- `server/setup-db.js` — idempotent demo data setup
- `docker-compose.yml` — local PostgreSQL service

## Before a campus pilot

The seed bin positions are illustrative points near the LPU campus center, not verified bin placements. Update their coordinates in `server/setup-db.js` to surveyed locations before treating them as operational. Running `npm run db:setup` updates the seeded bin coordinates. The demo credentials and secret are for local development; use managed secrets and change passwords before deployment.
