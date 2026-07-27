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
const roles = [
  { role: "林晚钟", roleDescription: "《申报》记者 · 受邀调查港务署长失踪案", initial: "晚" },
  { role: "许雾生", roleDescription: "钟表匠 · 十年前离开雾港", initial: "雾" },
  { role: "沈墨", roleDescription: "港务署翻译 · 熟悉所有航线", initial: "墨" },
  { role: "白筠", roleDescription: "诊所医生 · 保管一份旧病历", initial: "筠" },
  { role: "顾淮", roleDescription: "警署探员 · 正在追查失踪案", initial: "淮" },
  { role: "唐梨", roleDescription: "照相馆老板 · 留着十年前的底片", initial: "梨" },
];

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
  schemaReady ??= db.batch([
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
  ]).catch((error) => {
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
      `SELECT id, room_code, token, name, ready, is_host, role_index
       FROM players WHERE room_code = ? AND id = ? AND token = ?`,
    )
    .bind(code, playerId, playerToken)
    .first<PlayerRow>();
}

async function snapshot(db: D1Database, code: string) {
  const room = await findRoom(db, code);
  if (!room) return null;

  const [playerResult, messageResult] = await Promise.all([
    db
      .prepare(
        `SELECT id, room_code, token, name, ready, is_host, role_index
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

  return {
    roomCode: room.code,
    phase: room.phase,
    phaseStartedAt: room.phase_started_at,
    started: Boolean(room.started),
    players: playerResult.results.map((player) => ({
      id: player.id,
      name: player.name,
      ready: Boolean(player.ready),
      isHost: Boolean(player.is_host),
      ...roles[Math.max(0, Math.min(roles.length - 1, player.role_index))],
    })),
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

function hostReply(name: string) {
  const replies = [
    `${name}，这个问题很关键。先把时间线与每个人声称的去向对照起来。`,
    `${name}，我暂时不能替你们下结论，但可以提醒：留意证词里出现的具体时间。`,
    `${name}，这条线索已记录。它和港务日志放在一起看，可能会出现矛盾。`,
    `${name}，主持人提示：区分“亲眼所见”和“听别人说过”。`,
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
    snapshot: await snapshot(db, code),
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
    snapshot: await snapshot(db, code),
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
    const roomSnapshot = await snapshot(db, code);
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
      await addMessage(db, code, "host", "主持人 · 乌鸦", hostReply(player.name));
    } else if (action === "start") {
      if (!player.is_host) return fail(request, "只有房主可以开场。", 403);
      const playerResult = await db
        .prepare("SELECT ready, is_host FROM players WHERE room_code = ?")
        .bind(code)
        .all<{ ready: number; is_host: number }>();
      const everyoneReady =
        playerResult.results.length >= 2 &&
        playerResult.results.every((item) => item.is_host || item.ready);
      if (!everyoneReady) return fail(request, "至少需要两人，且所有玩家都已准备。", 409);
      const narration = cleanText(body.narration, 1200);
      await db.batch([
        db
          .prepare(
            "UPDATE rooms SET phase = 0, phase_started_at = ?, started = 1, updated_at = ? WHERE code = ?",
          )
          .bind(now, now, code),
        db.prepare("DELETE FROM messages WHERE room_code = ?").bind(code),
      ]);
      if (narration) await addMessage(db, code, "host", "主持人 · 乌鸦", narration);
    } else if (action === "advance") {
      if (!player.is_host) return fail(request, "只有房主可以推进游戏。", 403);
      const phase = Math.max(0, Math.min(6, Math.floor(Number(body.phase) || 0)));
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
    return json(request, { ok: true, snapshot: await snapshot(db, code) });
  } catch (error) {
    return fail(
      request,
      error instanceof Error ? error.message : "房间服务器暂时不可用。",
      500,
    );
  }
}
