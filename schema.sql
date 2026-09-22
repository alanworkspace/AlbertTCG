CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('individual', 'team', 'three_decks')),
  max_team_members INTEGER DEFAULT 1,
  max_participants INTEGER,
  reserve_slots INTEGER NOT NULL DEFAULT 0,
  show_decks_publicly INTEGER NOT NULL DEFAULT 0,
  is_deck_locked INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'registration', 'in_progress', 'completed')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_name TEXT NOT NULL,
  tournament_id INTEGER NOT NULL,
  captain_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
  FOREIGN KEY (captain_id) REFERENCES users(id),
  UNIQUE (team_name, tournament_id)
);

CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  tournament_id INTEGER NOT NULL,
  team_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reserve', 'disqualified')),
  kicked_reason TEXT,
  registered_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
  FOREIGN KEY (team_id) REFERENCES teams(id),
  UNIQUE (user_id, tournament_id)
);

CREATE TABLE IF NOT EXISTS decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL,
  deck_name TEXT NOT NULL,
  deck_image_url TEXT,
  slot INTEGER NOT NULL DEFAULT 1,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  UNIQUE (registration_id, slot)
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  player_1_id INTEGER,
  player_2_id INTEGER,
  team_1_id INTEGER,
  team_2_id INTEGER,
  first_player_id INTEGER,
  winner_id INTEGER,
  winner_team_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  table_number INTEGER,
  time_slot TEXT,
  bracket_slot TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
  FOREIGN KEY (player_1_id) REFERENCES users(id),
  FOREIGN KEY (player_2_id) REFERENCES users(id),
  FOREIGN KEY (team_1_id) REFERENCES teams(id),
  FOREIGN KEY (team_2_id) REFERENCES teams(id),
  FOREIGN KEY (first_player_id) REFERENCES users(id),
  FOREIGN KEY (winner_id) REFERENCES users(id),
  FOREIGN KEY (winner_team_id) REFERENCES teams(id)
);

CREATE TABLE IF NOT EXISTS tournament_config (
  tournament_id INTEGER PRIMARY KEY,
  bracket_type TEXT NOT NULL DEFAULT 'round_robin' CHECK (bracket_type IN ('round_robin', 'single_elim', 'double_elim')),
  seed_order TEXT NOT NULL DEFAULT '[]',
  schedule_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_member_id ON users(member_id);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status);
CREATE INDEX IF NOT EXISTS idx_registrations_tournament ON registrations(tournament_id);
CREATE INDEX IF NOT EXISTS idx_registrations_user ON registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_decks_registration ON decks(registration_id);
CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_matches_round ON matches(tournament_id, round_number);
INSERT OR IGNORE INTO users (username, member_id, password_hash, role) 
VALUES ('alan', 'alan', 'alanlam1129', 'admin');

-- ------------------------------------------------------------------
-- Migration: `decks.slot` (used by the three_decks format) is declared
-- in the decks CREATE TABLE above for fresh installs. For databases
-- created before that column existed, recreate the decks table
-- (preserving existing rows) so the app's d.slot queries never fail.
-- This block is safe to run on fresh installs (empty copy) and on
-- databases that already have the column.
-- NOTE: keep the column list below in sync with the decks CREATE TABLE
-- above. Existing rows keep their data; slot = 1 for legacy single-deck
-- rows, and ROW_NUMBER() reproduces each registration's slot sequence
-- (1..3 for three_decks) so re-running schema.sql is harmless.
-- ------------------------------------------------------------------
ALTER TABLE decks RENAME TO decks_legacy_mig;
CREATE TABLE decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL,
  deck_name TEXT NOT NULL,
  deck_image_url TEXT,
  slot INTEGER NOT NULL DEFAULT 1,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  UNIQUE (registration_id, slot)
);
INSERT INTO decks (id, registration_id, deck_name, deck_image_url, slot, submitted_at)
  SELECT id, registration_id, deck_name, deck_image_url,
         ROW_NUMBER() OVER (PARTITION BY registration_id ORDER BY id),
         submitted_at
  FROM decks_legacy_mig;
DROP TABLE decks_legacy_mig;
CREATE INDEX IF NOT EXISTS idx_decks_registration ON decks(registration_id);

-- ------------------------------------------------------------------
-- Migration: `matches` gains table_number / time_slot / bracket_slot
-- (桌號／時間段／賽程樹位置), used by the visual bracket & schedule
-- editor. Recreate the table preserving existing rows; the new columns
-- default to NULL. Safe on fresh installs (empty copy) and idempotent
-- on re-run.
-- NOTE: keep the column list below in sync with the matches CREATE
-- TABLE above (see line ~73). New columns are intentionally NOT copied
-- (they default to NULL) so legacy databases can be upgraded.
-- ------------------------------------------------------------------
ALTER TABLE matches RENAME TO matches_legacy_mig;
CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  player_1_id INTEGER,
  player_2_id INTEGER,
  team_1_id INTEGER,
  team_2_id INTEGER,
  first_player_id INTEGER,
  winner_id INTEGER,
  winner_team_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  table_number INTEGER,
  time_slot TEXT,
  bracket_slot TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
  FOREIGN KEY (player_1_id) REFERENCES users(id),
  FOREIGN KEY (player_2_id) REFERENCES users(id),
  FOREIGN KEY (team_1_id) REFERENCES teams(id),
  FOREIGN KEY (team_2_id) REFERENCES teams(id),
  FOREIGN KEY (first_player_id) REFERENCES users(id),
  FOREIGN KEY (winner_id) REFERENCES users(id),
  FOREIGN KEY (winner_team_id) REFERENCES teams(id)
);
INSERT INTO matches (id, tournament_id, round_number, player_1_id, player_2_id, team_1_id, team_2_id,
                     first_player_id, winner_id, winner_team_id, status, created_at, updated_at)
  SELECT id, tournament_id, round_number, player_1_id, player_2_id, team_1_id, team_2_id,
         first_player_id, winner_id, winner_team_id, status, created_at, updated_at
  FROM matches_legacy_mig;
DROP TABLE matches_legacy_mig;
CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_matches_round ON matches(tournament_id, round_number);
CREATE INDEX IF NOT EXISTS idx_matches_bracket_slot ON matches(tournament_id, bracket_slot);