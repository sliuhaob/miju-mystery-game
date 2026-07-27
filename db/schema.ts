import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  phase: integer("phase").notNull().default(0),
  phaseStartedAt: integer("phase_started_at").notNull().default(0),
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
    stamp: text("stamp").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("messages_room_created_idx").on(table.roomCode, table.createdAt)],
);
