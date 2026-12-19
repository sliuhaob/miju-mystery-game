"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { caseId, library, type CaseId } from "./game/library";
import type { SoloView } from "./game/solo";
import type {
  ClueItem,
  DeductionInput,
  PrivateEvidence,
  TeamResult,
  TimelineEvent,
  TimelinePlacement,
  TruthContent,
} from "./game/types";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export type VisibleClue = ClueItem & {
  discoveredBy?: string | null;
  sharedAt?: number | null;
};

export type RoomPlayer = {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  online?: boolean;
  role?: string;
  roleDescription?: string;
  initial: string;
  identityRevealed?: boolean;
  lastConfirmedPhase?: number;
  reservedSecret?: boolean;
  publicProfile?: string;
  background?: string;
  relationships?: string[];
  openingScript?: string;
  secret?: string;
  objectives?: string[];
  timeline?: string[];
  secondAct?: string;
  forcedDisclosure?: string;
  clueIds?: string[];
  clues?: VisibleClue[];
  privateEvidence?: PrivateEvidence & { revealed: boolean };
  hasSubmittedDeduction?: boolean;
  submittedPhases?: Array<{ phase: number; kind: string }>;
  hasVoted?: boolean;
};

export type RoomMessage = {
  id: string;
  speaker: "host" | "player";
  sender: string;
  text: string;
  kind?: string;
  payload?: Record<string, unknown>;
  stamp: string;
};

export type RoomSnapshot = {
  buildVersion?: string;
  caseVersion?: string;
  roomCode: string;
  players: RoomPlayer[];
  self?: RoomPlayer;
  messages: RoomMessage[];
  phase: number;
  phaseCount?: number;
  phaseStartedAt: number;
  phaseEndsAt?: number;
  paused?: boolean;
  pausedAt?: number | null;
  hintLevel?: number;
  currentHint?: string;
  turnIndex?: number;
  turnEndsAt?: number;
  currentTurnPlayerId?: string;
  revision?: number;
  started: boolean;
  gate?: { allowed: boolean; reason: string; progress: number; target: number };
  searchLocations?: Array<{ round: number; location: string; total: number; remaining: number }>;
  publicClues?: VisibleClue[];
  publicEvidence?: Array<PrivateEvidence & { playerId: string; playerName: string; forced: boolean }>;
  timeline?: {
    events: TimelineEvent[];
    slots: string[];
    secondarySlots: string[];
    answers?: Record<string, { standardSlot: string; clockSlot: string }>;
    placements: TimelinePlacement[];
    submitted: boolean;
  };
  deductionOptions?: { weapons: string[]; escapes: string[]; deathTimes: string[] };
  deductionsSubmitted?: number;
  deductionResults?: Array<{
    playerId: string;
    playerName?: string;
    suspectName?: string;
    weapon: string;
    escapeMethod: string;
    deathTime: string;
    letterAuthorName?: string;
  }>;
  votesSubmitted?: number;
  voteResults?: Array<{ targetId: string; name: string; role?: string; votes: number }>;
  solved?: boolean;
  result?: TeamResult;
  truth?: TruthContent;
  solution?: {value:string; reason:string}[];
  reviewRoles?: Array<{
    playerId: string;
    playerName: string;
    role: string;
    roleDescription: string;
    secret: string;
    ending: string;
    marks: number;
    tasksTotal: number;
  }>;
};

type RoomIdentity = {
  mode: "host" | "guest";
  roomCode: string;
  playerId: string;
  token: string;
  name: string;
};

type ApiResponse = {
  ok: boolean;
  error?: string;
  solo?: SoloView;
  identity?: RoomIdentity;
  snapshot?: RoomSnapshot;
};

const localSessionKey = "miju-room-identity-v3";
const oldSessionKey = "miju-room-session-v2";
const hostedApiOrigin = "https://miju-mystery-0727.red-dill-8310.chatgpt.site";
const requestTimeoutMs = 12_000;
const syncIntervalMs = 1_800;
const clientVersion = "fog-v2";

function apiEndpoint() {
  if (typeof window === "undefined") return "/api/room";
  return window.location.hostname.endsWith("github.io")
    ? `${hostedApiOrigin}/api/room`
    : "/api/room";
}

function safeName(name: string) {
  return name.replace(/\s+/g, " ").trim().slice(0, 12);
}

function safeRoomCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export async function roomRequest(
  method: "GET" | "POST",
  payload: Record<string, unknown>,
): Promise<ApiResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const url = new URL(apiEndpoint(), window.location.href);
    const init: RequestInit = {
      method,
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
    };
    if (method === "GET") {
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
      });
    } else {
      init.body = JSON.stringify(payload);
    }
    const response = await fetch(url, init);
    const data = (await response.json().catch(() => ({}))) as ApiResponse;
    if (!response.ok || !data.ok) throw new Error(data.error || `房间服务器返回错误（${response.status}）`);
    return data;
  } catch (requestError) {
    if (requestError instanceof DOMException && requestError.name === "AbortError") {
      throw new Error("连接房间服务器超时，请检查网络后重试。");
    }
    throw requestError;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function useMultiplayerRoom() {
  const [mode, setMode] = useState<"idle" | "host" | "guest">("idle");
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [selfId, setSelfId] = useState("");
  const [error, setError] = useState("");
  const identityRef = useRef<RoomIdentity | null>(null);
  const failedSyncsRef = useRef(0);

  const applySnapshot = useCallback((next: RoomSnapshot) => {
    setSnapshot(previous => previous?.roomCode === next.roomCode && (previous.revision ?? 0) > (next.revision ?? 0) ? previous : next);
    setRoomCode(next.roomCode);
  }, []);

  const rememberIdentity = useCallback((identity: RoomIdentity) => {
    identityRef.current = identity;
    setMode(identity.mode);
    setSelfId(identity.playerId);
    setRoomCode(identity.roomCode);
    window.localStorage.setItem(localSessionKey, JSON.stringify(identity));
    window.sessionStorage.removeItem(oldSessionKey);
  }, []);

  const resetLocal = useCallback(() => {
    identityRef.current = null;
    failedSyncsRef.current = 0;
    window.localStorage.removeItem(localSessionKey);
    window.sessionStorage.removeItem(oldSessionKey);
    setMode("idle");
    setStatus("idle");
    setSnapshot(null);
    setRoomCode("");
    setSelfId("");
    setError("");
  }, []);

  const syncIdentity = useCallback(
    async (identity: RoomIdentity, quiet = false) => {
      try {
        const data = await roomRequest("GET", {
          roomCode: identity.roomCode,
          playerId: identity.playerId,
          token: identity.token,
        });
        if (!data.snapshot) throw new Error("房间服务器没有返回状态。");
        if (identityRef.current?.token !== identity.token) return;
        applySnapshot(data.snapshot);
        failedSyncsRef.current = 0;
        setStatus("connected");
        setError("");
      } catch (syncError) {
        if (identityRef.current?.token !== identity.token) return;
        failedSyncsRef.current += 1;
        if (failedSyncsRef.current >= 3 || !quiet) {
          setStatus("error");
          setError(syncError instanceof Error ? syncError.message : "连接房间服务器失败。");
        } else {
          setStatus("connecting");
        }
      }
    },
    [applySnapshot],
  );

  const runAction = useCallback(
    async (action: string, fields: Record<string, unknown> = {}) => {
      const identity = identityRef.current;
      if (!identity) return false;
      const payload = {
        action,
        roomCode: identity.roomCode,
        playerId: identity.playerId,
        token: identity.token,
        requestId: crypto.randomUUID(),
        ...fields,
      };
      try {
        let data: ApiResponse;
        try {
          data = await roomRequest("POST", payload);
        } catch (failure) {
          if (!(failure instanceof TypeError)) throw failure;
          data = await roomRequest("POST", payload);
        }
        if (identityRef.current?.token !== identity.token) return false;
        if (data.snapshot) applySnapshot(data.snapshot);
        setStatus("connected");
        setError("");
        return true;
      } catch (actionError) {
        setStatus("error");
        setError(actionError instanceof Error ? actionError.message : "操作未能同步，请重试。");
        return false;
      }
    },
    [applySnapshot],
  );

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.has("solo") && !query.has("room")) return;
    const raw = window.localStorage.getItem(localSessionKey) ?? window.sessionStorage.getItem(oldSessionKey);
    if (!raw) return;
    let timer: number | undefined;
    try {
      const identity = JSON.parse(raw) as RoomIdentity;
      const invitedRoom = safeRoomCode(new URLSearchParams(window.location.search).get("room") || "");
      if (!identity.token || !identity.playerId || !identity.roomCode || (invitedRoom && invitedRoom !== identity.roomCode)) return;
      timer = window.setTimeout(() => {
        rememberIdentity(identity);
        setStatus("connecting");
        void syncIdentity(identity);
      }, 0);
    } catch {
      window.localStorage.removeItem(localSessionKey);
      window.sessionStorage.removeItem(oldSessionKey);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [rememberIdentity, syncIdentity]);

  useEffect(() => {
    if (mode === "idle") return;
    const timer = window.setInterval(() => {
      const identity = identityRef.current;
      if (identity) void syncIdentity(identity, true);
    }, syncIntervalMs);
    return () => window.clearInterval(timer);
  }, [mode, syncIdentity]);

  const hostRoom = useCallback(
    async (displayName: string, selected: CaseId = "fog-v2") => {
      const name = safeName(displayName);
      if (!name) return setError("先给自己取一个昵称。");
      resetLocal();
      setMode("host");
      setStatus("connecting");
      try {
        const data = await roomRequest("POST", { action: "create", name, clientVersion, caseId: selected });
        if (!data.identity || !data.snapshot) throw new Error("房间创建失败，请重试。");
        rememberIdentity(data.identity);
        applySnapshot(data.snapshot);
        setStatus("connected");
      } catch (createError) {
        setMode("idle");
        setStatus("error");
        setError(createError instanceof Error ? createError.message : "房间创建失败，请重试。");
      }
    },
    [applySnapshot, rememberIdentity, resetLocal],
  );

  const joinRoom = useCallback(
    async (codeInput: string, displayName: string) => {
      const code = safeRoomCode(codeInput);
      const currentIdentity = identityRef.current;
      if (currentIdentity?.roomCode === code) {
        setStatus("connecting");
        return void syncIdentity(currentIdentity);
      }
      const name = safeName(displayName);
      if (code.length !== 6) return setError("请输入 6 位房间码。");
      if (!name) return setError("先给自己取一个昵称。");
      resetLocal();
      setMode("guest");
      setStatus("connecting");
      try {
        const data = await roomRequest("POST", { action: "join", roomCode: code, name, clientVersion, supportsSnow: true });
        if (!data.identity || !data.snapshot) throw new Error("加入房间失败，请重试。");
        rememberIdentity(data.identity);
        applySnapshot(data.snapshot);
        setStatus("connected");
      } catch (joinError) {
        setMode("idle");
        setStatus("error");
        setError(joinError instanceof Error ? joinError.message : "加入房间失败，请重试。");
      }
    },
    [applySnapshot, rememberIdentity, resetLocal, syncIdentity],
  );

  const leaveRoom = useCallback(() => {
    const identity = identityRef.current;
    if (identity) {
      void roomRequest("POST", {
        action: "leave",
        roomCode: identity.roomCode,
        playerId: identity.playerId,
        token: identity.token,
        requestId: crypto.randomUUID(),
      }).catch(() => undefined);
    }
    resetLocal();
  }, [resetLocal]);

  const self = useMemo(
    () => snapshot?.self ?? snapshot?.players.find((player) => player.id === selfId),
    [selfId, snapshot],
  );
  const players = snapshot?.players ?? [];
  const inviteUrl = useMemo(() => {
    if (!roomCode || typeof window === "undefined") return "";
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", roomCode);
    url.searchParams.set("case", caseId(snapshot?.caseVersion));
    return url.toString();
  }, [roomCode, snapshot?.caseVersion]);
  const canStart =
    mode === "host" &&
    status === "connected" &&
    players.length === 6 &&
    players.every((player) => player.online !== false && (player.isHost || player.ready));

  return {
    mode,
    story: library[caseId(snapshot?.caseVersion)],
    status,
    error,
    snapshot,
    roomCode,
    inviteUrl,
    players,
    self,
    messages: snapshot?.messages ?? [],
    phase: snapshot?.phase ?? 0,
    phaseStartedAt: snapshot?.phaseStartedAt ?? 0,
    phaseEndsAt: snapshot?.phaseEndsAt ?? 0,
    started: snapshot?.started ?? false,
    paused: snapshot?.paused ?? false,
    canStart,
    hostRoom,
    joinRoom,
    leaveRoom,
    setReady: (ready: boolean) => void runAction("ready", { ready }),
    sendChat: (text: string) => void runAction("chat", { text: text.trim().slice(0, 280) }),
    startGame: () => void runAction("start"),
    advancePhase: () => void runAction("advance"),
    confirmPhase: () => void runAction("confirm-phase"),
    completeQuestion: () => void runAction("complete-question"),
    revealIdentity: () => void runAction("reveal-identity"),
    searchLocation: (location: string) => void runAction("search", { location }),
    shareClue: (clueId: string) => void runAction("share-clue", { clueId }),
    completeTurn: () => void runAction("complete-turn"),
    moveTimeline: (placement: TimelinePlacement, field: "standardSlot" | "clockSlot") =>
      void runAction("move-timeline", { eventId: placement.eventId, [field]: placement[field] }),
    submitTimeline: () => void runAction("submit-timeline"),
    revealEvidence: () => void runAction("reveal-evidence"),
    reserveSecret: () => void runAction("reserve-secret"),
    submitDeduction: (answer: DeductionInput) => void runAction("submit-deduction", answer),
    pauseRoom: () => void runAction("pause"),
    resumeRoom: () => void runAction("resume"),
    requestHint: () => void runAction("request-hint"),
  };
}
