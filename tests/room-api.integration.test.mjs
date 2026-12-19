import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("..", import.meta.url));

async function waitForServer(url, process, timeoutMs = 30_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (process.exitCode !== null) throw new Error(`development server exited with ${process.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("development server did not become ready");
}

async function post(base, payload) {
  const response = await fetch(`${base}/api/room`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  assert.equal(response.ok, true, data.error);
  assert.equal(data.ok, true, data.error);
  return data;
}

async function getSnapshot(base, identity) {
  const url = new URL("/api/room", base);
  url.searchParams.set("roomCode", identity.roomCode);
  url.searchParams.set("playerId", identity.playerId);
  url.searchParams.set("token", identity.token);
  const response = await fetch(url);
  const data = await response.json();
  assert.equal(response.ok, true, data.error);
  return data.snapshot;
}

test("two complete twelve-stage mysteries with six independent sessions each", { timeout: 180_000 }, async () => {
  const port = 43_000 + (process.pid % 1_000);
  const cli = path.join(project, "node_modules", "vinext", "dist", "cli.js");
  const server = spawn(process.execPath, [cli, "dev", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: path.resolve(project),
    stdio: "ignore",
    windowsHide: true,
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitForServer(base, server);
    for (const caseId of ["fog-v2", "snow-v1"]) {
    const snow = caseId === "snow-v1";
    const host = await post(base, { action: "create", name: "房主", clientVersion: "fog-v2", caseId });
    assert.equal(host.snapshot.caseVersion, caseId);
    assert.equal(host.snapshot.self.role, undefined);
    const identities = [host.identity];
    for (let index = 1; index < 6; index += 1) {
      const joined = await post(base, {
        action: "join",
        roomCode: host.identity.roomCode,
        supportsSnow: true,
        name: `玩家${index + 1}`,
        clientVersion: "fog-v2",
      });
      identities.push(joined.identity);
      await post(base, { ...joined.identity, action: "ready", ready: true, requestId: crypto.randomUUID() });
    }

    const extra = await fetch(base + "/api/room", {method:"POST",body:JSON.stringify({
      action:"join",roomCode:host.identity.roomCode,name:"溢出",clientVersion:"fog-v2",supportsSnow:true,
    })});
    assert.equal(extra.status,409);
    const startRequest = {
      ...host.identity,
      action: "start",
      requestId: crypto.randomUUID(),
    };
    const started = await post(base, startRequest);
    assert.equal(started.snapshot.started, true);
    assert.equal(started.snapshot.self.secondAct,undefined);
    assert.equal(started.snapshot.self.privateEvidence,undefined);
    assert.deepEqual(started.snapshot.players.map(p=>p.id),identities.map(i=>i.playerId));
    assert.equal(started.snapshot.players.length, 6);
    assert.equal(started.snapshot.phaseCount, 12);
    assert.equal(started.snapshot.self.role.length > 0, true);
    assert.equal(started.snapshot.players.filter((player) => player.role).length, 1);

    const repeated = await post(base, startRequest);
    assert.equal(repeated.snapshot.revision, started.snapshot.revision);
    const roles = new Set();
    const snapshots = new Map();
    for (const identity of identities) {
      const snapshot = await getSnapshot(base, identity);
      snapshots.set(identity.playerId, snapshot);
      assert.equal(snapshot.self.role.length > 0, true);
      roles.add(snapshot.self.role);
      assert.ok(!JSON.stringify(snapshot).includes("你杀了洪铎") || snapshot.self.role === "程岚");
      assert.ok(!JSON.stringify(snapshot).includes(snow ? "许雾生" : "程岚"));
      assert.equal(JSON.stringify(snapshot).includes("你就是杀死周敬潮的人") && snapshot.self.role !== "许雾生", false);
    }
    assert.equal(roles.size, 6);

    const act = (identity, action, fields = {}, requestId = crypto.randomUUID()) =>
      post(base, { ...identity, action, requestId, ...fields });
    const hostIdentity = identities[0];

    const pauseId = crypto.randomUUID();
    const paused = await act(hostIdentity, "pause", {}, pauseId);
    assert.equal(paused.snapshot.paused, true);
    const repeatedPause = await act(hostIdentity, "pause", {}, pauseId);
    assert.equal(repeatedPause.snapshot.revision, paused.snapshot.revision);
    const resumed = await act(hostIdentity, "resume");
    assert.equal(resumed.snapshot.paused, false);

    const revealedIdentity = await act(identities[1], "reveal-identity");
    assert.equal(revealedIdentity.snapshot.self.identityRevealed, true);
    const hostAfterReveal = await getSnapshot(base, hostIdentity);
    assert.equal(hostAfterReveal.players.find((player) => player.id === identities[1].playerId).role.length > 0, true);

    for (const identity of identities) await act(identity, "confirm-phase");
    let state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 1);

    for (const identity of identities) await act(identity, "confirm-phase");
    const d1Directory = path.join(project, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
    const databaseFile = readdirSync(d1Directory).find(
      (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite",
    );
    assert.ok(databaseFile, "local D1 database file was not created");
    const sqlite = new DatabaseSync(path.join(d1Directory, databaseFile));
    sqlite.exec("PRAGMA busy_timeout = 5000");
    sqlite
      .prepare("UPDATE rooms SET phase_started_at = ? WHERE code = ?")
      .run(Date.now() - 500_000, hostIdentity.roomCode);
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 2);

    for (let turn = 0; turn < 6; turn += 1) {
      state = await getSnapshot(base, hostIdentity);
      const current = identities.find((identity) => identity.playerId === state.currentTurnPlayerId);
      assert.ok(current, "current speaker must map to a live session");
      await act(current, "complete-turn");
    }
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 3);

    async function discoverRound(expectedPhase) {
      for (let index = 0; index < 9; index += 1) {
        const current = await getSnapshot(base, hostIdentity);
        assert.equal(current.phase, expectedPhase);
        const location = current.searchLocations.find(
          (item) => item.round === (expectedPhase === 3 ? 1 : 2) && item.remaining > 0,
        );
        assert.ok(location, "each undiscovered clue must have a searchable location");
        await act(identities[index % identities.length], "search", { location: location.location });
      }
      const current = await getSnapshot(base, hostIdentity);
      assert.equal(current.gate.allowed, true);
    }

    await discoverRound(3);
    let shared = 0;
    for (const identity of identities) {
      const own = await getSnapshot(base, identity);
      for (const clue of own.self.clues) {
        if (shared >= 4) break;
        await act(identity, "share-clue", { clueId: clue.id });
        shared += 1;
      }
    }
    assert.equal(shared, 4);
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 4);
    for (const identity of identities) await act(identity, "complete-question");
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 5);
    for (const identity of identities) await act(identity, "confirm-phase");
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 6);

    await discoverRound(6);
    for (const identity of identities) {
      const own = await getSnapshot(base, identity);
      for (const clue of own.self.clues.filter((item) => item.round === 2)) {
        await act(identity, "share-clue", { clueId: clue.id });
      }
    }
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 7);

    assert.equal(state.timeline.answers, undefined);
    assert.ok(state.self.secondAct);
    const timelineAnswers = snow ? {
      enter:["20:06","蓝幕"], impact:["20:08","风声"], pass:["20:10","检修灯"],
      speech:["20:12","独唱"], voice:["20:14","落雪"], bow:["20:16","谢幕"],
    } : {
      tea: ["22:30", "22:10"],
      shot: ["22:40", "22:20"],
      photo: ["22:41", "22:21"],
      telegram: ["22:46", "22:26"],
      clock: ["23:00", "22:40"],
      witness: ["23:03", "22:43"],
    };
    for (const [eventId, [standardSlot, clockSlot]] of Object.entries(timelineAnswers)) {
      await Promise.all([
        act(hostIdentity, "move-timeline", { eventId, standardSlot }),
        act(identities[1], "move-timeline", { eventId, clockSlot }),
      ]);
    }
    const placed = await getSnapshot(base, hostIdentity);
    for (const row of placed.timeline.placements) {
      assert.deepEqual([row.standardSlot, row.clockSlot], timelineAnswers[row.eventId]);
    }
    await act(hostIdentity, "submit-timeline");
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 8);

    for (const identity of identities) await act(identity, "reveal-evidence");
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 9);
    for (let turn = 0; turn < 6; turn += 1) {
      state = await getSnapshot(base, hostIdentity);
      const current = identities.find((identity) => identity.playerId === state.currentTurnPlayerId);
      assert.ok(current);
      await act(current, "complete-turn");
    }
    state = (await act(hostIdentity, "advance")).snapshot;
    assert.equal(state.phase, 10);
    assert.equal(state.truth, undefined);

    const roleSessions = new Map();
    for (const identity of identities) {
      const current = await getSnapshot(base, identity);
      roleSessions.set(current.self.role, identity);
    }
    const culprit = roleSessions.get(snow ? "程岚" : "许雾生");
    assert.ok(culprit);
    for (const identity of identities) {
      state = (
        await act(identity, "submit-deduction", {
          suspectPlayerId: culprit.playerId,
          weapon: snow ? "铜质奖杯" : "改装信号枪",
          escapeMethod: snow ? "布景检修门" : "潮汐暗渠",
          deathTime: snow ? "20:08" : "标准时间 22:40",
          letterAuthorPlayerId: snow ? roleSessions.get("陆北").playerId : culprit.playerId,
        })
      ).snapshot;
    }
    assert.equal(state.phase, 11);
    assert.equal(state.result.score, 100);
    assert.equal(state.result.outcome, snow ? "curtain-call" : "fog-cleared");
    assert.equal(state.truth.murderer, snow ? "程岚" : "许雾生");
    assert.equal(state.solution.length, 5);
    assert.equal(Object.keys(state.timeline.answers).length, 6);
    assert.equal(state.reviewRoles.length, 6);
    sqlite.close();
    }
  } finally {
    server.kill();
  }
});
