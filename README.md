# TCG Tournament Hub

A production-ready Tournament Management Web Application for Trading Card Games, built on Cloudflare's edge stack.

## Stack

- **Backend**: Cloudflare Workers + [Hono](https://hono.dev) (TypeScript)
- **Database**: Cloudflare D1 (SQLite)
- **Storage**: Cloudflare R2 for deck images (falls back to Base64 / image URLs)
- **Frontend**: Native HTML5 + CSS3 + Vanilla JS (no frameworks)
- **Auth**: JWT (HS256, HMAC via Web Crypto) + PBKDF2-SHA256 password hashing

## Features

- JWT auth: log in, editable unique `username`, personal profile with match history, tournaments entered, and W/L record. User accounts are created by admins only (no public sign-up).
- Admin role middleware: create tournaments (`individual` / `team`), manage statuses, view submitted deck names + deck images, run randomized/Swiss-ish draws, record match results, mark tournaments completed.
- Registration & deck submission: individual (`deck_name` + `deck_image_url`) and team (captain enters `team_name`, teammates' usernames, each member's deck info; validates usernames exist and team size matches `max_team_members`).
- Live public dashboard: pairings, who goes first, match status, standings (auto-refreshes every 12 s).
- Hall of Fame: completed tournaments with Top 3 winners, names, deck names, and clickable deck preview images.

## Project layout

```
├── schema.sql          # D1 schema (users, tournaments, teams, team_members, registrations, decks, matches)
├── seed.sql            # Optional seed: admin account + demo tournament
├── wrangler.toml       # Workers + D1 + R2 + Pages config
├── tsconfig.json
├── package.json
├── src/
│   └── index.ts        # Hono backend: all REST endpoints
└── public/
    ├── index.html      # Semantic SPA shell (auth, dashboard, tournament list, registration modal, live view, profile, hall of fame)
    ├── style.css       # Dark gaming theme, responsive (Flexbox/Grid, no mobile overflow)
    └── app.js          # Vanilla JS: token storage, fetch, modals, toasts, image previews, dynamic rendering
```

## Setup

1. Create a D1 database and an R2 bucket (or run `wrangler d1 create tcg-tournament-db`), then copy the ids into `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "tcg-tournament-db"
database_id = "<your-d1-id>"
```

2. Install dependencies and initialize the local database:

```bash
npm install
npm run db:init          # applies schema.sql locally
npm run seed             # optional: creates admin account (alan / alanlam1129) + a demo tournament
```

3. Run locally:

```bash
npm run dev
```

4. Deploy to Cloudflare Workers + Pages:

```bash
npm run db:init:remote   # applies schema to remote D1
npm run deploy           # deploys worker and static assets (wrangler deploy)
```

## API overview

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| POST | `/api/auth/login` | – | Log in with pure member ID (`member_id`, case-insensitive) |
| POST | `/api/login` | – | Alias of `/api/auth/login` |
| GET/POST | `/api/admin/users` | Admin | List users / create user account |
| PATCH | `/api/admin/users/:id` | Admin | Edit username / reset password (unique username enforced) |
| POST | `/api/admin/members` | Admin + PIN | Member directory (default PIN: `1234`, changeable in admin dashboard) |
| POST | `/api/admin/change-pin` | Admin | Change the member directory PIN |
| GET/PATCH | `/api/auth/me` | JWT | Current user / update username |
| POST | `/api/user/change-password` | JWT | Verify old password, update to new password |
| GET | `/api/users/:id` | – | Public profile, W/L, history, disqualifications |
| GET | `/api/tournaments` | – | List all tournaments with counts |
| POST/PUT/PATCH/DELETE | `/api/tournaments[/:id]` | Admin | CRUD tournaments (`max_participants`, `reserve_slots`, `show_decks_publicly`; PUT = full config update, omitting `status` keeps the current one) |
| GET | `/api/tournaments/:id/registrations` | – | Visible to all (names + status incl. reserve); deck data + kicked_reason only for admin or when `show_decks_publicly` is on; returns `count`, `reserve_count`, `hidden`, `user_registered` |
| POST | `/api/tournaments/:id/register` | JWT | Register + submit deck(s); auto-seats active up to `max_participants`, then `reserve` up to `reserve_slots`, else 400 名額已滿; admins rejected; deck image must be uploaded |
| POST | `/api/tournaments/:id/registrations/:regId/kick` | Admin | Disqualify an entry/team with required reason |
| POST | `/api/tournaments/:id/draw` | Admin | Create next round pairings (random, excludes disqualified); UI restricts to `in_progress` tournaments |
| GET | `/api/tournaments/:id/matches` | – | Match list (live dashboard) |
| POST | `/api/tournaments/:id/matches` | Admin | Create match manually |
| PATCH/DELETE | `/api/matches/:id` | Admin | Update result (manual 先手/後手, 勝方 or draw) / delete |
| GET | `/api/leaderboard` | – | Ranking by wins (ties share rank), includes losses + games played |
| GET | `/api/hall-of-fame` | – | Completed tournaments + Top 3 |
| POST | `/api/upload` | – | Upload deck image → R2 (backed by base64) |
| GET | `/api/asset/*` | – | Serve R2 images |

## Security notes

- Set a strong random `JWT_SECRET` in `wrangler.toml` (or better, a secret via `wrangler secret put`) before production.
- `ADMIN_MEMBER_PIN` in `wrangler.toml` is optional (fallback default `1234`); the PIN is stored in the `admin_settings` table and can be changed by the admin via the dashboard.
- Passwords are hashed with PBKDF2-SHA256 (100k iterations) using Web Crypto.
- All D1 reads are normalized through safe helpers (`toRows` / `first`) so handlers never crash on empty results.
- CORS is open (`*`) for local development; restrict `origin` for production.