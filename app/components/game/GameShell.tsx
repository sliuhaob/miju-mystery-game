"use client";

import {
  BookOpen,
  Check,
  CircleHelp,
  DoorOpen,
  Lightbulb,
  MessageCircleMore,
  Send,
  UsersRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { caseId } from "../../game/library";
import { Portrait } from "../Scene";
import type { useMultiplayerRoom } from "../../useMultiplayerRoom";
import { PhaseRail } from "./PhaseRail";
import { RoleBook } from "./RoleBook";
import { ClueBoard, PublicBoard, StagePanel } from "./StagePanels";

type RoomController = ReturnType<typeof useMultiplayerRoom>;

function formatSeconds(value: number) {
  const seconds = Math.max(0, Math.floor(value));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function GameShell({ room, onLeave }: { room: RoomController; onLeave: () => void }) {
  const [now, setNow] = useState(0);
  const [roleBookOpen, setRoleBookOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [mobileTab, setMobileTab] = useState<"stage" | "players" | "clues">("stage");
  const messageEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const immediate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, []);
  const latestMessage = room.messages.at(-1)?.id;
  useEffect(() => {
    const list = messageEnd.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [latestMessage]);

  const remaining = useMemo(() => {
    const clock = room.paused ? room.snapshot?.pausedAt ?? now : now;
    return formatSeconds(((room.phaseEndsAt || clock) - clock) / 1000);
  }, [now, room.paused, room.phaseEndsAt, room.snapshot?.pausedAt]);
  const { phases } = room.story;
  const currentPhase = phases[room.phase] ?? phases[0];

  function sendMessage() {
    const text = message.trim();
    if (!text) return;
    room.sendChat(text);
    setMessage("");
  }

  return (
    <main className="v2-game-shell">
      <header className="v2-game-header">
        <div className="v2-game-brand"><span className="brand-mark">谜</span><div><strong>{room.story.title}</strong><small>房间 {room.roomCode}</small></div></div>
        <PhaseRail
          phases={phases}
          phase={room.phase}
          remaining={remaining}
          paused={room.paused}
          isHost={room.mode === "host"}
          onPause={room.pauseRoom}
          onResume={room.resumeRoom}
        />
        <div className="v2-header-actions">
          <button onClick={() => setRoleBookOpen(true)}><BookOpen size={16} /> 角色本</button>
          <button onClick={onLeave}><DoorOpen size={16} /> 离开</button>
        </div>
      </header>

      {room.status !== "connected" && (
        <div className={`v2-connection status-${room.status}`} role="status">
          <i /> {room.error || "正在恢复实时连接…"}
        </div>
      )}

      <nav className="v2-mobile-tabs" aria-label="游戏页面">
        <button className={mobileTab === "stage" ? "active" : ""} onClick={() => setMobileTab("stage")}><MessageCircleMore size={16} /> 舞台</button>
        <button className={mobileTab === "players" ? "active" : ""} onClick={() => setMobileTab("players")}><UsersRound size={16} /> 玩家</button>
        <button className={mobileTab === "clues" ? "active" : ""} onClick={() => setMobileTab("clues")}><CircleHelp size={16} /> 证据</button>
      </nav>

      <div className="v2-game-grid" data-mobile-tab={mobileTab}>
        <aside className="v2-roster v2-pane-players">
          <div className="v2-section-heading"><div><span className="eyebrow">PLAYER ROSTER</span><h2>在场玩家</h2></div><strong>{room.players.filter((player) => player.online !== false).length}/6 在线</strong></div>
          <div className="v2-player-list">
            {room.players.map((player, index) => (
              <article key={player.id} className={player.id === room.snapshot?.currentTurnPlayerId ? "speaking" : ""}>
                {player.role && room.story.cast.includes(player.role)
                  ? <Portrait id={caseId(room.snapshot?.caseVersion)} index={room.story.cast.indexOf(player.role)} />
                  : <span className={`player-avatar avatar-${index}`}>{player.initial}</span>}
                <div><strong>{player.name}{player.id === room.self?.id ? " · 你" : ""}</strong><small>{player.role ?? "身份未公开"}</small></div>
                <i className={player.online === false ? "offline" : ""} />
              </article>
            ))}
          </div>
          <section className="v2-self-card">
            <span>我的身份</span><strong>{room.self?.role}</strong><p>{room.self?.roleDescription}</p>
            <button onClick={() => setRoleBookOpen(true)}>查看完整角色本</button>
          </section>
          <PublicBoard room={room} />
        </aside>

        <section className="v2-main-stage v2-pane-stage">
          <div className="v2-host-intro">
            <div className="host-portrait"><span>乌</span><i className="host-live" /></div>
            <div><span className="eyebrow">主持人 · 乌鸦</span><h1>{currentPhase.title}</h1><p>{currentPhase.text}</p></div>
          </div>
          <StagePanel room={room} onOpenRoleBook={() => setRoleBookOpen(true)} />

          <section className="v2-chat">
            <div className="v2-message-list">
              {room.messages.map((item) => (
                <article key={item.id} className={`${item.speaker === "player" ? "player" : "host"} kind-${item.kind ?? "chat"}`}>
                  <div><strong>{item.sender}</strong><span>{item.stamp}</span></div><p>{item.text}</p>
                </article>
              ))}
              <div ref={messageEnd} />
            </div>
            <div className="v2-chat-input">
              <input value={message} maxLength={280} aria-label="发送房间消息" placeholder="讨论线索，或向乌鸦询问规则…" onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) sendMessage(); }} />
              <button onClick={sendMessage} aria-label="发送"><Send size={17} /></button>
            </div>
          </section>

          <footer className="v2-stage-actions">
            <button onClick={room.requestHint} disabled={(room.snapshot?.hintLevel ?? 0) >= 3}><Lightbulb size={16} /> 请求下一级提示</button>
            {room.mode === "host" ? (
              <button className="primary" onClick={room.advancePhase} disabled={!room.snapshot?.gate?.allowed || room.phase >= 11}>
                <Check size={16} /> {room.phase >= 11 ? "本局已完成" : "进入" + phases[room.phase + 1]?.label}
              </button>
            ) : <span className="v2-waiting"><i /> {room.snapshot?.gate?.reason ?? "等待房主推进"}</span>}
          </footer>
          {room.mode === "host" && room.phase < 11 && <p className="v2-gate-note">{room.snapshot?.gate?.reason}</p>}
        </section>

        <aside className="v2-notebook v2-pane-clues">
          <ClueBoard room={room} />
          <div className="mobile-evidence"><PublicBoard room={room}/></div>
          <section className="v2-host-tip"><Lightbulb size={18} /><div><strong>当前主持提示</strong><p>{room.snapshot?.currentHint ?? "提示会随阶段进度分三级释放；先用已经公开的事实推理。"}</p></div></section>
        </aside>
      </div>

      {roleBookOpen && room.self && (
        <RoleBook player={room.self} phase={room.phase} onClose={() => setRoleBookOpen(false)} onRevealIdentity={room.revealIdentity} />
      )}
    </main>
  );
}
