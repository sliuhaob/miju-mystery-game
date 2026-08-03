export type RoomRow = {
  code: string;
  case_version: string;
  phase: number;
  phase_started_at: number;
  phase_ends_at: number;
  paused_at: number | null;
  paused_total_ms: number;
  hint_level: number;
  turn_index: number;
  turn_ends_at: number;
  revision: number;
  final_score: number | null;
  outcome: string | null;
  ended_at: number | null;
  started: number;
  expires_at: number;
};

export type PlayerRow = {
  id: string;
  room_code: string;
  token: string;
  name: string;
  ready: number;
  is_host: number;
  role_index: number;
  clue_ids: string;
  vote_target: string | null;
  identity_revealed: number;
  last_confirmed_phase: number;
  reserved_secret: number;
  last_seen_at: number;
};

export type MessageRow = {
  id: string;
  speaker: "host" | "player";
  sender: string;
  text: string;
  kind: string;
  payload_json: string | null;
  stamp: string;
};

export const roomLifetimeMs = 6 * 60 * 60 * 1000;
let schemaReady: Promise<unknown> | undefined;
let lastCleanupAt = 0;

export function database() {
  const db = (
    globalThis as typeof globalThis & {
      __MIJU_WORKER_ENV__?: { DB?: D1Database };
    }
  ).__MIJU_WORKER_ENV__?.DB;
  if (!db) throw new Error("房间数据库尚未连接。");
  return db;
}

const createStatements = [
  `CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY NOT NULL,
    case_version TEXT DEFAULT 'fog-v1' NOT NULL,
    phase INTEGER DEFAULT 0 NOT NULL,
    phase_started_at INTEGER DEFAULT 0 NOT NULL,
    phase_ends_at INTEGER DEFAULT 0 NOT NULL,
    paused_at INTEGER,
    paused_total_ms INTEGER DEFAULT 0 NOT NULL,
    hint_level INTEGER DEFAULT 0 NOT NULL,
    turn_index INTEGER DEFAULT 0 NOT NULL,
    turn_ends_at INTEGER DEFAULT 0 NOT NULL,
    revision INTEGER DEFAULT 0 NOT NULL,
    final_score INTEGER,
    outcome TEXT,
    ended_at INTEGER,
    started INTEGER DEFAULT 0 NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY NOT NULL,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    ready INTEGER DEFAULT 0 NOT NULL,
    is_host INTEGER DEFAULT 0 NOT NULL,
    role_index INTEGER NOT NULL,
    clue_ids TEXT DEFAULT '[]' NOT NULL,
    vote_target TEXT,
    identity_revealed INTEGER DEFAULT 0 NOT NULL,
    last_confirmed_phase INTEGER DEFAULT -1 NOT NULL,
    reserved_secret INTEGER DEFAULT 0 NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY NOT NULL,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT,
    speaker TEXT NOT NULL,
    sender TEXT NOT NULL,
    text TEXT NOT NULL,
    kind TEXT DEFAULT 'chat' NOT NULL,
    payload_json TEXT,
    stamp TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS room_clues (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    clue_id TEXT NOT NULL,
    round INTEGER NOT NULL,
    location_id TEXT NOT NULL,
    discovered_by TEXT,
    discovered_at INTEGER,
    shared_at INTEGER,
    shared_by TEXT,
    PRIMARY KEY (room_code, clue_id)
  )`,
  `CREATE TABLE IF NOT EXISTS player_evidence (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    evidence_id TEXT NOT NULL,
    revealed_at INTEGER,
    forced INTEGER DEFAULT 0 NOT NULL,
    PRIMARY KEY (room_code, player_id, evidence_id)
  )`,
  `CREATE TABLE IF NOT EXISTS phase_submissions (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    phase INTEGER NOT NULL,
    kind TEXT NOT NULL,
    payload_json TEXT DEFAULT '{}' NOT NULL,
    submitted_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, player_id, phase, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS timeline_placements (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    event_id TEXT NOT NULL,
    standard_slot TEXT DEFAULT '' NOT NULL,
    clock_slot TEXT DEFAULT '' NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, event_id)
  )`,
  `CREATE TABLE IF NOT EXISTS deductions (
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    suspect_player_id TEXT NOT NULL,
    weapon TEXT NOT NULL,
    escape_method TEXT NOT NULL,
    death_time TEXT NOT NULL,
    letter_author_player_id TEXT NOT NULL,
    submitted_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, player_id)
  )`,
  `CREATE TABLE IF NOT EXISTS room_events (
    id TEXT PRIMARY KEY NOT NULL,
    room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
    player_id TEXT,
    event_type TEXT NOT NULL,
    payload_json TEXT,
    created_at INTEGER NOT NULL
  )`,
];

const indexes = [
  "CREATE INDEX IF NOT EXISTS players_room_code_idx ON players(room_code)",
  "CREATE INDEX IF NOT EXISTS players_last_seen_idx ON players(last_seen_at)",
  "CREATE INDEX IF NOT EXISTS messages_room_created_idx ON messages(room_code, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_room_clues_location ON room_clues(room_code, round, location_id)",
  "CREATE INDEX IF NOT EXISTS idx_room_clues_discovered_by ON room_clues(room_code, discovered_by)",
  "CREATE INDEX IF NOT EXISTS idx_player_evidence_room_revealed ON player_evidence(room_code, revealed_at)",
  "CREATE INDEX IF NOT EXISTS idx_phase_submissions_progress ON phase_submissions(room_code, phase, kind)",
  "CREATE INDEX IF NOT EXISTS idx_deductions_room ON deductions(room_code)",
  "CREATE INDEX IF NOT EXISTS idx_room_events_room_created ON room_events(room_code, created_at)",
];

const requiredColumns = {
  rooms: [
    ["case_version", "TEXT DEFAULT 'fog-v1' NOT NULL"],
    ["phase_ends_at", "INTEGER DEFAULT 0 NOT NULL"],
    ["paused_at", "INTEGER"],
    ["paused_total_ms", "INTEGER DEFAULT 0 NOT NULL"],
    ["hint_level", "INTEGER DEFAULT 0 NOT NULL"],
    ["turn_index", "INTEGER DEFAULT 0 NOT NULL"],
    ["turn_ends_at", "INTEGER DEFAULT 0 NOT NULL"],
    ["revision", "INTEGER DEFAULT 0 NOT NULL"],
    ["final_score", "INTEGER"],
    ["outcome", "TEXT"],
    ["ended_at", "INTEGER"],
  ],
  players: [
    ["clue_ids", "TEXT DEFAULT '[]' NOT NULL"],
    ["vote_target", "TEXT"],
    ["identity_revealed", "INTEGER DEFAULT 0 NOT NULL"],
    ["last_confirmed_phase", "INTEGER DEFAULT -1 NOT NULL"],
    ["reserved_secret", "INTEGER DEFAULT 0 NOT NULL"],
  ],
  messages: [
    ["kind", "TEXT DEFAULT 'chat' NOT NULL"],
    ["payload_json", "TEXT"],
  ],
} satisfies Record<string, [string, string][]>;

export async function ensureSchema(db: D1Database) {
  schemaReady ??= (async () => {
    await db.prepare("PRAGMA foreign_keys = ON").run();
    await db.batch(createStatements.map((sql) => db.prepare(sql)));
    for (const [table, columns] of Object.entries(requiredColumns)) {
      const result = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
      const existing = new Set(result.results.map((column) => column.name));
      const migrations = columns
        .filter(([name]) => !existing.has(name))
        .map(([name, definition]) =>
          db.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`),
        );
      if (migrations.length) await db.batch(migrations);
    }
    await db.batch(indexes.map((sql) => db.prepare(sql)));
    await db.prepare("PRAGMA optimize").run();
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
}

export async function cleanupExpiredRooms(db: D1Database) {
  const now = Date.now();
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  await db.prepare("DELETE FROM rooms WHERE expires_at < ?").bind(now).run();
}

export async function findRoom(db: D1Database, code: string) {
  return db
    .prepare(
      `SELECT code, COALESCE(case_version, 'fog-v1') AS case_version, phase,
       phase_started_at, phase_ends_at, paused_at, paused_total_ms, hint_level,
       turn_index, turn_ends_at, revision, final_score, outcome, ended_at,
       started, expires_at FROM rooms WHERE code = ?`,
    )
    .bind(code)
    .first<RoomRow>();
}

export async function authenticate(
  db: D1Database,
  code: string,
  playerId: string,
  playerToken: string,
) {
  if (!code || !playerId || !playerToken) return null;
  return db
    .prepare(
      `SELECT id, room_code, token, name, ready, is_host, role_index, clue_ids,
       vote_target, identity_revealed, last_confirmed_phase, reserved_secret, last_seen_at
       FROM players WHERE room_code = ? AND id = ? AND token = ?`,
    )
    .bind(code, playerId, playerToken)
    .first<PlayerRow>();
}

export async function listPlayers(db: D1Database, code: string) {
  return (
    await db
      .prepare(
        `SELECT id, room_code, token, name, ready, is_host, role_index, clue_ids,
         vote_target, identity_revealed, last_confirmed_phase, reserved_secret, last_seen_at
         FROM players WHERE room_code = ? ORDER BY role_index ASC`,
      )
      .bind(code)
      .all<PlayerRow>()
  ).results;
}

function messageStamp() {
  return new Date().toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export async function addMessage(
  db: D1Database,
  code: string,
  speaker: "host" | "player",
  sender: string,
  text: string,
  playerId: string | null = null,
  kind = "chat",
  payload: unknown = null,
) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO messages
       (id, room_code, player_id, speaker, sender, text, kind, payload_json, stamp, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      code,
      playerId,
      speaker,
      sender,
      text,
      kind,
      payload === null ? null : JSON.stringify(payload),
      messageStamp(),
      now,
    )
    .run();
}

export async function bumpRoom(db: D1Database, code: string, now = Date.now()) {
  await db
    .prepare(
      "UPDATE rooms SET revision = revision + 1, updated_at = ?, expires_at = ? WHERE code = ?",
    )
    .bind(now, now + roomLifetimeMs, code)
    .run();
}
