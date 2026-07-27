"use client";

import type Peer from "peerjs";
import type { DataConnection, PeerOptions } from "peerjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export type RoomPlayer = {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  role?: string;
  roleDescription?: string;
  initial: string;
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
};

type ClientEvent =
  | { type: "join"; name: string }
  | { type: "ready"; ready: boolean }
  | { type: "chat"; text: string };

type HostEvent =
  | { type: "sync"; snapshot: RoomSnapshot }
  | { type: "room-full" }
  | { type: "room-ended" };

const roles = [
  { role: "林晚钟", roleDescription: "《申报》记者 · 受邀调查港务署长失踪案", initial: "晚" },
  { role: "许雾生", roleDescription: "钟表匠 · 十年前离开雾港", initial: "雾" },
  { role: "沈墨", roleDescription: "港务署翻译 · 熟悉所有航线", initial: "墨" },
  { role: "白筠", roleDescription: "诊所医生 · 保管一份旧病历", initial: "筠" },
  { role: "顾淮", roleDescription: "警署探员 · 正在追查失踪案", initial: "淮" },
  { role: "唐梨", roleDescription: "照相馆老板 · 留着十年前的底片", initial: "梨" },
];

const connectionTimeoutMs = 15_000;

const peerOptions: PeerOptions = {
  debug: 1,
  config: {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:openrelay.metered.ca:80" },
      {
        urls: "turn:openrelay.metered.ca:80",
        username: "openrelayproject",
        credential: "openrelayproject",
      },
      {
        urls: "turn:openrelay.metered.ca:443",
        username: "openrelayproject",
        credential: "openrelayproject",
      },
      {
        urls: "turns:openrelay.metered.ca:443?transport=tcp",
        username: "openrelayproject",
        credential: "openrelayproject",
      },
    ],
    iceCandidatePoolSize: 6,
    sdpSemantics: "unified-plan",
  },
};

function nowStamp() {
  return new Date().toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function makeCode() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from(
    { length: 6 },
    () => alphabet[Math.floor(Math.random() * alphabet.length)],
  ).join("");
}

function peerIdForRoom(roomCode: string) {
  return `miju-room-${roomCode.toLowerCase()}`;
}

function safeName(name: string) {
  return name.replace(/\s+/g, " ").trim().slice(0, 12);
}

function safeRoomCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function isClientEvent(value: unknown): value is ClientEvent {
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  return ["join", "ready", "chat"].includes(String(value.type));
}

function isHostEvent(value: unknown): value is HostEvent {
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  return ["sync", "room-full", "room-ended"].includes(String(value.type));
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
  const [error, setError] = useState("");

  const peerRef = useRef<Peer | null>(null);
  const hostConnectionRef = useRef<DataConnection | null>(null);
  const guestConnectionsRef = useRef(new Map<string, DataConnection>());
  const playersRef = useRef<RoomPlayer[]>([]);
  const messagesRef = useRef<RoomMessage[]>([]);
  const roomCodeRef = useRef("");
  const phaseRef = useRef(0);
  const phaseStartedAtRef = useRef(0);
  const startedRef = useRef(false);
  const selfIdRef = useRef("");
  const modeRef = useRef<"idle" | "host" | "guest">("idle");
  const connectionTimerRef = useRef<number | null>(null);
  const connectionAttemptRef = useRef(0);

  const clearConnectionTimer = useCallback(() => {
    if (connectionTimerRef.current !== null) {
      window.clearTimeout(connectionTimerRef.current);
      connectionTimerRef.current = null;
    }
  }, []);

  const updatePlayers = useCallback((next: RoomPlayer[]) => {
    playersRef.current = next;
    setPlayers(next);
  }, []);

  const updateMessages = useCallback((next: RoomMessage[]) => {
    messagesRef.current = next.slice(-80);
    setMessages(messagesRef.current);
  }, []);

  const snapshotFor = useCallback(
    (recipientId: string): RoomSnapshot => ({
      roomCode: roomCodeRef.current,
      players: playersRef.current.map((player) =>
        player.id === recipientId
          ? player
          : { ...player, role: undefined, roleDescription: undefined },
      ),
      messages: messagesRef.current,
      phase: phaseRef.current,
      phaseStartedAt: phaseStartedAtRef.current,
      started: startedRef.current,
    }),
    [],
  );

  const broadcast = useCallback(() => {
    for (const [id, connection] of guestConnectionsRef.current) {
      if (connection.open) {
        connection.send({ type: "sync", snapshot: snapshotFor(id) } satisfies HostEvent);
      }
    }
  }, [snapshotFor]);

  const appendHostReply = useCallback(
    (playerName: string) => {
      window.setTimeout(() => {
        if (modeRef.current !== "host") return;
        const reply: RoomMessage = {
          id: crypto.randomUUID(),
          speaker: "host",
          sender: "主持人 · 乌鸦",
          text: `${playerName}，这个问题不涉及剧透：你只能陈述角色明确知道的事实，但可以暂时保留自己的私密动机。`,
          stamp: nowStamp(),
        };
        updateMessages([...messagesRef.current, reply]);
        broadcast();
      }, 420);
    },
    [broadcast, updateMessages],
  );

  const handleClientEvent = useCallback(
    (connection: DataConnection, data: unknown) => {
      if (!isClientEvent(data)) return;

      if (data.type === "join") {
        const name = safeName(data.name) || "神秘玩家";
        const existing = playersRef.current.find((player) => player.id === connection.peer);
        if (existing) {
          connection.send({
            type: "sync",
            snapshot: snapshotFor(connection.peer),
          } satisfies HostEvent);
          return;
        }
        if (playersRef.current.length >= roles.length) {
          connection.send({ type: "room-full" } satisfies HostEvent);
          window.setTimeout(() => connection.close(), 100);
          return;
        }
        const role = roles[playersRef.current.length];
        updatePlayers([
          ...playersRef.current,
          {
            id: connection.peer,
            name,
            ready: false,
            isHost: false,
            ...role,
          },
        ]);
        broadcast();
        return;
      }

      const player = playersRef.current.find((item) => item.id === connection.peer);
      if (!player) return;

      if (data.type === "ready") {
        updatePlayers(
          playersRef.current.map((item) =>
            item.id === connection.peer ? { ...item, ready: data.ready } : item,
          ),
        );
        broadcast();
        return;
      }

      const text = data.text.trim().slice(0, 280);
      if (!text) return;
      const message: RoomMessage = {
        id: crypto.randomUUID(),
        speaker: "player",
        sender: player.name,
        text,
        stamp: nowStamp(),
      };
      updateMessages([...messagesRef.current, message]);
      broadcast();
      appendHostReply(player.name);
    },
    [appendHostReply, broadcast, snapshotFor, updateMessages, updatePlayers],
  );

  const resetRoom = useCallback(() => {
    connectionAttemptRef.current += 1;
    clearConnectionTimer();
    hostConnectionRef.current?.close();
    guestConnectionsRef.current.forEach((connection) => connection.close());
    guestConnectionsRef.current.clear();
    peerRef.current?.destroy();
    peerRef.current = null;
    hostConnectionRef.current = null;
    modeRef.current = "idle";
    roomCodeRef.current = "";
    selfIdRef.current = "";
    phaseRef.current = 0;
    phaseStartedAtRef.current = 0;
    startedRef.current = false;
    playersRef.current = [];
    messagesRef.current = [];
    setMode("idle");
    setStatus("idle");
    setRoomCode("");
    setSelfId("");
    setPlayers([]);
    setMessages([]);
    setPhase(0);
    setPhaseStartedAt(0);
    setStarted(false);
    setError("");
  }, [clearConnectionTimer]);

  useEffect(() => {
    const guestConnections = guestConnectionsRef.current;
    return () => {
      if (modeRef.current === "host") {
        for (const connection of guestConnections.values()) {
          if (connection.open) connection.send({ type: "room-ended" } satisfies HostEvent);
        }
      }
      clearConnectionTimer();
      peerRef.current?.destroy();
    };
  }, [clearConnectionTimer]);

  const hostRoom = useCallback(
    async (displayName: string) => {
      resetRoom();
      const attempt = connectionAttemptRef.current;
      const name = safeName(displayName);
      if (!name) {
        setError("先给自己取一个昵称。");
        return;
      }

      const code = makeCode();
      const hostPeerId = peerIdForRoom(code);
      setMode("host");
      modeRef.current = "host";
      setStatus("connecting");
      setError("");
      setRoomCode(code);
      roomCodeRef.current = code;

      try {
        const { default: PeerClient } = await import("peerjs");
        const peer = new PeerClient(hostPeerId, peerOptions);
        peerRef.current = peer;
        connectionTimerRef.current = window.setTimeout(() => {
          if (attempt !== connectionAttemptRef.current || peer.open) return;
          setStatus("error");
          setError("创建房间超时，请切换网络后重新创建。");
          peer.destroy();
        }, connectionTimeoutMs);

        peer.on("open", (id) => {
          if (attempt !== connectionAttemptRef.current) return;
          clearConnectionTimer();
          selfIdRef.current = id;
          setSelfId(id);
          const role = roles[0];
          updatePlayers([
            {
              id,
              name,
              ready: true,
              isHost: true,
              ...role,
            },
          ]);
          setStatus("connected");
        });

        peer.on("connection", (connection) => {
          if (attempt !== connectionAttemptRef.current) {
            connection.close();
            return;
          }
          guestConnectionsRef.current.set(connection.peer, connection);
          connection.on("data", (data) => handleClientEvent(connection, data));
          connection.on("close", () => {
            guestConnectionsRef.current.delete(connection.peer);
            updatePlayers(playersRef.current.filter((player) => player.id !== connection.peer));
            broadcast();
          });
          connection.on("error", () => {
            guestConnectionsRef.current.delete(connection.peer);
          });
        });

        peer.on("error", (peerError) => {
          if (attempt !== connectionAttemptRef.current) return;
          clearConnectionTimer();
          setStatus("error");
          setError(
            peerError.type === "unavailable-id"
              ? "房间号碰巧被占用，请返回后重新创建。"
              : "连接服务暂时不可用，请检查网络后重试。",
          );
        });
      } catch {
        setStatus("error");
        setError("浏览器无法加载联机组件，请刷新页面重试。");
      }
    },
    [broadcast, clearConnectionTimer, handleClientEvent, resetRoom, updatePlayers],
  );

  const joinRoom = useCallback(
    async (codeInput: string, displayName: string) => {
      resetRoom();
      const attempt = connectionAttemptRef.current;
      const code = safeRoomCode(codeInput);
      const name = safeName(displayName);
      if (code.length !== 6) {
        setError("请输入 6 位房间码。");
        return;
      }
      if (!name) {
        setError("先给自己取一个昵称。");
        return;
      }

      setMode("guest");
      modeRef.current = "guest";
      setStatus("connecting");
      setError("");
      setRoomCode(code);
      roomCodeRef.current = code;

      try {
        const { default: PeerClient } = await import("peerjs");
        const peer = new PeerClient(peerOptions);
        peerRef.current = peer;

        peer.on("open", (id) => {
          if (attempt !== connectionAttemptRef.current) return;
          selfIdRef.current = id;
          setSelfId(id);
          const connection = peer.connect(peerIdForRoom(code), {
            reliable: true,
            metadata: { name },
          });
          let connectionTimedOut = false;
          hostConnectionRef.current = connection;
          connectionTimerRef.current = window.setTimeout(() => {
            if (attempt !== connectionAttemptRef.current || connection.open) return;
            connectionTimedOut = true;
            setStatus("error");
            setError("连接超时。请确认房主页面保持打开，然后切换 Wi-Fi/蜂窝网络再重试。");
            connection.close();
          }, connectionTimeoutMs);

          connection.on("open", () => {
            if (attempt !== connectionAttemptRef.current) return;
            clearConnectionTimer();
            setStatus("connected");
            connection.send({ type: "join", name } satisfies ClientEvent);
          });
          connection.on("data", (data) => {
            if (attempt !== connectionAttemptRef.current) return;
            if (!isHostEvent(data)) return;
            if (data.type === "room-full") {
              setStatus("error");
              setError("这个房间已经坐满了。");
              return;
            }
            if (data.type === "room-ended") {
              setStatus("error");
              setError("房主已离开，房间已结束。");
              return;
            }
            const snapshot = data.snapshot;
            roomCodeRef.current = snapshot.roomCode;
            playersRef.current = snapshot.players;
            messagesRef.current = snapshot.messages;
            phaseRef.current = snapshot.phase;
            phaseStartedAtRef.current = snapshot.phaseStartedAt;
            startedRef.current = snapshot.started;
            setRoomCode(snapshot.roomCode);
            setPlayers(snapshot.players);
            setMessages(snapshot.messages);
            setPhase(snapshot.phase);
            setPhaseStartedAt(snapshot.phaseStartedAt);
            setStarted(snapshot.started);
          });
          connection.on("close", () => {
            if (attempt !== connectionAttemptRef.current) return;
            clearConnectionTimer();
            if (connectionTimedOut) return;
            setStatus("error");
            setError("与房主的连接已断开，请确认房主页面仍然打开。");
          });
          connection.on("error", () => {
            if (attempt !== connectionAttemptRef.current) return;
            clearConnectionTimer();
            setStatus("error");
            setError("无法加入房间，请确认房间码和房主状态。");
          });
        });

        peer.on("error", (peerError) => {
          if (attempt !== connectionAttemptRef.current) return;
          clearConnectionTimer();
          setStatus("error");
          setError(
            peerError.type === "peer-unavailable"
              ? "没有找到这个房间，请确认房主页面仍然打开。"
              : "连接服务暂时不可用，请检查网络后重试。",
          );
        });
      } catch {
        setStatus("error");
        setError("浏览器无法加载联机组件，请刷新页面重试。");
      }
    },
    [clearConnectionTimer, resetRoom],
  );

  const setReady = useCallback(
    (ready: boolean) => {
      if (modeRef.current === "host") return;
      hostConnectionRef.current?.send({ type: "ready", ready } satisfies ClientEvent);
      updatePlayers(
        playersRef.current.map((player) =>
          player.id === selfIdRef.current ? { ...player, ready } : player,
        ),
      );
    },
    [updatePlayers],
  );

  const sendChat = useCallback(
    (rawText: string) => {
      const text = rawText.trim().slice(0, 280);
      if (!text) return;
      if (modeRef.current === "guest") {
        hostConnectionRef.current?.send({ type: "chat", text } satisfies ClientEvent);
        return;
      }
      if (modeRef.current !== "host") return;
      const self = playersRef.current.find((player) => player.id === selfIdRef.current);
      if (!self) return;
      const message: RoomMessage = {
        id: crypto.randomUUID(),
        speaker: "player",
        sender: self.name,
        text,
        stamp: nowStamp(),
      };
      updateMessages([...messagesRef.current, message]);
      broadcast();
      appendHostReply(self.name);
    },
    [appendHostReply, broadcast, updateMessages],
  );

  const startGame = useCallback(
    (introText: string) => {
      if (modeRef.current !== "host") return;
      phaseRef.current = 0;
      phaseStartedAtRef.current = Date.now();
      startedRef.current = true;
      setPhase(0);
      setPhaseStartedAt(phaseStartedAtRef.current);
      setStarted(true);
      updateMessages([
        {
          id: crypto.randomUUID(),
          speaker: "host",
          sender: "主持人 · 乌鸦",
          text: introText,
          stamp: nowStamp(),
        },
      ]);
      broadcast();
    },
    [broadcast, updateMessages],
  );

  const advancePhase = useCallback(
    (nextPhase: number, narration: string) => {
      if (modeRef.current !== "host") return;
      phaseRef.current = nextPhase;
      phaseStartedAtRef.current = Date.now();
      setPhase(nextPhase);
      setPhaseStartedAt(phaseStartedAtRef.current);
      const narrationMessage: RoomMessage = {
        id: crypto.randomUUID(),
        speaker: "host",
        sender: "主持人 · 乌鸦",
        text: narration,
        stamp: nowStamp(),
      };
      updateMessages([...messagesRef.current, narrationMessage]);
      broadcast();
    },
    [broadcast, updateMessages],
  );

  const canStart = useMemo(
    () =>
      mode === "host" &&
      status === "connected" &&
      players.length >= 2 &&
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
    error,
    self,
    canStart,
    hostRoom,
    joinRoom,
    setReady,
    sendChat,
    startGame,
    advancePhase,
    leaveRoom: resetRoom,
  };
}
