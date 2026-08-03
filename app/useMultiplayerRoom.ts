"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClueItem, TruthContent } from "./game/types";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export type RoomPlayer = {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  role?: string;
  roleDescription?: string;
  initial: string;
  publicProfile?: string;
  openingScript?: string;
  secret?: string;
  objectives?: string[];
  timeline?: string[];
  secondAct?: string;
  clueIds?: string[];
  clues?: ClueItem[];
  hasVoted?: boolean;
};

export type RoomMessage = {
  id: string;
  speaker: "host" | "player";
  sender: string;
  text: string;
  stamp: string;
};

type RoomSnapshot = {
  roomCode: string;
  players: RoomPlayer[];
  messages: RoomMessage[];
  phase: number;
  phaseStartedAt: number;
  started: boolean;
  votesSubmitted: number;
  voteResults: Array<{
    targetId: string;
    name: string;
    role?: string;
    votes: number;
  }>;
  solved: boolean;
  truth?: TruthContent;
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
  identity?: RoomIdentity;
  snapshot?: RoomSnapshot;
};

const sessionKey = "miju-room-session-v2";
const hostedApiOrigin = "https://miju-mystery-0727.red-dill-8310.chatgpt.site";
const requestTimeoutMs = 10_000;
const syncIntervalMs = 1_800;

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

async function roomRequest(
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
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      });
    } else {
      init.body = JSON.stringify(payload);
    }

    const response = await fetch(url, init);
    const data = (await response.json().catch(() => ({}))) as ApiResponse;
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `房间服务器返回错误（${response.status}）`);
    }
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
  const [roomCode, setRoomCode] = useState("");
  const [selfId, setSelfId] = useState("");
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [phase, setPhase] = useState(0);
  const [phaseStartedAt, setPhaseStartedAt] = useState(0);
  const [started, setStarted] = useState(false);
  const [votesSubmitted, setVotesSubmitted] = useState(0);
  const [voteResults, setVoteResults] = useState<RoomSnapshot["voteResults"]>([]);
  const [solved, setSolved] = useState(false);
  const [truth, setTruth] = useState<TruthContent | null>(null);
  const [error, setError] = useState("");
  const identityRef = useRef<RoomIdentity | null>(null);
  const failedSyncsRef = useRef(0);

  const applySnapshot = useCallback((snapshot: RoomSnapshot) => {
    setRoomCode(snapshot.roomCode);
    setPlayers(snapshot.players);
    setMessages(snapshot.messages);
    setPhase(snapshot.phase);
    setPhaseStartedAt(snapshot.phaseStartedAt);
    setStarted(snapshot.started);
    setVotesSubmitted(snapshot.votesSubmitted);
    setVoteResults(snapshot.voteResults);
    setSolved(snapshot.solved);
    setTruth(snapshot.truth ?? null);
  }, []);

  const rememberIdentity = useCallback((identity: RoomIdentity) => {
    identityRef.current = identity;
    setMode(identity.mode);
    setRoomCode(identity.roomCode);
    setSelfId(identity.playerId);
    window.sessionStorage.setItem(sessionKey, JSON.stringify(identity));
  }, []);

  const resetLocal = useCallback(() => {
    identityRef.current = null;
    failedSyncsRef.current = 0;
    window.sessionStorage.removeItem(sessionKey);
    setMode("idle");
    setStatus("idle");
    setRoomCode("");
    setSelfId("");
    setPlayers([]);
    setMessages([]);
    setPhase(0);
    setPhaseStartedAt(0);
    setStarted(false);
    setVotesSubmitted(0);
    setVoteResults([]);
    setSolved(false);
    setTruth(null);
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
      if (!identity) return;

      try {
        const data = await roomRequest("POST", {
          action,
          roomCode: identity.roomCode,
          playerId: identity.playerId,
          token: identity.token,
          ...fields,
        });
        if (data.snapshot) applySnapshot(data.snapshot);
        setStatus("connected");
        setError("");
      } catch (actionError) {
        setStatus("error");
        setError(actionError instanceof Error ? actionError.message : "操作未能同步，请重试。");
      }
    },
    [applySnapshot],
  );

  useEffect(() => {
    const rawSession = window.sessionStorage.getItem(sessionKey);
    if (!rawSession) return;
    let restoreTimer: number | undefined;

    try {
      const identity = JSON.parse(rawSession) as RoomIdentity;
      const invitedRoom = safeRoomCode(new URLSearchParams(window.location.search).get("room") || "");
      if (
        !identity.token ||
        !identity.playerId ||
        !identity.roomCode ||
        (invitedRoom && invitedRoom !== identity.roomCode)
      ) {
        window.sessionStorage.removeItem(sessionKey);
        return;
      }
      restoreTimer = window.setTimeout(() => {
        rememberIdentity(identity);
        setStatus("connecting");
        void syncIdentity(identity);
      }, 0);
    } catch {
      window.sessionStorage.removeItem(sessionKey);
    }
    return () => {
      if (restoreTimer !== undefined) window.clearTimeout(restoreTimer);
    };
  }, [rememberIdentity, syncIdentity]);

  useEffect(() => {
    const identity = identityRef.current;
    if (!identity || mode === "idle") return;
    const timer = window.setInterval(() => {
      const currentIdentity = identityRef.current;
      if (currentIdentity) void syncIdentity(currentIdentity, true);
    }, syncIntervalMs);
    return () => window.clearInterval(timer);
  }, [mode, syncIdentity]);

  const hostRoom = useCallback(
    async (displayName: string) => {
      const currentIdentity = identityRef.current;
      if (currentIdentity?.mode === "host") {
        setStatus("connecting");
        setError("");
        void syncIdentity(currentIdentity);
        return;
      }
      const name = safeName(displayName);
      if (!name) {
        setError("先给自己取一个昵称。");
        return;
      }

      resetLocal();
      setMode("host");
      setStatus("connecting");
      try {
        const data = await roomRequest("POST", { action: "create", name });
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
    [applySnapshot, rememberIdentity, resetLocal, syncIdentity],
  );

  const joinRoom = useCallback(
    async (codeInput: string, displayName: string) => {
      const code = safeRoomCode(codeInput);
      const currentIdentity = identityRef.current;
      if (currentIdentity && currentIdentity.roomCode === code) {
        setStatus("connecting");
        setError("");
        void syncIdentity(currentIdentity);
        return;
      }

      const name = safeName(displayName);
      if (code.length !== 6) {
        setError("请输入 6 位房间码。");
        return;
      }
      if (!name) {
        setError("先给自己取一个昵称。");
        return;
      }

      resetLocal();
      setMode("guest");
      setRoomCode(code);
      setStatus("connecting");
      try {
        const data = await roomRequest("POST", { action: "join", roomCode: code, name });
        if (!data.identity || !data.snapshot) throw new Error("加入房间失败，请重试。");
        rememberIdentity(data.identity);
        applySnapshot(data.snapshot);
        setStatus("connected");
      } catch (joinError) {
        setMode("idle");
        setRoomCode(code);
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
      }).catch(() => undefined);
    }
    resetLocal();
  }, [resetLocal]);

  const setReady = useCallback(
    (ready: boolean) => {
      void runAction("ready", { ready });
    },
    [runAction],
  );

  const sendChat = useCallback(
    (rawText: string) => {
      const text = rawText.trim().slice(0, 280);
      if (text) void runAction("chat", { text });
    },
    [runAction],
  );

  const startGame = useCallback(
    (introText: string) => {
      void runAction("start", { narration: introText.slice(0, 1200) });
    },
    [runAction],
  );

  const advancePhase = useCallback(
    (nextPhase: number, narration: string) => {
      void runAction("advance", {
        phase: Math.max(0, Math.min(7, Math.floor(nextPhase))),
        narration: narration.slice(0, 1200),
      });
    },
    [runAction],
  );

  const searchClue = useCallback(
    (clueId: string) => {
      void runAction("search", { clueId });
    },
    [runAction],
  );

  const submitVote = useCallback(
    (targetId: string) => {
      void runAction("vote", { targetId });
    },
    [runAction],
  );

  const canStart = useMemo(
    () =>
      mode === "host" &&
      status === "connected" &&
      players.length === 6 &&
      players.every((player) => player.isHost || player.ready),
    [mode, players, status],
  );

  const self = useMemo(
    () => players.find((player) => player.id === selfId),
    [players, selfId],
  );

  const inviteUrl = useMemo(() => {
    if (!roomCode || typeof window === "undefined") return "";
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", roomCode);
    return url.toString();
  }, [roomCode]);

  return {
    mode,
    status,
    roomCode,
    inviteUrl,
    players,
    messages,
    phase,
    phaseStartedAt,
    started,
    votesSubmitted,
    voteResults,
    solved,
    truth,
    error,
    self,
    canStart,
    hostRoom,
    joinRoom,
    setReady,
    sendChat,
    startGame,
    advancePhase,
    searchClue,
    submitVote,
    leaveRoom,
  };
}
