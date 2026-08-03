import { cluesById, legacyClueRounds, roles, truth } from "./fog-private";

export const runtime = "edge";

type RoomRow = {
  code: string;
  phase: number;
  phase_started_at: number;
  started: number;
  expires_at: number;
};

type PlayerRow = {
  id: string;
  room_code: string;
  token: string;
  name: string;
  ready: number;
  is_host: number;
  role_index: number;
  clue_ids: string;
  vote_target: string | null;
};

type MessageRow = {
  id: string;
  speaker: "host" | "player";
  sender: string;
  text: string;
  stamp: string;
};

const roomLifetimeMs = 6 * 60 * 60 * 1000;
let schemaReady: Promise<unknown> | undefined;
let lastCleanupAt = 0;

function database() {
  const db = (
    globalThis as typeof globalThis & {
      __MIJU_WORKER_ENV__?: { DB?: D1Database };
    }
  ).__MIJU_WORKER_ENV__?.DB;
  if (!db) throw new Error("房间数据库尚未连接。");
  return db;
}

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
      (clueId): clueId is string =>
        typeof clueId === "string" && legacyClueRounds.has(clueId),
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

function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function stamp() {
  return new Date().toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function ensureSchema(db: D1Database) {
  schemaReady ??= (async () => {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY NOT NULL,
        phase INTEGER DEFAULT 0 NOT NULL,
        phase_started_at INTEGER DEFAULT 0 NOT NULL,
        started INTEGER DEFAULT 0 NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
        )`,
      ),
      db.prepare(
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
        last_seen_at INTEGER NOT NULL
        )`,
      ),
      db.prepare(
        `CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY NOT NULL,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        player_id TEXT,
        speaker TEXT NOT NULL,
        sender TEXT NOT NULL,
        text TEXT NOT NULL,
        stamp TEXT NOT NULL,
        created_at INTEGER NOT NULL
        )`,
      ),
      db.prepare("CREATE INDEX IF NOT EXISTS players_room_code_idx ON players(room_code)"),
      db.prepare("CREATE INDEX IF NOT EXISTS players_last_seen_idx ON players(last_seen_at)"),
      db.prepare(
        "CREATE INDEX IF NOT EXISTS messages_room_created_idx ON messages(room_code, created_at)",
      ),
    ]);
    const columnResult = await db.prepare("PRAGMA table_info(players)").all<{ name: string }>();
    const columnNames = new Set(columnResult.results.map((column) => column.name));
    const migrations: D1PreparedStatement[] = [];
    if (!columnNames.has("clue_ids")) {
      migrations.push(
        db.prepare("ALTER TABLE players ADD COLUMN clue_ids TEXT DEFAULT '[]' NOT NULL"),
      );
    }
    if (!columnNames.has("vote_target")) {
      migrations.push(db.prepare("ALTER TABLE players ADD COLUMN vote_target TEXT"));
    }
    if (migrations.length) await db.batch(migrations);
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
}

async function cleanup(db: D1Database) {
  const now = Date.now();
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  await db.batch([
    db.prepare("DELETE FROM messages WHERE room_code IN (SELECT code FROM rooms WHERE expires_at < ?)").bind(now),
    db.prepare("DELETE FROM players WHERE room_code IN (SELECT code FROM rooms WHERE expires_at < ?)").bind(now),
    db.prepare("DELETE FROM rooms WHERE expires_at < ?").bind(now),
  ]);
}

async function findRoom(db: D1Database, code: string) {
  return db
    .prepare(
      "SELECT code, phase, phase_started_at, started, expires_at FROM rooms WHERE code = ?",
    )
    .bind(code)
    .first<RoomRow>();
}

async function authenticate(
  db: D1Database,
  code: string,
  playerId: string,
  playerToken: string,
) {
  if (!code || !playerId || !playerToken) return null;
  return db
    .prepare(
      `SELECT id, room_code, token, name, ready, is_host, role_index, clue_ids, vote_target
       FROM players WHERE room_code = ? AND id = ? AND token = ?`,
    )
    .bind(code, playerId, playerToken)
    .first<PlayerRow>();
}

async function snapshot(db: D1Database, code: string, recipientId: string) {
  const room = await findRoom(db, code);
  if (!room) return null;

  const [playerResult, messageResult] = await Promise.all([
    db
      .prepare(
        `SELECT id, room_code, token, name, ready, is_host, role_index, clue_ids, vote_target
         FROM players WHERE room_code = ? ORDER BY role_index ASC`,
      )
      .bind(code)
      .all<PlayerRow>(),
    db
      .prepare(
        `SELECT id, speaker, sender, text, stamp FROM messages
         WHERE room_code = ? ORDER BY created_at ASC LIMIT 100`,
      )
      .bind(code)
      .all<MessageRow>(),
  ]);

  const revealRoles = room.phase >= 7;
  const voteResults = playerResult.results
    .map((target) => ({
      targetId: target.id,
      name: target.name,
      role: roles[target.role_index]?.role,
      votes: playerResult.results.filter((voter) => voter.vote_target === target.id).length,
      roleIndex: target.role_index,
    }))
    .filter((result) => result.votes > 0)
    .sort((left, right) => right.votes - left.votes);
  const highestVotes = voteResults[0]?.votes ?? 0;
  const leaders = voteResults.filter((result) => result.votes === highestVotes);

  return {
    roomCode: room.code,
    phase: room.phase,
    phaseStartedAt: room.phase_started_at,
    started: Boolean(room.started),
    players: playerResult.results.map((player) => {
      const dossier = roles[Math.max(0, Math.min(roles.length - 1, player.role_index))];
      const isSelf = player.id === recipientId;
      const hasDossier = isSelf && Boolean(room.started);
      const clueIds = isSelf ? parseLegacyClueIds(player.clue_ids) : [];
      return {
        id: player.id,
        name: player.name,
        ready: Boolean(player.ready),
        isHost: Boolean(player.is_host),
        initial: hasDossier || revealRoles ? dossier.initial : Array.from(player.name)[0] || "客",
        role: hasDossier || revealRoles ? dossier.role : undefined,
        roleDescription: hasDossier || revealRoles ? dossier.roleDescription : undefined,
        publicProfile: hasDossier ? dossier.publicProfile : undefined,
        openingScript: hasDossier ? dossier.openingScript : undefined,
        secret: hasDossier ? dossier.secret : undefined,
        objectives: hasDossier ? dossier.objectives : undefined,
        timeline: hasDossier ? dossier.timeline : undefined,
        secondAct: hasDossier ? dossier.secondAct : undefined,
        clueIds: isSelf ? clueIds : undefined,
        clues: isSelf
          ? clueIds.flatMap((clueId) => {
              const clue = cluesById.get(clueId);
              return clue ? [clue] : [];
            })
          : undefined,
        hasVoted: isSelf ? Boolean(player.vote_target) : undefined,
      };
    }),
    votesSubmitted: playerResult.results.filter((player) => player.vote_target).length,
    voteResults: revealRoles
      ? voteResults.map(({ targetId, name, role, votes }) => ({ targetId, name, role, votes }))
      : [],
    solved:
      revealRoles && leaders.length === 1 && leaders[0]?.roleIndex === 1 && highestVotes > 0,
    truth: revealRoles ? truth : undefined,
    messages: messageResult.results.map((message) => ({
      id: message.id,
      speaker: message.speaker,
      sender: message.sender,
      text: message.text,
      stamp: message.stamp,
    })),
  };
}

async function addMessage(
  db: D1Database,
  code: string,
  speaker: "host" | "player",
  sender: string,
  text: string,
  playerId: string | null = null,
) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO messages
       (id, room_code, player_id, speaker, sender, text, stamp, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), code, playerId, speaker, sender, text, stamp(), now)
    .run();
}

function hostReply(name: string, message: string) {
  if (/规则|能不能|可以说|撒谎|隐瞒/.test(message)) {
    return `${name}，规则确认：你可以隐瞒角色本中的秘密，但不能编造不存在的行动、人物或证据。被直接问到客观事实时，可以拒绝回答，不能说假话。`;
  }
  if (/时间|钟|22[:：]?40|不在场/.test(message)) {
    return `${name}，时间类提示：先标记每条记录使用的是“钟楼机械钟”还是“标准电报时间”，再比较证词。不要默认两个 22:40 是同一时刻。`;
  }
  if (/密室|暗门|怎么出去|反锁/.test(message)) {
    return `${name}，密室类提示：七号仓库的“正门反锁”只证明无人经过正门。请寻找建筑结构、潮位计与专用钥匙之间的联系。`;
  }
  if (/凶器|枪|击针|发条/.test(message)) {
    return `${name}，物证类提示：怀表里的零件应当符合怀表结构。若不符合，请查它更可能来自哪种被改装的机械。`;
  }
  if (/提示|卡住|不会|没思路/.test(message)) {
    return `${name}，无剧透提示：你们还需要分别回答作案时间、凶器来源、密室出口与杀人动机。哪一项目前只有猜测、没有两条独立证据？`;
  }
  const replies = [
    `${name}，这条观点已记录。请说明它依据的是哪条线索，而不是只依据角色动机。`,
    `${name}，可以继续追问：这份证词是谁亲眼所见，又是用哪一只钟记下的？`,
    `${name}，注意把“十年前的旧案”和“今晚的命案”分开还原，再寻找两者的因果连接。`,
  ];
  const seed = Array.from(name).reduce((sum, character) => sum + character.charCodeAt(0), Date.now());
  return replies[Math.abs(seed) % replies.length];
}

async function createRoom(request: Request, db: D1Database, body: Record<string, unknown>) {
  const name = cleanName(body.name);
  if (!name) return fail(request, "先给自己取一个昵称。");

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
  const playerToken = token();
  await db.batch([
    db
      .prepare(
        `INSERT INTO rooms
         (code, phase, phase_started_at, started, created_at, updated_at, expires_at)
         VALUES (?, 0, 0, 0, ?, ?, ?)`,
      )
      .bind(code, now, now, now + roomLifetimeMs),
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
    snapshot: await snapshot(db, code, playerId),
  });
}

async function joinRoom(request: Request, db: D1Database, body: Record<string, unknown>) {
  const code = cleanCode(body.roomCode);
  const name = cleanName(body.name);
  if (code.length !== 6) return fail(request, "请输入正确的 6 位房间码。");
  if (!name) return fail(request, "先给自己取一个昵称。");

  const room = await findRoom(db, code);
  if (!room || room.expires_at < Date.now()) {
    return fail(request, "没有找到这个房间，请让房主重新创建并分享最新链接。", 404);
  }

  const playerResult = await db
    .prepare("SELECT role_index FROM players WHERE room_code = ? ORDER BY role_index ASC")
    .bind(code)
    .all<{ role_index: number }>();
  if (playerResult.results.length >= roles.length) {
    return fail(request, "这个房间已经坐满了。", 409);
  }

  const usedRoles = new Set(playerResult.results.map((player) => player.role_index));
  const roleIndex = roles.findIndex((_, index) => !usedRoles.has(index));
  const now = Date.now();
  const playerId = crypto.randomUUID();
  const playerToken = token();
  await db.batch([
    db
      .prepare(
        `INSERT INTO players
         (id, room_code, token, name, ready, is_host, role_index, last_seen_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?)`,
      )
      .bind(playerId, code, playerToken, name, roleIndex, now),
    db
      .prepare("UPDATE rooms SET updated_at = ?, expires_at = ? WHERE code = ?")
      .bind(now, now + roomLifetimeMs, code),
  ]);

  return json(request, {
    ok: true,
    identity: { mode: "guest", roomCode: code, playerId, token: playerToken, name },
    snapshot: await snapshot(db, code, playerId),
  });
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function GET(request: Request) {
  try {
    const db = database();
    await ensureSchema(db);
    await cleanup(db);
    const url = new URL(request.url);
    const code = cleanCode(url.searchParams.get("roomCode"));
    const playerId = cleanText(url.searchParams.get("playerId"), 80);
    const playerToken = cleanText(url.searchParams.get("token"), 80);
    const player = await authenticate(db, code, playerId, playerToken);
    if (!player) return fail(request, "房间会话已失效，请重新加入。", 401);

    const now = Date.now();
    await db.batch([
      db.prepare("UPDATE players SET last_seen_at = ? WHERE id = ?").bind(now, player.id),
      db
        .prepare("UPDATE rooms SET updated_at = ?, expires_at = ? WHERE code = ?")
        .bind(now, now + roomLifetimeMs, code),
    ]);
    const roomSnapshot = await snapshot(db, code, playerId);
    if (!roomSnapshot) return fail(request, "房间已结束。", 410);
    return json(request, { ok: true, snapshot: roomSnapshot });
  } catch (error) {
    return fail(
      request,
      error instanceof Error ? error.message : "房间服务器暂时不可用。",
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = database();
    await ensureSchema(db);
    await cleanup(db);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = cleanText(body.action, 20);

    if (action === "create") return createRoom(request, db, body);
    if (action === "join") return joinRoom(request, db, body);

    const code = cleanCode(body.roomCode);
    const playerId = cleanText(body.playerId, 80);
    const playerToken = cleanText(body.token, 80);
    const player = await authenticate(db, code, playerId, playerToken);
    if (!player) return fail(request, "房间会话已失效，请重新加入。", 401);

    const now = Date.now();
    await db
      .prepare("UPDATE players SET last_seen_at = ? WHERE id = ?")
      .bind(now, player.id)
      .run();

    if (action === "leave") {
      if (player.is_host) {
        await db.batch([
          db.prepare("DELETE FROM messages WHERE room_code = ?").bind(code),
          db.prepare("DELETE FROM players WHERE room_code = ?").bind(code),
          db.prepare("DELETE FROM rooms WHERE code = ?").bind(code),
        ]);
      } else {
        await db.prepare("DELETE FROM players WHERE id = ?").bind(player.id).run();
      }
      return json(request, { ok: true });
    }

    if (action === "ready") {
      if (!player.is_host) {
        await db
          .prepare("UPDATE players SET ready = ? WHERE id = ?")
          .bind(body.ready ? 1 : 0, player.id)
          .run();
      }
    } else if (action === "chat") {
      const text = cleanText(body.text, 280);
      if (!text) return fail(request, "消息不能为空。");
      await addMessage(db, code, "player", player.name, text, player.id);
      await addMessage(db, code, "host", "主持人 · 乌鸦", hostReply(player.name, text));
    } else if (action === "search") {
      const clueId = cleanText(body.clueId, 40);
      const clueRound = legacyClueRounds.get(clueId);
      const room = await findRoom(db, code);
      if (!room || (room.phase !== 2 && room.phase !== 4)) {
        return fail(request, "当前不是搜证环节。", 409);
      }
      if (!clueRound || clueRound !== (room.phase === 2 ? 1 : 2)) {
        return fail(request, "这条线索不属于当前搜证轮次。", 409);
      }
      const clueIds = parseLegacyClueIds(player.clue_ids);
      const roundCount = clueIds.filter((id) => legacyClueRounds.get(id) === clueRound).length;
      if (!clueIds.includes(clueId) && roundCount >= 2) {
        return fail(request, "本轮两次搜证机会已经用完。", 409);
      }
      if (!clueIds.includes(clueId)) {
        clueIds.push(clueId);
        await db
          .prepare("UPDATE players SET clue_ids = ? WHERE id = ?")
          .bind(JSON.stringify(clueIds), player.id)
          .run();
      }
    } else if (action === "vote") {
      const room = await findRoom(db, code);
      if (!room || room.phase !== 6) return fail(request, "当前不是投票环节。", 409);
      const targetId = cleanText(body.targetId, 80);
      if (!targetId || targetId === player.id) return fail(request, "请选择另一名玩家。");
      const target = await db
        .prepare("SELECT id FROM players WHERE room_code = ? AND id = ?")
        .bind(code, targetId)
        .first<{ id: string }>();
      if (!target) return fail(request, "被投票玩家不在房间中。", 404);
      await db
        .prepare("UPDATE players SET vote_target = ? WHERE id = ?")
        .bind(targetId, player.id)
        .run();
    } else if (action === "start") {
      if (!player.is_host) return fail(request, "只有房主可以开场。", 403);
      const playerResult = await db
        .prepare("SELECT id, ready, is_host FROM players WHERE room_code = ? ORDER BY role_index")
        .bind(code)
        .all<{ id: string; ready: number; is_host: number }>();
      const everyoneReady =
        playerResult.results.length === roles.length &&
        playerResult.results.every((item) => item.is_host || item.ready);
      if (!everyoneReady) return fail(request, "《雾港来信》需要六人到齐，且所有玩家都已准备。", 409);
      const narration = cleanText(body.narration, 1200);
      const roleOrder = Array.from({ length: roles.length }, (_, index) => index);
      for (let index = roleOrder.length - 1; index > 0; index -= 1) {
        const randomByte = crypto.getRandomValues(new Uint8Array(1))[0];
        const swapIndex = randomByte % (index + 1);
        [roleOrder[index], roleOrder[swapIndex]] = [roleOrder[swapIndex], roleOrder[index]];
      }
      await db.batch([
        db
          .prepare(
            "UPDATE rooms SET phase = 0, phase_started_at = ?, started = 1, updated_at = ? WHERE code = ?",
          )
          .bind(now, now, code),
        db.prepare("DELETE FROM messages WHERE room_code = ?").bind(code),
        ...playerResult.results.map((item, index) =>
          db
            .prepare(
              "UPDATE players SET role_index = ?, clue_ids = '[]', vote_target = NULL WHERE id = ?",
            )
            .bind(roleOrder[index], item.id),
        ),
      ]);
      if (narration) await addMessage(db, code, "host", "主持人 · 乌鸦", narration);
    } else if (action === "advance") {
      if (!player.is_host) return fail(request, "只有房主可以推进游戏。", 403);
      const room = await findRoom(db, code);
      if (!room) return fail(request, "房间已结束。", 410);
      const phase = Math.max(0, Math.min(7, Math.floor(Number(body.phase) || 0)));
      if (phase !== room.phase + 1) return fail(request, "游戏只能按顺序推进。", 409);
      if (room.phase === 6 && phase === 7) {
        const voteCount = await db
          .prepare(
            "SELECT COUNT(*) AS count FROM players WHERE room_code = ? AND vote_target IS NOT NULL",
          )
          .bind(code)
          .first<{ count: number }>();
        if ((voteCount?.count ?? 0) !== roles.length) {
          return fail(request, "需要六位玩家全部完成投票后才能揭晓真相。", 409);
        }
      }
      const narration = cleanText(body.narration, 1200);
      await db
        .prepare("UPDATE rooms SET phase = ?, phase_started_at = ?, updated_at = ? WHERE code = ?")
        .bind(phase, now, now, code)
        .run();
      if (narration) await addMessage(db, code, "host", "主持人 · 乌鸦", narration);
    } else {
      return fail(request, "不支持的房间操作。");
    }

    await db
      .prepare("UPDATE rooms SET updated_at = ?, expires_at = ? WHERE code = ?")
      .bind(now, now + roomLifetimeMs, code)
      .run();
    return json(request, { ok: true, snapshot: await snapshot(db, code, playerId) });
  } catch (error) {
    return fail(
      request,
      error instanceof Error ? error.message : "房间服务器暂时不可用。",
      500,
    );
  }
}
