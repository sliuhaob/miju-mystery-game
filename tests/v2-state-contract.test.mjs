import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("V2 migration is additive and covers every durable room state", async () => {
  const [migration, schema, repository] = await Promise.all([
    readFile(new URL("../drizzle/0002_unusual_gauntlet.sql", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/room-repository.ts", import.meta.url), "utf8"),
  ]);
  for (const table of [
    "room_clues",
    "player_evidence",
    "phase_submissions",
    "timeline_placements",
    "deductions",
    "room_events",
  ]) {
    assert.match(migration, new RegExp("CREATE TABLE `" + table + "`"));
    assert.match(repository, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  for (const column of ["case_version", "phase_ends_at", "paused_at", "revision", "final_score", "identity_revealed"]) {
    assert.match(migration, new RegExp(column));
    assert.match(schema, new RegExp(column));
  }
  assert.doesNotMatch(migration, /DROP TABLE|DROP COLUMN|DELETE FROM/i);
  assert.match(migration, /PRAGMA optimize/);
  assert.match(schema, /onDelete: "cascade"/);
});

test("server state machine exposes the complete twelve-phase action contract", async () => {
  const [route, machine, snapshot, hook] = await Promise.all([
    readFile(new URL("../app/api/room/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/room-machine.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/room-snapshot.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/useMultiplayerRoom.ts", import.meta.url), "utf8"),
  ]);
  for (const action of [
    "confirm-phase",
    "reveal-identity",
    "search",
    "share-clue",
    "complete-turn",
    "move-timeline",
    "submit-timeline",
    "reveal-evidence",
    "reserve-secret",
    "submit-deduction",
    "pause",
    "resume",
  ]) assert.match(route, new RegExp(`action === "${action}"`));

  assert.match(route, /INSERT OR IGNORE INTO room_events/);
  assert.match(route, /case_version/);
  assert.match(machine, /phaseEndsAt/);
  assert.match(machine, /maybeTick/);
  assert.match(machine, /TURN_DURATION_SEC/);
  assert.match(machine, /calculateResult/);
  assert.match(snapshot, /truth: review \? truth : undefined/);
  assert.match(snapshot, /discovered_by === recipientId/);
  assert.match(snapshot, /identity_revealed/);
  assert.match(hook, /crypto\.randomUUID\(\)/);
  assert.match(hook, /window\.localStorage/);
});
