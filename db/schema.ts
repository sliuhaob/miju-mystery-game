import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  caseVersion: text("case_version").notNull().default("fog-v1"),
  phase: integer("phase").notNull().default(0),
  phaseStartedAt: integer("phase_started_at").notNull().default(0),
  phaseEndsAt: integer("phase_ends_at").notNull().default(0),
  pausedAt: integer("paused_at"),
  pausedTotalMs: integer("paused_total_ms").notNull().default(0),
  hintLevel: integer("hint_level").notNull().default(0),
  turnIndex: integer("turn_index").notNull().default(0),
  turnEndsAt: integer("turn_ends_at").notNull().default(0),
  revision: integer("revision").notNull().default(0),
  finalScore: integer("final_score"),
  outcome: text("outcome"),
  endedAt: integer("ended_at"),
  started: integer("started", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(),
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    name: text("name").notNull(),
    ready: integer("ready", { mode: "boolean" }).notNull().default(false),
    isHost: integer("is_host", { mode: "boolean" }).notNull().default(false),
    roleIndex: integer("role_index").notNull(),
    clueIds: text("clue_ids").notNull().default("[]"),
    voteTarget: text("vote_target"),
    identityRevealed: integer("identity_revealed", { mode: "boolean" })
      .notNull()
      .default(false),
    lastConfirmedPhase: integer("last_confirmed_phase").notNull().default(-1),
    reservedSecret: integer("reserved_secret", { mode: "boolean" }).notNull().default(false),
    lastSeenAt: integer("last_seen_at").notNull(),
  },
  (table) => [
    index("players_room_code_idx").on(table.roomCode),
    index("players_last_seen_idx").on(table.lastSeenAt),
  ],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    playerId: text("player_id"),
    speaker: text("speaker", { enum: ["host", "player"] }).notNull(),
    sender: text("sender").notNull(),
    text: text("text").notNull(),
    kind: text("kind").notNull().default("chat"),
    payloadJson: text("payload_json"),
    stamp: text("stamp").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("messages_room_created_idx").on(table.roomCode, table.createdAt)],
);

export const roomClues = sqliteTable(
  "room_clues",
  {
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    clueId: text("clue_id").notNull(),
    round: integer("round").notNull(),
    locationId: text("location_id").notNull(),
    discoveredBy: text("discovered_by"),
    discoveredAt: integer("discovered_at"),
    sharedAt: integer("shared_at"),
    sharedBy: text("shared_by"),
  },
  (table) => [
    primaryKey({ columns: [table.roomCode, table.clueId] }),
    index("idx_room_clues_location").on(table.roomCode, table.round, table.locationId),
    index("idx_room_clues_discovered_by").on(table.roomCode, table.discoveredBy),
  ],
);

export const playerEvidence = sqliteTable(
  "player_evidence",
  {
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    playerId: text("player_id").notNull(),
    evidenceId: text("evidence_id").notNull(),
    revealedAt: integer("revealed_at"),
    forced: integer("forced", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.roomCode, table.playerId, table.evidenceId] }),
    index("idx_player_evidence_room_revealed").on(table.roomCode, table.revealedAt),
  ],
);

export const phaseSubmissions = sqliteTable(
  "phase_submissions",
  {
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    playerId: text("player_id").notNull(),
    phase: integer("phase").notNull(),
    kind: text("kind").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    submittedAt: integer("submitted_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomCode, table.playerId, table.phase, table.kind] }),
    index("idx_phase_submissions_progress").on(table.roomCode, table.phase, table.kind),
  ],
);

export const timelinePlacements = sqliteTable(
  "timeline_placements",
  {
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(),
    standardSlot: text("standard_slot").notNull().default(""),
    clockSlot: text("clock_slot").notNull().default(""),
    updatedBy: text("updated_by").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.roomCode, table.eventId] })],
);

export const deductions = sqliteTable(
  "deductions",
  {
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    playerId: text("player_id").notNull(),
    suspectPlayerId: text("suspect_player_id").notNull(),
    weapon: text("weapon").notNull(),
    escapeMethod: text("escape_method").notNull(),
    deathTime: text("death_time").notNull(),
    letterAuthorPlayerId: text("letter_author_player_id").notNull(),
    submittedAt: integer("submitted_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomCode, table.playerId] }),
    index("idx_deductions_room").on(table.roomCode),
  ],
);

export const roomEvents = sqliteTable(
  "room_events",
  {
    id: text("id").primaryKey(),
    roomCode: text("room_code")
      .notNull()
      .references(() => rooms.code, { onDelete: "cascade" }),
    playerId: text("player_id"),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_room_events_room_created").on(table.roomCode, table.createdAt)],
);
