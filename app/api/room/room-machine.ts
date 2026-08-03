import { phases } from "../../game/fog-public";
import {
  PLAYER_COUNT,
  TURN_DURATION_SEC,
  minimumPhaseEndsAt,
  phaseEndsAt,
  phaseSubmissionKinds,
  searchRoundsByPhase,
  turnPhases,
} from "../../game/phase-rules";
import { cluePool, hostScripts, phaseHints, privateEvidence } from "./fog-private";
import { addMessage, bumpRoom, findRoom, listPlayers, type RoomRow } from "./room-repository";

type CountRow = { count: number };

export type GateResult = { allowed: boolean; reason: string; progress: number; target: number };

async function scalarCount(db: D1Database, sql: string, ...values: unknown[]) {
  const row = await db.prepare(sql).bind(...values).first<CountRow>();
  return Number(row?.count ?? 0);
}

export async function phaseGate(db: D1Database, room: RoomRow, now = Date.now()): Promise<GateResult> {
  if (!room.started) return { allowed: false, reason: "游戏尚未开始。", progress: 0, target: 1 };
  if (room.paused_at) return { allowed: false, reason: "房间暂停中，请先恢复计时。", progress: 0, target: 1 };
  if (room.phase >= phases.length - 1) {
    return { allowed: false, reason: "本局已经进入复盘。", progress: 1, target: 1 };
  }

  const expired = room.phase_ends_at > 0 && now >= room.phase_ends_at;
  if (expired && room.phase !== 10) {
    return { allowed: true, reason: "本阶段计时已经结束。", progress: 1, target: 1 };
  }

  if (room.phase === 0 || room.phase === 1 || room.phase === 5) {
    const count = await scalarCount(
      db,
      "SELECT COUNT(*) AS count FROM players WHERE room_code = ? AND last_confirmed_phase >= ?",
      room.code,
      room.phase,
    );
    if (room.phase === 1 && now < minimumPhaseEndsAt(1, room.phase_started_at)) {
      const seconds = Math.ceil((minimumPhaseEndsAt(1, room.phase_started_at) - now) / 1000);
      return { allowed: false, reason: `角色阅读至少还需 ${seconds} 秒。`, progress: count, target: PLAYER_COUNT };
    }
    return {
      allowed: count >= PLAYER_COUNT,
      reason: count >= PLAYER_COUNT ? "全员已经确认。" : `等待全员确认（${count}/${PLAYER_COUNT}）。`,
      progress: count,
      target: PLAYER_COUNT,
    };
  }

  if (turnPhases.has(room.phase)) {
    return {
      allowed: room.turn_index >= PLAYER_COUNT,
      reason:
        room.turn_index >= PLAYER_COUNT
          ? "全员陈述完成。"
          : `当前完成 ${room.turn_index}/${PLAYER_COUNT} 位陈述。`,
      progress: room.turn_index,
      target: PLAYER_COUNT,
    };
  }

  const searchRound = searchRoundsByPhase.get(room.phase);
  if (searchRound) {
    const [count, total] = await Promise.all([
      scalarCount(
      db,
      "SELECT COUNT(*) AS count FROM room_clues WHERE room_code = ? AND round = ? AND discovered_by IS NOT NULL",
      room.code,
      searchRound,
      ),
      scalarCount(
        db,
        "SELECT COUNT(*) AS count FROM room_clues WHERE room_code = ? AND round = ?",
        room.code,
        searchRound,
      ),
    ]);
    return {
      allowed: total > 0 && count >= total,
      reason: total > 0 && count >= total ? "本轮九张场景线索均已发现。" : `已发现 ${count}/${total} 张场景线索。`,
      progress: count,
      target: total,
    };
  }

  if (room.phase === 4) {
    const [shared, questioned] = await Promise.all([
      scalarCount(db, "SELECT COUNT(*) AS count FROM room_clues WHERE room_code = ? AND shared_at IS NOT NULL", room.code),
      scalarCount(
        db,
        "SELECT COUNT(*) AS count FROM phase_submissions WHERE room_code = ? AND phase = 4 AND kind = 'questioned'",
        room.code,
      ),
    ]);
    const complete = shared >= 4 && questioned >= PLAYER_COUNT;
    return {
      allowed: complete,
      reason: complete ? "公开线索和全员质询均已完成。" : `需公开至少 4 条线索（${shared}/4）并完成全员质询（${questioned}/${PLAYER_COUNT}）。`,
      progress: Math.min(shared, 4) + questioned,
      target: 4 + PLAYER_COUNT,
    };
  }

  if (room.phase === 7) {
    const count = await scalarCount(
      db,
      "SELECT COUNT(*) AS count FROM phase_submissions WHERE room_code = ? AND phase = 7 AND kind = 'timeline'",
      room.code,
    );
    return { allowed: count > 0, reason: count ? "时间线已经提交。" : "共享时间线尚未提交。", progress: count, target: 1 };
  }

  if (room.phase === 8) {
    const count = await scalarCount(
      db,
      `SELECT COUNT(*) AS count FROM players p
       WHERE p.room_code = ? AND (p.reserved_secret = 1 OR EXISTS (
         SELECT 1 FROM player_evidence e WHERE e.room_code = p.room_code
         AND e.player_id = p.id AND e.revealed_at IS NOT NULL
       ))`,
      room.code,
    );
    return {
      allowed: count >= PLAYER_COUNT,
      reason: count >= PLAYER_COUNT ? "全员已处理角色私证。" : `等待秘密陈述（${count}/${PLAYER_COUNT}）。`,
      progress: count,
      target: PLAYER_COUNT,
    };
  }

  if (room.phase === 10) {
    const count = await scalarCount(db, "SELECT COUNT(*) AS count FROM deductions WHERE room_code = ?", room.code);
    return {
      allowed: count >= PLAYER_COUNT,
      reason: count >= PLAYER_COUNT ? "全员答案已封存。" : `等待答案封存（${count}/${PLAYER_COUNT}）。`,
      progress: count,
      target: PLAYER_COUNT,
    };
  }

  return { allowed: true, reason: "当前阶段可以推进。", progress: 1, target: 1 };
}

async function publishReservedEvidenceFallbacks(db: D1Database, code: string) {
  const players = await listPlayers(db, code);
  for (const player of players.filter((item) => item.reserved_secret)) {
    const dossier = (await import("./story")).roles[player.role_index];
    if (dossier) {
      await addMessage(db, code, "host", "主持人 · 乌鸦", `${player.name}选择保留私证。${dossier.forcedDisclosure}`, null, "story-event");
    }
  }
}

export async function enterPhase(db: D1Database, room: RoomRow, nextPhase: number, now = Date.now()) {
  if (nextPhase < 0 || nextPhase >= phases.length) throw new Error("目标阶段不存在。");
  if (room.phase === 8 && nextPhase === 9) await publishReservedEvidenceFallbacks(db, room.code);

  const turnEnds = turnPhases.has(nextPhase) ? now + TURN_DURATION_SEC * 1000 : 0;
  await db
    .prepare(
      `UPDATE rooms SET phase = ?, phase_started_at = ?, phase_ends_at = ?,
       paused_at = NULL, hint_level = 0, turn_index = 0, turn_ends_at = ?,
       revision = revision + 1, updated_at = ? WHERE code = ?`,
    )
    .bind(nextPhase, now, phaseEndsAt(nextPhase, now), turnEnds, now, room.code)
    .run();
  await addMessage(db, room.code, "host", "主持人 · 乌鸦", hostScripts[nextPhase], null, "story-event", {
    phase: nextPhase,
  });

  if (nextPhase === 5) {
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", "【剧情事件·全港断电】钟楼配重在黑暗中发出一次错误报时：钟楼比标准时间慢二十分钟。", null, "story-event");
  } else if (nextPhase === 6) {
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", "【剧情事件·潮水退去】潮汐暗渠现在可以调查。物理水线与港务记录出现冲突。", null, "story-event");
  } else if (nextPhase === 7) {
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", "【剧情事件·底片冲洗完成】长曝光照片已经显影；请把人影出现的时刻放入两条时间轴。", null, "story-event");
  }
}

export async function advanceIfAllowed(
  db: D1Database,
  room: RoomRow,
  options: { automatic?: boolean } = {},
) {
  const gate = await phaseGate(db, room);
  if (!gate.allowed) return gate;
  await enterPhase(db, room, room.phase + 1);
  if (options.automatic) {
    await addMessage(db, room.code, "host", "主持人 · 乌鸦", "本阶段计时结束，乌鸦已经按规则推进流程。", null, "system");
  }
  return gate;
}

export async function maybeTick(db: D1Database, code: string) {
  let room = await findRoom(db, code);
  if (!room || !room.started || room.paused_at || room.phase >= 11) return room;
  const now = Date.now();

  if (turnPhases.has(room.phase) && room.turn_index < PLAYER_COUNT && room.turn_ends_at > 0 && now >= room.turn_ends_at) {
    const nextTurn = room.turn_index + 1;
    await db
      .prepare("UPDATE rooms SET turn_index = ?, turn_ends_at = ?, revision = revision + 1 WHERE code = ?")
      .bind(nextTurn, nextTurn < PLAYER_COUNT ? now + TURN_DURATION_SEC * 1000 : 0, code)
      .run();
    await addMessage(db, code, "host", "主持人 · 乌鸦", `第 ${nextTurn} 位玩家陈述时间结束，点名转交下一位。`, null, "system");
    room = await findRoom(db, code);
    if (!room) return null;
  }

  const duration = Math.max(1, room.phase_ends_at - room.phase_started_at);
  const ratio = (now - room.phase_started_at) / duration;
  const desiredHint = ratio >= 0.88 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.45 ? 1 : 0;
  if (desiredHint > room.hint_level) {
    for (let level = room.hint_level + 1; level <= desiredHint; level += 1) {
      await addMessage(db, code, "host", "主持人 · 乌鸦", `【${level} 级提示】${phaseHints[room.phase]?.[level - 1] ?? "请回到已公开证据继续核对。"}`, null, "host");
    }
    await db.prepare("UPDATE rooms SET hint_level = ?, revision = revision + 1 WHERE code = ?").bind(desiredHint, code).run();
    room = await findRoom(db, code);
    if (!room) return null;
  }

  if (room.phase_ends_at > 0 && now >= room.phase_ends_at && room.phase !== 10) {
    await advanceIfAllowed(db, room, { automatic: true });
    return findRoom(db, code);
  }
  return room;
}

export async function seedV2Game(db: D1Database, code: string) {
  const players = await listPlayers(db, code);
  if (players.length !== PLAYER_COUNT) throw new Error("固定六人到齐后才能开场。");

  const order = Array.from({ length: PLAYER_COUNT }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    const swap = Math.floor(random * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  const now = Date.now();
  const statements: D1PreparedStatement[] = players.map((player, index) =>
    db.prepare("UPDATE players SET role_index = ?, ready = 1 WHERE id = ?").bind(order[index], player.id),
  );
  for (const clue of cluePool) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO room_clues
           (room_code, clue_id, round, location_id) VALUES (?, ?, ?, ?)`,
        )
        .bind(code, clue.id, clue.round, clue.location),
    );
  }
  for (const player of players) {
    const evidence = privateEvidence[order[players.indexOf(player)]];
    if (evidence) {
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO player_evidence
             (room_code, player_id, evidence_id, forced) VALUES (?, ?, ?, 0)`,
          )
          .bind(code, player.id, evidence.id),
      );
    }
  }
  statements.push(
    db
      .prepare(
        `UPDATE rooms SET started = 1, phase = 0, phase_started_at = ?, phase_ends_at = ?,
         hint_level = 0, turn_index = 0, turn_ends_at = 0, revision = revision + 1,
         updated_at = ? WHERE code = ?`,
      )
      .bind(now, phaseEndsAt(0, now), now, code),
  );
  await db.batch(statements);
  await addMessage(db, code, "host", "主持人 · 乌鸦", hostScripts[0], null, "story-event", { phase: 0 });
}

export async function completeTurn(db: D1Database, room: RoomRow, playerId: string) {
  if (!turnPhases.has(room.phase)) throw new Error("当前不是点名陈述阶段。");
  const players = await listPlayers(db, room.code);
  const current = players[room.turn_index];
  if (!current || current.id !== playerId) throw new Error("现在还没有轮到你陈述。");
  const now = Date.now();
  const nextTurn = room.turn_index + 1;
  const kind = phaseSubmissionKinds[room.phase];
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO phase_submissions
         (room_code, player_id, phase, kind, payload_json, submitted_at)
         VALUES (?, ?, ?, ?, '{}', ?)`,
      )
      .bind(room.code, playerId, room.phase, kind, now),
    db
      .prepare(
        "UPDATE rooms SET turn_index = ?, turn_ends_at = ?, revision = revision + 1 WHERE code = ?",
      )
      .bind(nextTurn, nextTurn < PLAYER_COUNT ? now + TURN_DURATION_SEC * 1000 : 0, room.code),
  ]);
}

export async function pauseRoom(db: D1Database, room: RoomRow) {
  if (room.paused_at) throw new Error("房间已经暂停。");
  if (room.phase >= 11) throw new Error("复盘阶段无需暂停。");
  await db
    .prepare("UPDATE rooms SET paused_at = ?, revision = revision + 1 WHERE code = ?")
    .bind(Date.now(), room.code)
    .run();
}

export async function resumeRoom(db: D1Database, room: RoomRow) {
  if (!room.paused_at) throw new Error("房间当前没有暂停。");
  const now = Date.now();
  const pausedFor = Math.max(0, now - room.paused_at);
  await db
    .prepare(
      `UPDATE rooms SET paused_at = NULL, paused_total_ms = paused_total_ms + ?,
       phase_ends_at = phase_ends_at + ?,
       turn_ends_at = CASE WHEN turn_ends_at > 0 THEN turn_ends_at + ? ELSE 0 END,
       revision = revision + 1 WHERE code = ?`,
    )
    .bind(pausedFor, pausedFor, pausedFor, room.code)
    .run();
}

function outcomeForScore(score: number) {
  if (score >= 85) return { outcome: "fog-cleared", outcomeTitle: "雾散", summary: "今夜命案与十年前旧案形成完整证据闭环。" };
  if (score >= 65) return { outcome: "late-verdict", outcomeTitle: "迟到的判决", summary: "你们找到凶手，但仍有一部分旧案责任被历史掩盖。" };
  if (score >= 40) return { outcome: "killer-only", outcomeTitle: "只有凶手，没有真相", summary: "枪手被指认，白鹭号的完整责任链却未能复原。" };
  return { outcome: "second-letter", outcomeTitle: "第二封来信", summary: "关键证据再次沉入档案，雾港仍在等待下一次重查。" };
}

function majority(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] ?? "";
}

export async function calculateResult(db: D1Database, code: string) {
  const deductions = (
    await db
      .prepare(
        `SELECT d.suspect_player_id, d.weapon, d.escape_method, d.death_time,
         d.letter_author_player_id, suspect.role_index AS suspect_role,
         author.role_index AS author_role
         FROM deductions d
         JOIN players suspect ON suspect.id = d.suspect_player_id
         JOIN players author ON author.id = d.letter_author_player_id
         WHERE d.room_code = ?`,
      )
      .bind(code)
      .all<{
        suspect_player_id: string;
        weapon: string;
        escape_method: string;
        death_time: string;
        letter_author_player_id: string;
        suspect_role: number;
        author_role: number;
      }>()
  ).results;
  if (deductions.length < PLAYER_COUNT) throw new Error("必须等待六人全部封存答案。");

  let score = 0;
  if (majority(deductions.map((item) => String(item.suspect_role))) === "1") score += 35;
  if (majority(deductions.map((item) => item.weapon)) === "改装信号枪") score += 10;
  if (majority(deductions.map((item) => item.escape_method)) === "潮汐暗渠") score += 10;
  if (majority(deductions.map((item) => item.death_time)) === "标准时间 22:40") score += 20;
  if (majority(deductions.map((item) => String(item.author_role))) === "1") score += 5;

  const oldCase = await db
    .prepare(
      `SELECT
       MAX(CASE WHEN clue_id = 'r2-seal' AND shared_at IS NOT NULL THEN 1 ELSE 0 END) AS seal_shared,
       MAX(CASE WHEN clue_id = 'r2-autopsy' AND shared_at IS NOT NULL THEN 1 ELSE 0 END) AS autopsy_shared
       FROM room_clues WHERE room_code = ?`,
    )
    .bind(code)
    .first<{ seal_shared: number; autopsy_shared: number }>();
  const evidence = await db
    .prepare(
      `SELECT
       MAX(CASE WHEN evidence_id = 'p05-police-notes' AND revealed_at IS NOT NULL THEN 1 ELSE 0 END) AS police,
       MAX(CASE WHEN evidence_id = 'p01-lu-notes' AND revealed_at IS NOT NULL THEN 1 ELSE 0 END) AS reporter
       FROM player_evidence WHERE room_code = ?`,
    )
    .bind(code)
    .first<{ police: number; reporter: number }>();
  if (oldCase?.seal_shared || evidence?.police) score += 10;
  if (oldCase?.autopsy_shared || evidence?.reporter) score += 10;

  const result = outcomeForScore(score);
  const now = Date.now();
  await db
    .prepare(
      `UPDATE rooms SET final_score = ?, outcome = ?, phase = 11,
       phase_started_at = ?, phase_ends_at = ?, ended_at = ?, revision = revision + 1
       WHERE code = ?`,
    )
    .bind(score, result.outcome, now, phaseEndsAt(11, now), now, code)
    .run();
  await addMessage(db, code, "host", "主持人 · 乌鸦", hostScripts[11], null, "story-event", { score });
  await bumpRoom(db, code, now);
  return { score, ...result };
}
