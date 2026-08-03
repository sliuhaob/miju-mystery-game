import { phases } from "../../game/fog-public";
import { PLAYER_COUNT } from "../../game/phase-rules";
import {
  cluesById,
  deductionOptions,
  legacyClueRounds,
  phaseHints,
  privateEvidence,
  roles,
  timelineEvents,
  timelineSlots,
  truth,
} from "./fog-private";
import { phaseGate } from "./room-machine";
import { findRoom, listPlayers, type MessageRow, type PlayerRow } from "./room-repository";

function parseLegacyClueIds(value: string) {
  try {
    const parsed = JSON.parse(value || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (clueId): clueId is string => typeof clueId === "string" && legacyClueRounds.has(clueId),
    );
  } catch {
    return [];
  }
}

async function messages(db: D1Database, code: string) {
  const result = await db
    .prepare(
      `SELECT id, speaker, sender, text, kind, payload_json, stamp FROM (
       SELECT id, speaker, sender, text, kind, payload_json, stamp, created_at
       FROM messages WHERE room_code = ? ORDER BY created_at DESC LIMIT 150
       ) ORDER BY created_at ASC`,
    )
    .bind(code)
    .all<MessageRow>();
  return result.results.map((message) => ({
    id: message.id,
    speaker: message.speaker,
    sender: message.sender,
    text: message.text,
    kind: message.kind,
    payload: message.payload_json ? JSON.parse(message.payload_json) : undefined,
    stamp: message.stamp,
  }));
}

function publicPlayer(player: PlayerRow, recipientId: string, review = false, started = true) {
  const dossier = roles[Math.max(0, Math.min(roles.length - 1, player.role_index))];
  const isSelf = player.id === recipientId;
  const dossierVisible = isSelf && started;
  const roleVisible = dossierVisible || Boolean(player.identity_revealed) || review;
  return {
    id: player.id,
    name: player.name,
    ready: Boolean(player.ready),
    isHost: Boolean(player.is_host),
    online: Date.now() - player.last_seen_at < 15_000,
    initial: roleVisible ? dossier.initial : Array.from(player.name)[0] || "客",
    role: roleVisible ? dossier.role : undefined,
    roleDescription: roleVisible ? dossier.roleDescription : undefined,
    identityRevealed: Boolean(player.identity_revealed) || review,
    lastConfirmedPhase: player.last_confirmed_phase,
    reservedSecret: isSelf || review ? Boolean(player.reserved_secret) : undefined,
    ...(dossierVisible
      ? {
          publicProfile: dossier.publicProfile,
          background: dossier.background,
          relationships: dossier.relationships,
          openingScript: dossier.openingScript,
          secret: dossier.secret,
          objectives: dossier.objectives,
          timeline: dossier.timeline,
          secondAct: dossier.secondAct,
          forcedDisclosure: dossier.forcedDisclosure,
        }
      : {}),
  };
}

async function v1Snapshot(db: D1Database, code: string, recipientId: string) {
  const room = await findRoom(db, code);
  if (!room) return null;
  const players = await listPlayers(db, code);
  const revealRoles = room.phase >= 7;
  const voteResults = players
    .map((target) => ({
      targetId: target.id,
      name: target.name,
      role: roles[target.role_index]?.role,
      votes: players.filter((voter) => voter.vote_target === target.id).length,
      roleIndex: target.role_index,
    }))
    .filter((result) => result.votes > 0)
    .sort((left, right) => right.votes - left.votes);
  const highestVotes = voteResults[0]?.votes ?? 0;
  const leaders = voteResults.filter((result) => result.votes === highestVotes);
  return {
    caseVersion: "fog-v1",
    roomCode: room.code,
    phase: room.phase,
    phaseStartedAt: room.phase_started_at,
    phaseEndsAt: 0,
    started: Boolean(room.started),
    paused: false,
    revision: room.revision,
    players: players.map((player) => {
      const base = publicPlayer(player, recipientId, revealRoles, Boolean(room.started));
      const isSelf = player.id === recipientId;
      const clueIds = isSelf ? parseLegacyClueIds(player.clue_ids) : [];
      return {
        ...base,
        clueIds: isSelf ? clueIds : undefined,
        clues: isSelf ? clueIds.flatMap((id) => (cluesById.get(id) ? [cluesById.get(id)] : [])) : undefined,
        hasVoted: isSelf ? Boolean(player.vote_target) : undefined,
      };
    }),
    votesSubmitted: players.filter((player) => player.vote_target).length,
    voteResults: revealRoles ? voteResults.map(({ targetId, name, role, votes }) => ({ targetId, name, role, votes })) : [],
    solved: revealRoles && leaders.length === 1 && leaders[0]?.roleIndex === 1 && highestVotes > 0,
    truth: revealRoles ? truth : undefined,
    messages: await messages(db, code),
  };
}

export async function roomSnapshot(db: D1Database, code: string, recipientId: string) {
  const room = await findRoom(db, code);
  if (!room) return null;
  if (room.case_version !== "fog-v2") return v1Snapshot(db, code, recipientId);

  const players = await listPlayers(db, code);
  const self = players.find((player) => player.id === recipientId);
  if (!self) return null;
  const review = room.phase >= 11 && players.length === PLAYER_COUNT;
  const [clueRows, evidenceRows, placementRows, submissionRows, deductionRows, gate] = await Promise.all([
    db
      .prepare(
        `SELECT clue_id, round, location_id, discovered_by, discovered_at, shared_at, shared_by
         FROM room_clues WHERE room_code = ? ORDER BY round, location_id, clue_id`,
      )
      .bind(code)
      .all<{
        clue_id: string;
        round: number;
        location_id: string;
        discovered_by: string | null;
        discovered_at: number | null;
        shared_at: number | null;
        shared_by: string | null;
      }>(),
    db
      .prepare(
        `SELECT player_id, evidence_id, revealed_at, forced FROM player_evidence
         WHERE room_code = ? ORDER BY evidence_id`,
      )
      .bind(code)
      .all<{ player_id: string; evidence_id: string; revealed_at: number | null; forced: number }>(),
    db
      .prepare(
        `SELECT event_id, standard_slot, clock_slot, updated_by, updated_at
         FROM timeline_placements WHERE room_code = ? ORDER BY event_id`,
      )
      .bind(code)
      .all<{
        event_id: string;
        standard_slot: string;
        clock_slot: string;
        updated_by: string;
        updated_at: number;
      }>(),
    db
      .prepare(
        `SELECT player_id, phase, kind FROM phase_submissions
         WHERE room_code = ? ORDER BY submitted_at`,
      )
      .bind(code)
      .all<{ player_id: string; phase: number; kind: string }>(),
    db
      .prepare(
        `SELECT player_id, suspect_player_id, weapon, escape_method, death_time,
         letter_author_player_id, submitted_at FROM deductions WHERE room_code = ?`,
      )
      .bind(code)
      .all<{
        player_id: string;
        suspect_player_id: string;
        weapon: string;
        escape_method: string;
        death_time: string;
        letter_author_player_id: string;
        submitted_at: number;
      }>(),
    phaseGate(db, room),
  ]);

  const discoveredForSelf = clueRows.results.filter((row) => row.discovered_by === recipientId);
  const sharedRows = clueRows.results.filter((row) => row.shared_at !== null);
  const visibleClueRows = new Map(
    [...discoveredForSelf, ...sharedRows].map((row) => [row.clue_id, row]),
  );
  const clueView = [...visibleClueRows.values()].flatMap((row) => {
    const clue = cluesById.get(row.clue_id);
    return clue ? [{ ...clue, discoveredBy: row.discovered_by, sharedAt: row.shared_at }] : [];
  });
  const searchLocations = [...new Set(clueRows.results.map((row) => `${row.round}|${row.location_id}`))].map((key) => {
    const [roundText, location] = key.split("|");
    const rows = clueRows.results.filter((row) => row.round === Number(roundText) && row.location_id === location);
    return {
      round: Number(roundText),
      location,
      total: rows.length,
      remaining: rows.filter((row) => !row.discovered_by).length,
    };
  });
  const selfEvidenceRow = evidenceRows.results.find((row) => row.player_id === recipientId);
  const selfEvidence = selfEvidenceRow
    ? privateEvidence.find((item) => item.id === selfEvidenceRow.evidence_id)
    : undefined;
  const publicEvidence = evidenceRows.results.flatMap((row) => {
    if (row.revealed_at === null && !review) return [];
    const item = privateEvidence.find((evidence) => evidence.id === row.evidence_id);
    const owner = players.find((player) => player.id === row.player_id);
    return item && owner
      ? [{ ...item, playerId: owner.id, playerName: owner.name, forced: Boolean(row.forced) }]
      : [];
  });
  const deductionResults = review
    ? deductionRows.results.map((deduction) => ({
        ...deduction,
        playerName: players.find((player) => player.id === deduction.player_id)?.name,
        suspectName: players.find((player) => player.id === deduction.suspect_player_id)?.name,
        letterAuthorName: players.find((player) => player.id === deduction.letter_author_player_id)?.name,
      }))
    : [];
  const voteResults = review
    ? players
        .map((target) => ({
          targetId: target.id,
          name: target.name,
          role: roles[target.role_index]?.role,
          votes: deductionRows.results.filter((answer) => answer.suspect_player_id === target.id).length,
        }))
        .filter((item) => item.votes > 0)
        .sort((left, right) => right.votes - left.votes)
    : [];
  const outcomeTitles: Record<string, [string, string]> = {
    "fog-cleared": ["雾散", "今夜命案与十年前旧案形成完整证据闭环。"],
    "late-verdict": ["迟到的判决", "你们找到凶手，但仍有一部分旧案责任被历史掩盖。"],
    "killer-only": ["只有凶手，没有真相", "枪手被指认，白鹭号的完整责任链却未能复原。"],
    "second-letter": ["第二封来信", "关键证据再次沉入档案，雾港仍在等待下一次重查。"],
  };
  const outcome = room.outcome ? outcomeTitles[room.outcome] : undefined;
  const roleTaskClues = [
    ["r2-autopsy", "r1-letter"],
    ["r2-manifest", "r1-letter"],
    ["r2-tide", "r2-manifest"],
    ["r2-tea", "r2-spring"],
    ["r2-seal", "r1-hatch"],
    ["r2-photo", "r2-manifest"],
  ];

  return {
    buildVersion: "fog-v2.0",
    caseVersion: room.case_version,
    roomCode: room.code,
    phase: room.phase,
    phaseStartedAt: room.phase_started_at,
    phaseEndsAt: room.phase_ends_at,
    paused: Boolean(room.paused_at),
    pausedAt: room.paused_at,
    hintLevel: room.hint_level,
    currentHint: room.hint_level > 0 ? phaseHints[room.phase]?.[room.hint_level - 1] : undefined,
    turnIndex: room.turn_index,
    turnEndsAt: room.turn_ends_at,
    currentTurnPlayerId: players[room.turn_index]?.id,
    revision: room.revision,
    started: Boolean(room.started),
    gate,
    players: players.map((player) => publicPlayer(player, recipientId, review, Boolean(room.started))),
    self: {
      ...publicPlayer(self, recipientId, review, Boolean(room.started)),
      clueIds: discoveredForSelf.map((row) => row.clue_id),
      clues: clueView.filter((clue) => clue.discoveredBy === recipientId),
      privateEvidence: selfEvidence ? { ...selfEvidence, revealed: Boolean(selfEvidenceRow?.revealed_at) } : undefined,
      hasSubmittedDeduction: deductionRows.results.some((row) => row.player_id === recipientId),
      submittedPhases: submissionRows.results
        .filter((row) => row.player_id === recipientId)
        .map((row) => ({ phase: row.phase, kind: row.kind })),
    },
    publicClues: clueView.filter((clue) => clue.sharedAt !== null),
    searchLocations,
    publicEvidence,
    timeline:
      room.phase >= 7
        ? {
            events: timelineEvents,
            slots: timelineSlots,
            placements: placementRows.results.map((row) => ({
              eventId: row.event_id,
              standardSlot: row.standard_slot,
              clockSlot: row.clock_slot,
              updatedBy: row.updated_by,
            })),
            submitted: submissionRows.results.some((row) => row.phase === 7 && row.kind === "timeline"),
          }
        : undefined,
    deductionOptions: room.phase >= 10 ? deductionOptions : undefined,
    deductionsSubmitted: deductionRows.results.length,
    deductionResults,
    voteResults,
    result:
      review && outcome
        ? {
            score: room.final_score ?? 0,
            outcome: room.outcome,
            outcomeTitle: outcome[0],
            summary: outcome[1],
          }
        : undefined,
    truth: review ? truth : undefined,
    reviewRoles: review
      ? players.map((player) => {
          const evidenceMark = evidenceRows.results.some(
            (row) => row.player_id === player.id && row.revealed_at !== null,
          )
            ? 1
            : 0;
          const clueMarks = (roleTaskClues[player.role_index] ?? []).filter((clueId) =>
            clueRows.results.some((row) => row.clue_id === clueId && row.shared_at !== null),
          ).length;
          const marks = evidenceMark + clueMarks;
          return {
            playerId: player.id,
            playerName: player.name,
            ...roles[player.role_index],
            marks,
            tasksTotal: 3,
            ending: roles[player.role_index].endings[3 - marks],
          };
        })
      : undefined,
    messages: await messages(db, code),
    phaseCount: phases.length,
  };
}
