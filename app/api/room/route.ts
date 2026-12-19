import { phases as legacyPhases } from "../../game/fog-v1-public";
import { CASE_VERSION, PLAYER_COUNT, phaseSubmissionKinds, searchRoundsByPhase } from "../../game/phase-rules";
import { legacyClueRounds } from "./fog-private";
import {
  advanceIfAllowed,
  calculateResult,
  completeTurn,
  maybeTick,
  pauseRoom,
  phaseGate,
  resumeRoom,
  seedV2Game,
} from "./room-machine";
import {
  addMessage,
  authenticate,
  bumpRoom,
  cleanupExpiredRooms,
  database,
  ensureSchema,
  findRoom,
  listPlayers,
  roomLifetimeMs,
  type PlayerRow,
  type RoomRow,
} from "./room-repository";
import { roomSnapshot } from "./room-snapshot";
import { caseId } from "../../game/library";
import { investigate } from "./solo-engine";
import { mystery } from "./mysteries";

export const runtime = "edge";

function corsHeaders(request: Request) {
  const origin = request.headers.get("Origin") || "";
  const allowed =
    origin === "https://sliuhaob.github.io" ||
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:");
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "https://sliuhaob.github.io",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
}

function json(request: Request, data: unknown, status = 200) {
  return Response.json(data, { status, headers: corsHeaders(request) });
}

function fail(request: Request, message: string, status = 400) {
  return json(request, { ok: false, error: message }, status);
}

function cleanName(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 12);
}

function cleanCode(value: unknown) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function cleanText(value: unknown, length: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, length);
}

function parseLegacyClueIds(value: string) {
  try {
    const parsed = JSON.parse(value || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === "string" && legacyClueRounds.has(id),
    );
  } catch {
    return [];
  }
}

function roomCode() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function sessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hostReply(name: string, message: string, phase: number, version: string) {
  const { phaseHints } = mystery(version);
  if (/规则|能不能|可以说|撒谎|隐瞒/.test(message)) {
    return `${name}，可以隐瞒角色本中的秘密，也可以拒绝回答；不能编造角色本中不存在的人物、行动或证据。`;
  }
  if (/身份|公开/.test(message)) {
    return `${name}，开局后可以主动公开身份。公开操作不可撤回，但你的秘密、角色本和未公开私证仍只对本人可见。`;
  }
  if (version === "snow-v1") {
    return name + "，" + phaseHints[phase]?.[/提示|卡住/.test(message) ? 1 : 0];
  }
  if (/时间|钟|22[:：]?40|不在场/.test(message)) {
    return `${name}，先标记每条记录使用的是钟楼机械钟还是标准电报时间；不要默认两个 22:40 是同一时刻。`;
  }
  if (/密室|暗门|怎么出去|反锁/.test(message)) {
    return `${name}，正门反锁只证明无人经过正门。暗渠是否存在、能否通行、是否被使用，需要三组证据分别证明。`;
  }
  if (/凶器|枪|击针|发条/.test(message)) {
    return `${name}，先判断死者掌中的零件是否属于怀表，再检查它与哪种被改装机械吻合。`;
  }
  if (/提示|卡住|不会|没思路/.test(message)) {
    return `${name}，当前阶段提示：${phaseHints[phase]?.[0] ?? "回到已经公开的事实，区分亲眼所见与转述。"}`;
  }
  return `${name}，这条观点已记录。请补充它对应的具体线索，并说明使用的是哪一种时间来源。`;
}

async function createRoom(request: Request, db: D1Database, body: Record<string, unknown>) {
  const name = cleanName(body.name);
  if (!name) return fail(request, "先给自己取一个昵称。");
  const caseVersion = cleanText(body.clientVersion, 20) === CASE_VERSION ? caseId(body.caseId) : "fog-v1";

  let code = "";
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = roomCode();
    if (!(await findRoom(db, candidate))) {
      code = candidate;
      break;
    }
  }
  if (!code) return fail(request, "暂时无法生成房间码，请重试。", 503);

  const now = Date.now();
  const playerId = crypto.randomUUID();
  const playerToken = sessionToken();
  await db.batch([
    db
      .prepare(
        `INSERT INTO rooms
         (code, case_version, phase, phase_started_at, phase_ends_at, started,
          created_at, updated_at, expires_at)
         VALUES (?, ?, 0, 0, 0, 0, ?, ?, ?)`,
      )
      .bind(code, caseVersion, now, now, now + roomLifetimeMs),
    db
      .prepare(
        `INSERT INTO players
         (id, room_code, token, name, ready, is_host, role_index, last_seen_at)
         VALUES (?, ?, ?, ?, 1, 1, 0, ?)`,
      )
      .bind(playerId, code, playerToken, name, now),
  ]);

  return json(request, {
    ok: true,
    identity: { mode: "host", roomCode: code, playerId, token: playerToken, name },
    snapshot: await roomSnapshot(db, code, playerId),
  });
}

async function joinRoom(request: Request, db: D1Database, body: Record<string, unknown>) {
  const code = cleanCode(body.roomCode);
  const name = cleanName(body.name);
  if (code.length !== 6) return fail(request, "请输入正确的 6 位房间码。");
  if (!name) return fail(request, "先给自己取一个昵称。");
  const room = await findRoom(db, code);
  if (!room || room.expires_at < Date.now()) {
    return fail(request, "没有找到这个房间，请让房主重新分享最新链接。", 404);
  }
  if (room.started) return fail(request, "本局已经开场；请使用原设备或原会话链接恢复座位。", 409);
  if (room.case_version !== "fog-v1" && (cleanText(body.clientVersion, 20) !== CASE_VERSION ||
      (room.case_version === "snow-v1" && body.supportsSnow !== true))) {
    return fail(request, "你的页面版本较旧，请刷新后重新加入。", 426);
  }
  const players = await listPlayers(db, code);
  if (players.length >= PLAYER_COUNT) return fail(request, "这个房间已经坐满了。", 409);

  const usedSeats = new Set(players.map((player) => player.role_index));
  const seatIndex = Array.from({ length: PLAYER_COUNT }, (_, index) => index).find(
    (index) => !usedSeats.has(index),
  );
  const now = Date.now();
  const playerId = crypto.randomUUID();
  const playerToken = sessionToken();
  const joined = await db.batch([
    db
      .prepare(
        `INSERT INTO players
         (id, room_code, token, name, ready, is_host, role_index, last_seen_at)
         SELECT ?, ?, ?, ?, 0, 0, ?, ? WHERE EXISTS (SELECT 1 FROM rooms WHERE code = ? AND started = 0) AND (SELECT COUNT(*) FROM players WHERE room_code = ?) < 6`,
      )
      .bind(playerId, code, playerToken, name, seatIndex ?? players.length, now, code, code),
    db
      .prepare("UPDATE rooms SET revision = revision + 1, updated_at = ?, expires_at = ? WHERE code = ?")
      .bind(now, now + roomLifetimeMs, code),
  ]);
  if (!joined[0].meta.changes) return fail(request, "房间已经坐满或已开场。", 409);
  return json(request, {
    ok: true,
    identity: { mode: "guest", roomCode: code, playerId, token: playerToken, name },
    snapshot: await roomSnapshot(db, code, playerId),
  });
}

async function claimRequest(
  db: D1Database,
  room: RoomRow,
  player: PlayerRow,
  action: string,
  requestId: string,
) {
  if (room.case_version === "fog-v1") return true;
  if (!requestId) throw new Error("写操作缺少 requestId，请刷新页面后重试。");
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO room_events
       (id, room_code, player_id, event_type, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(requestId, room.code, player.id, action, JSON.stringify({ action }), Date.now())
    .run();
  return Number(result.meta.changes ?? 0) > 0;
}

async function startLegacyGame(db: D1Database, room: RoomRow) {
  const players = await listPlayers(db, room.code);
  const order = Array.from({ length: PLAYER_COUNT }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    const swap = Math.floor(random * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  const now = Date.now();
  await db.batch([
    ...players.map((player, index) =>
      db.prepare("UPDATE players SET role_index = ?, ready = 1 WHERE id = ?").bind(order[index], player.id),
    ),
    db
      .prepare(
        "UPDATE rooms SET started = 1, phase = 0, phase_started_at = ?, revision = revision + 1 WHERE code = ?",
      )
      .bind(now, room.code),
  ]);
  await addMessage(db, room.code, "host", "主持人 · 乌鸦", legacyPhases[0].text, null, "story-event");
}

async function legacyAction(
  request: Request,
  db: D1Database,
  body: Record<string, unknown>,
  action: string,
  room: RoomRow,
  player: PlayerRow,
) {
  if (action === "search") {
    const clueId = cleanText(body.clueId, 40);
    const clueRound = legacyClueRounds.get(clueId);
    if (room.phase !== 2 && room.phase !== 4) return fail(request, "当前不是搜证环节。", 409);
    if (!clueRound || clueRound !== (room.phase === 2 ? 1 : 2)) {
      return fail(request, "这条线索不属于当前搜证轮次。", 409);
    }
    const clueIds = parseLegacyClueIds(player.clue_ids);
    const count = clueIds.filter((id) => legacyClueRounds.get(id) === clueRound).length;
    if (!clueIds.includes(clueId) && count >= 2) return fail(request, "本轮两次搜证机会已经用完。", 409);
    if (!clueIds.includes(clueId)) {
      clueIds.push(clueId);
      await db.prepare("UPDATE players SET clue_ids = ? WHERE id = ?").bind(JSON.stringify(clueIds), player.id).run();
    }
  } else if (action === "vote") {
    if (room.phase !== 6) return fail(request, "当前不是投票环节。", 409);
    const targetId = cleanText(body.targetId, 80);
    const players = await listPlayers(db, room.code);
    if (!players.some((target) => target.id === targetId && target.id !== player.id)) {
      return fail(request, "请选择房间里的其他玩家。", 409);
    }
    await db.prepare("UPDATE players SET vote_target = COALESCE(vote_target, ?) WHERE id = ?").bind(targetId, player.id).run();
  } else if (action === "advance") {
    if (!player.is_host) return fail(request, "只有房主可以推进流程。", 403);
    if (room.phase >= legacyPhases.length - 1) return fail(request, "已经进入最终复盘。", 409);
    if (room.phase === 6) {
      const players = await listPlayers(db, room.code);
      if (players.some((item) => !item.vote_target)) return fail(request, "等待全员完成投票。", 409);
    }
    const next = room.phase + 1;
    await db.prepare("UPDATE rooms SET phase = ?, phase_started_at = ?, revision = revision + 1 WHERE code = ?").bind(next, Date.now(), room.code).run();
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", legacyPhases[next].text, null, "story-event");
  } else {
    return fail(request, "旧版房间不支持这个操作，请完成当前房间后创建新局。", 409);
  }
  await bumpRoom(db, room.code);
  return json(request, { ok: true, snapshot: await roomSnapshot(db, room.code, player.id) });
}

async function v2Action(
  request: Request,
  db: D1Database,
  body: Record<string, unknown>,
  action: string,
  room: RoomRow,
  player: PlayerRow,
) {
  const { roles, cluesById, timelineEvents, timelineSlots, secondarySlots, privateEvidence, deductionOptions, phaseHints } = mystery(room.case_version);
  if (!room.started) return fail(request, "请等待房主开场。", 409);
  if (action === "confirm-phase" || action === "complete-question") {
    const kind = action === "complete-question" ? "questioned" : phaseSubmissionKinds[room.phase];
    if (action === "complete-question" && room.phase !== 4) return fail(request, "当前不是质询环节。", 409);
    const now = Date.now();
    await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO phase_submissions
           (room_code, player_id, phase, kind, payload_json, submitted_at)
           VALUES (?, ?, ?, ?, '{}', ?)`,
        )
        .bind(room.code, player.id, room.phase, kind, now),
      db
        .prepare("UPDATE players SET last_confirmed_phase = MAX(last_confirmed_phase, ?) WHERE id = ?")
        .bind(room.phase, player.id),
    ]);
  } else if (action === "reveal-identity") {
    if (!room.started) return fail(request, "开局后才能公开身份。", 409);
    await db.prepare("UPDATE players SET identity_revealed = 1 WHERE id = ?").bind(player.id).run();
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", `${player.name}主动公开身份：${roles[player.role_index].role} · ${roles[player.role_index].roleDescription}`, null, "system");
  } else if (action === "search") {
    const round = searchRoundsByPhase.get(room.phase);
    if (!round) return fail(request, "当前不是搜证环节。", 409);
    const location = cleanText(body.location, 40);
    const validLocation = [...cluesById.values()].some((clue) => clue.round === round && clue.location === location);
    if (!validLocation) return fail(request, "这个地点当前不可搜索。", 409);
    const used = await db
      .prepare(
        "SELECT COUNT(*) AS count FROM room_clues WHERE room_code = ? AND round = ? AND discovered_by = ?",
      )
      .bind(room.code, round, player.id)
      .first<{ count: number }>();
    if (Number(used?.count ?? 0) >= 2) return fail(request, "本轮两点搜证行动已经用完。", 409);

    let foundId = "";
    for (let attempt = 0; attempt < 3 && !foundId; attempt += 1) {
      const available = await db
        .prepare(
          `SELECT clue_id FROM room_clues WHERE room_code = ? AND round = ?
           AND location_id = ? AND discovered_by IS NULL ORDER BY clue_id LIMIT 1`,
        )
        .bind(room.code, round, location)
        .first<{ clue_id: string }>();
      if (!available) return fail(request, "这个地点已经搜空，不会扣除行动点。", 409);
      const result = await db
        .prepare(
          `UPDATE room_clues SET discovered_by = ?, discovered_at = ?
           WHERE room_code = ? AND clue_id = ? AND discovered_by IS NULL`,
        )
        .bind(player.id, Date.now(), room.code, available.clue_id)
        .run();
      if (Number(result.meta.changes ?? 0) > 0) foundId = available.clue_id;
    }
    if (!foundId) return fail(request, "多人同时搜索产生冲突，请再试一次；行动点没有扣除。", 409);
  } else if (action === "share-clue") {
    if (room.phase >= 11) return fail(request, "复盘阶段不能修改线索状态。", 409);
    const clueId = cleanText(body.clueId, 40);
    const owned = await db
      .prepare(
        "SELECT clue_id FROM room_clues WHERE room_code = ? AND clue_id = ? AND discovered_by = ?",
      )
      .bind(room.code, clueId, player.id)
      .first<{ clue_id: string }>();
    if (!owned) return fail(request, "你只能公开自己发现的线索。", 403);
    const clue = cluesById.get(clueId);
    await db
      .prepare(
        `UPDATE room_clues SET shared_at = COALESCE(shared_at, ?), shared_by = COALESCE(shared_by, ?)
         WHERE room_code = ? AND clue_id = ?`,
      )
      .bind(Date.now(), player.id, room.code, clueId)
      .run();
    if (clue) {
      await addMessage(db, room.code, "host", "主持人 · 乌鸦", `${player.name}公开线索《${clue.title}》：${clue.text}`, player.id, "clue-share", { clueId });
    }
  } else if (action === "complete-turn") {
    try {
      await completeTurn(db, room, player.id);
    } catch (error) {
      return fail(request, error instanceof Error ? error.message : "无法完成当前陈述。", 409);
    }
  } else if (action === "move-timeline") {
    if (room.phase !== 7) return fail(request, "当前不是时间线协作阶段。", 409);
    const eventId = cleanText(body.eventId, 40);
    if (!timelineEvents.some((event) => event.id === eventId)) return fail(request, "时间线事件不存在。", 409);
    const standardSlot = cleanText(body.standardSlot, 10);
    const clockSlot = cleanText(body.clockSlot, 10);
    if ((standardSlot && !timelineSlots.includes(standardSlot)) || (clockSlot && !secondarySlots.includes(clockSlot))) {
      return fail(request, "时间记录不属于本剧本。", 409);
    }
    const change = await db
      .prepare(
        `INSERT INTO timeline_placements
         (room_code, event_id, standard_slot, clock_slot, updated_by, updated_at)
         SELECT ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM phase_submissions WHERE room_code = ? AND phase = 7 AND kind = 'timeline')
         ON CONFLICT(room_code, event_id) DO UPDATE SET
         standard_slot = CASE WHEN ? THEN excluded.standard_slot ELSE standard_slot END,
         clock_slot = CASE WHEN ? THEN excluded.clock_slot ELSE clock_slot END,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      )
      .bind(room.code, eventId, standardSlot, clockSlot, player.id, Date.now(), room.code,
        Number(body.standardSlot !== undefined), Number(body.clockSlot !== undefined))
      .run();
    if (!change.meta.changes) return fail(request, "共享记录已提交。", 409);
  } else if (action === "submit-timeline") {
    if (room.phase !== 7) return fail(request, "当前不是时间线协作阶段。", 409);
    const count = await db
      .prepare("SELECT COUNT(*) AS count FROM timeline_placements WHERE room_code = ? AND standard_slot != '' AND clock_slot != ''")
      .bind(room.code)
      .first<{ count: number }>();
    if (Number(count?.count ?? 0) < timelineEvents.length) return fail(request, "请先为六个事件填写两栏记录。", 409);
    await db
      .prepare(
        `INSERT OR IGNORE INTO phase_submissions
         (room_code, player_id, phase, kind, payload_json, submitted_at)
         VALUES (?, ?, 7, 'timeline', '{}', ?)`,
      )
      .bind(room.code, player.id, Date.now())
      .run();
  } else if (action === "reveal-evidence") {
    if (room.phase !== 8) return fail(request, "角色私证只能在秘密陈述阶段公开。", 409);
    const evidence = await db
      .prepare("SELECT evidence_id FROM player_evidence WHERE room_code = ? AND player_id = ?")
      .bind(room.code, player.id)
      .first<{ evidence_id: string }>();
    if (!evidence) return fail(request, "没有找到你的角色私证。", 404);
    await db.batch([
      db
        .prepare("UPDATE player_evidence SET revealed_at = COALESCE(revealed_at, ?) WHERE room_code = ? AND player_id = ?")
        .bind(Date.now(), room.code, player.id),
      db.prepare("UPDATE players SET reserved_secret = 0 WHERE id = ?").bind(player.id),
    ]);
    const item = privateEvidence.find((entry) => entry.id === evidence.evidence_id);
    if (item) await addMessage(db, room.code, "host", "主持人 · 乌鸦", `${player.name}公开角色私证《${item.title}》：${item.text}`, player.id, "clue-share", { evidenceId: item.id });
  } else if (action === "reserve-secret") {
    if (room.phase !== 8) return fail(request, "当前不是秘密陈述阶段。", 409);
    await db.prepare("UPDATE players SET reserved_secret = 1 WHERE id = ?").bind(player.id).run();
  } else if (action === "submit-deduction") {
    if (room.phase !== 10) return fail(request, "当前不是封存答案阶段。", 409);
    const suspectPlayerId = cleanText(body.suspectPlayerId, 80);
    const weapon = cleanText(body.weapon, 40);
    const escapeMethod = cleanText(body.escapeMethod, 40);
    const deathTime = cleanText(body.deathTime, 40);
    const letterAuthorPlayerId = cleanText(body.letterAuthorPlayerId, 80);
    const players = await listPlayers(db, room.code);
    if (!players.some((item) => item.id === suspectPlayerId) || !players.some((item) => item.id === letterAuthorPlayerId)) {
      return fail(request, "请从本局玩家中选择凶手和寄件人。", 409);
    }
    if (!deductionOptions.weapons.includes(weapon) || !deductionOptions.escapes.includes(escapeMethod) || !deductionOptions.deathTimes.includes(deathTime)) {
      return fail(request, "答案选项无效，请刷新页面后重新选择。", 409);
    }
    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO deductions
         (room_code, player_id, suspect_player_id, weapon, escape_method, death_time,
          letter_author_player_id, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(room.code, player.id, suspectPlayerId, weapon, escapeMethod, deathTime, letterAuthorPlayerId, Date.now())
      .run();
    if (Number(result.meta.changes ?? 0) === 0) return fail(request, "你的答案已经封存，不能修改。", 409);
    const submitted = await db.prepare("SELECT COUNT(*) AS count FROM deductions WHERE room_code = ?").bind(room.code).first<{ count: number }>();
    if (Number(submitted?.count ?? 0) >= PLAYER_COUNT) await calculateResult(db, room.code);
  } else if (action === "advance") {
    if (!player.is_host) return fail(request, "只有房主可以请求推进流程。", 403);
    const gate = await phaseGate(db, room);
    if (!gate.allowed) return fail(request, gate.reason, 409);
    if (room.phase === 10) await calculateResult(db, room.code);
    else await advanceIfAllowed(db, room);
  } else if (action === "pause") {
    if (!player.is_host) return fail(request, "只有房主可以暂停房间。", 403);
    try {
      await pauseRoom(db, room);
    } catch (error) {
      return fail(request, error instanceof Error ? error.message : "无法暂停。", 409);
    }
  } else if (action === "resume") {
    if (!player.is_host) return fail(request, "只有房主可以恢复房间。", 403);
    try {
      await resumeRoom(db, room);
    } catch (error) {
      return fail(request, error instanceof Error ? error.message : "无法恢复。", 409);
    }
  } else if (action === "request-hint") {
    if (room.hint_level >= 3) return fail(request, "本阶段的三级提示已经全部释放。", 409);
    const level = room.hint_level + 1;
    await db.prepare("UPDATE rooms SET hint_level = ?, revision = revision + 1 WHERE code = ?").bind(level, room.code).run();
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", `【${level} 级提示】${phaseHints[room.phase]?.[level - 1]}`, null, "host");
  } else {
    return fail(request, "未知的房间操作。", 400);
  }
  await bumpRoom(db, room.code);
  return json(request, { ok: true, snapshot: await roomSnapshot(db, room.code, player.id) });
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function GET(request: Request) {
  try {
    const db = database();
    await ensureSchema(db);
    await cleanupExpiredRooms(db);
    const url = new URL(request.url);
    const code = cleanCode(url.searchParams.get("roomCode"));
    const playerId = cleanText(url.searchParams.get("playerId"), 80);
    const playerToken = cleanText(url.searchParams.get("token"), 80);
    const player = await authenticate(db, code, playerId, playerToken);
    if (!player) return fail(request, "房间会话已失效，请重新加入。", 401);
    const now = Date.now();
    await db.batch([
      db.prepare("UPDATE players SET last_seen_at = ? WHERE id = ?").bind(now, player.id),
      db.prepare("UPDATE rooms SET updated_at = ?, expires_at = ? WHERE code = ?").bind(now, now + roomLifetimeMs, code),
    ]);
    await maybeTick(db, code);
    const snapshot = await roomSnapshot(db, code, playerId);
    if (!snapshot) return fail(request, "房间已结束。", 410);
    return json(request, { ok: true, snapshot });
  } catch (error) {
    return fail(request, error instanceof Error ? error.message : "房间服务器暂时不可用。", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = cleanText(body.action, 30);
    if (action === "solo") {
      const id = caseId(body.caseId);
      if (id !== body.caseId || !Array.isArray(body.inputs)) return fail(request, "无效的剧本或进度。");
      try {
        return json(request, { ok: true, solo: investigate(mystery(id), id, body.inputs) });
      } catch (error) {
        return fail(request, error instanceof Error ? error.message : "请核对进度。", 409);
      }
    }
    const db = database();
    await ensureSchema(db);
    await cleanupExpiredRooms(db);
    if (action === "create") return createRoom(request, db, body);
    if (action === "join") return joinRoom(request, db, body);

    const code = cleanCode(body.roomCode);
    const playerId = cleanText(body.playerId, 80);
    const playerToken = cleanText(body.token, 80);
    const player = await authenticate(db, code, playerId, playerToken);
    if (!player) return fail(request, "房间会话已失效，请重新加入。", 401);
    let room = await findRoom(db, code);
    if (!room) return fail(request, "房间已结束。", 410);
    await maybeTick(db, code);
    room = (await findRoom(db, code)) ?? room;
    const now = Date.now();
    await db.prepare("UPDATE players SET last_seen_at = ? WHERE id = ?").bind(now, player.id).run();

    if (action === "leave") {
      if (!room.started) {
        if (player.is_host) await db.prepare("DELETE FROM rooms WHERE code = ?").bind(code).run();
        else await db.prepare("DELETE FROM players WHERE id = ?").bind(player.id).run();
      } else {
        await db.prepare("UPDATE players SET last_seen_at = 0 WHERE id = ?").bind(player.id).run();
      }
      return json(request, { ok: true });
    }

    if (action === "ready") {
      if (!room.started && !player.is_host) {
        await db.prepare("UPDATE players SET ready = ? WHERE id = ?").bind(body.ready ? 1 : 0, player.id).run();
        await bumpRoom(db, code);
      }
      return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
    }

    if (action === "chat") {
      const text = cleanText(body.text, 280);
      if (!text) return fail(request, "消息不能为空。");
      await addMessage(db, code, "player", player.name, text, player.id, "chat");
      if (/乌鸦|规则|提示|卡住|怎么|能不能|可以说/.test(text)) await addMessage(db, code, "host", "主持人 · 乌鸦", hostReply(player.name, text, room.phase, room.case_version), null, "host");
      await bumpRoom(db, code);
      return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
    }

    if (action === "start") {
      if (!player.is_host) return fail(request, "只有房主可以开场。", 403);
      if (room.started) {
        return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
      }
      const players = await listPlayers(db, code);
      if (players.length !== PLAYER_COUNT || players.some((item) => !item.ready)) {
        return fail(request, "六人到齐并全部准备后才能开场。", 409);
      }
      const requestId = cleanText(body.requestId, 80);
      if (!(await claimRequest(db, room, player, action, requestId))) {
        return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
      }
      if (room.case_version !== "fog-v1") await seedV2Game(db, room);
      else await startLegacyGame(db, room);
      return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
    }

    const requestId = cleanText(body.requestId, 80);
    try {
      if (!(await claimRequest(db, room, player, action, requestId))) {
        return json(request, { ok: true, snapshot: await roomSnapshot(db, code, player.id) });
      }
    } catch (error) {
      return fail(request, error instanceof Error ? error.message : "请求无法验证。", 400);
    }
    if (room.case_version === "fog-v1") return legacyAction(request, db, body, action, room, player);
    const response = await v2Action(request, db, body, action, room, player);
    if (!response.ok) await db.prepare("DELETE FROM room_events WHERE id = ? AND room_code = ? AND player_id = ?").bind(requestId, code, player.id).run();
    return response;
  } catch (error) {
    return fail(request, error instanceof Error ? error.message : "房间服务器暂时不可用。", 500);
  }
}
