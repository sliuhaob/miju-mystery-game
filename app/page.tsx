"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  Clock3,
  Copy,
  Eye,
  Fingerprint,
  LockKeyhole,
  Menu,
  MessageCircleMore,
  Play,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Timer,
  UsersRound,
  Vote,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { caseInfo, clueLocations, phaseDurations, phases } from "./caseData";
import { useMultiplayerRoom } from "./useMultiplayerRoom";

function Brand() {
  return (
    <div className="brand" aria-label="谜局">
      <span className="brand-mark">谜</span>
      <span className="brand-name">谜局</span>
    </div>
  );
}

function PrimaryButton({
  children,
  onClick,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button className={`primary-button ${className}`} onClick={onClick}>
      {children}
      <ArrowRight size={17} strokeWidth={1.8} />
    </button>
  );
}

export default function Home() {
  const room = useMultiplayerRoom();
  const [view, setView] = useState<"home" | "setup" | "game">("home");
  const selectedScript = caseInfo;
  const [menuOpen, setMenuOpen] = useState(false);
  const [seconds, setSeconds] = useState(phaseDurations[0]);
  const [activeClue, setActiveClue] = useState("");
  const [roleBookOpen, setRoleBookOpen] = useState(false);
  const [selectedVote, setSelectedVote] = useState("");
  const [question, setQuestion] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinIntent, setJoinIntent] = useState(false);
  const [copied, setCopied] = useState(false);
  const messageEnd = useRef<HTMLDivElement>(null);
  const phase = room.phase;
  const messages = room.messages;
  const revealedClueIds = room.self?.clueIds ?? [];
  const revealedClues = useMemo(() => room.self?.clues ?? [], [room.self?.clues]);
  const activeClueItem =
    revealedClues.find((clue) => clue.id === activeClue) ??
    revealedClues[0];
  const currentSearchRound = phase === 2 ? 1 : phase === 4 ? 2 : null;
  const searchesUsed = currentSearchRound
    ? revealedClues.filter((clue) => clue.round === currentSearchRound).length
    : 0;
  const allVotesSubmitted = room.votesSubmitted === selectedScript.players;

  useEffect(() => {
    const invitedRoom = new URLSearchParams(window.location.search).get("room");
    if (!invitedRoom) return;
    const timer = window.setTimeout(() => {
      setJoinIntent(true);
      setJoinCode(invitedRoom.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
      setView("setup");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!room.started) return;
    const timer = window.setTimeout(() => {
      setView("game");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [room.started]);

  useEffect(() => {
    if (room.mode === "idle" || room.started) return;
    const timer = window.setTimeout(() => setView("setup"), 0);
    return () => window.clearTimeout(timer);
  }, [room.mode, room.started]);

  useEffect(() => {
    const updateTimer = () => {
      if (view !== "game" || !room.phaseStartedAt || phase >= 6) {
        setSeconds(phaseDurations[phase] ?? 0);
      } else {
        const elapsed = Math.floor((Date.now() - room.phaseStartedAt) / 1000);
        setSeconds(Math.max(0, (phaseDurations[phase] ?? 0) - elapsed));
      }
    };
    const immediate = window.setTimeout(updateTimer, 0);
    const timer = window.setInterval(updateTimer, 1000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [view, phase, room.phaseStartedAt]);

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  useEffect(() => {
    if (activeClueItem || revealedClues.length === 0) return;
    const timer = window.setTimeout(() => setActiveClue(revealedClues[0].id), 0);
    return () => window.clearTimeout(timer);
  }, [activeClueItem, revealedClues]);

  const formattedTime = useMemo(() => {
    const minutes = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const secs = (seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${secs}`;
  }, [seconds]);

  function startSetup() {
    setView("setup");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function beginGame() {
    if (!room.canStart) return;
    room.startGame(phases[0].text);
  }

  function advancePhase() {
    if (phase === 7) {
      room.leaveRoom();
      setView("home");
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }
    if (phase === 6 && !allVotesSubmitted) return;
    const next = phase + 1;
    room.advancePhase(next, phases[next].text);
  }

  function askHost() {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) return;
    room.sendChat(cleanQuestion);
    setQuestion("");
  }

  async function copyInvite() {
    if (!room.inviteUrl) return;
    await navigator.clipboard?.writeText(room.inviteUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function shareInvite() {
    if (!room.inviteUrl) return;
    if (navigator.share) {
      await navigator.share({
        title: `加入《${selectedScript.title}》`,
        text: `来谜局一起玩剧本杀，房间码 ${room.roomCode}`,
        url: room.inviteUrl,
      });
      return;
    }
    await copyInvite();
  }

  function leaveCurrentRoom() {
    room.leaveRoom();
    setView("home");
    window.history.replaceState({}, "", window.location.pathname);
  }

  function publishClue() {
    if (!activeClueItem) return;
    room.sendChat(`【公开线索·${activeClueItem.title}】${activeClueItem.text} ${activeClueItem.detail}`);
  }

  function submitVote() {
    if (!selectedVote || room.self?.hasVoted) return;
    room.submitVote(selectedVote);
  }

  if (view === "setup") {
    return (
      <main className="setup-shell">
        <header className="minimal-header">
          <Brand />
          <button
            className="text-button"
            onClick={() => (room.mode === "idle" ? setView("home") : leaveCurrentRoom())}
          >
            <ArrowLeft size={16} />
            返回首页
          </button>
        </header>

        <section className="setup-wrap">
          <div className={`setup-cover cover-${selectedScript.tone}`}>
            <div className="cover-noise" />
            <span className="cover-kicker">谜局独家剧本</span>
            <div>
              <span className="cover-index">CASE 01</span>
              <h1>{selectedScript.title}</h1>
              <p>{selectedScript.subtitle}</p>
            </div>
            <div className="cover-foot">
              <span>MIJU ORIGINAL</span>
              <Fingerprint size={32} strokeWidth={1} />
            </div>
          </div>

          <div className="setup-panel">
            <div className="setup-heading">
              <span className="eyebrow">
                {room.mode === "idle"
                  ? joinIntent
                    ? "受邀加入房间"
                    : "创建线上房间"
                  : room.mode === "host"
                    ? room.status === "connected"
                      ? "房间已建立"
                      : room.status === "error"
                        ? "创建房间失败"
                        : "正在创建房间"
                    : room.status === "connected"
                      ? "已连接房主"
                      : room.status === "error"
                        ? "未能连接房主"
                        : "正在连接房主"}
              </span>
              <h2>
                {room.mode === "idle"
                  ? joinIntent
                    ? "朋友正在桌边等你"
                    : "让故事，从这张桌子开始"
                  : "人齐之后，故事就会开场"}
              </h2>
              <p>
                {room.mode === "idle"
                  ? "输入昵称即可进入。主持人会自动分配角色、私发线索，并同步每一幕。"
                  : "玩家列表、准备状态、聊天和游戏进度会在所有人的设备上实时同步。"}
              </p>
            </div>

            {room.mode === "idle" ? (
              <div className="join-form">
                <label>
                  <span>你的昵称</span>
                  <input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="例如：阿岚"
                    maxLength={12}
                    autoFocus
                  />
                </label>
                {joinIntent && (
                  <label>
                    <span>6 位房间码</span>
                    <input
                      value={joinCode}
                      onChange={(event) =>
                        setJoinCode(
                          event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
                        )
                      }
                      placeholder="例如：7K8M2Q"
                      maxLength={6}
                    />
                  </label>
                )}
                {room.error && <p className="connection-error">{room.error}</p>}
                <PrimaryButton
                  onClick={() =>
                    joinIntent ? room.joinRoom(joinCode, displayName) : room.hostRoom(displayName)
                  }
                  className="wide-button"
                >
                  <UsersRound size={16} />
                  {joinIntent ? "加入朋友的房间" : "创建房间并邀请朋友"}
                </PrimaryButton>
                {!joinIntent && (
                  <button className="join-switch" onClick={() => setJoinIntent(true)}>
                    已有房间码？输入邀请码加入
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="room-code">
                  <div>
                    <span>房间邀请码</span>
                    <strong>{room.roomCode || "连接中…"}</strong>
                  </div>
                  {room.mode === "host" && room.status === "connected" && (
                    <div className="invite-actions">
                      <button onClick={copyInvite} aria-label="复制邀请链接">
                        {copied ? <Check size={18} /> : <Copy size={18} />}
                      </button>
                      <button onClick={shareInvite} aria-label="分享邀请链接">
                        <Share2 size={18} />
                      </button>
                    </div>
                  )}
                </div>

                <div className={`connection-banner status-${room.status}`}>
                  <span className="online-dot" />
                  <span className="connection-copy">
                    {room.status === "connecting"
                      ? "正在连接云端房间服务器…"
                      : room.status === "connected"
                        ? room.mode === "host"
                          ? "房间在线 · 复制链接发给朋友"
                          : "已加入 · 等待房主开场"
                        : room.error}
                  </span>
                  {room.status === "error" && (
                    <button
                      className="connection-retry"
                      onClick={() =>
                        room.mode === "guest"
                          ? room.joinRoom(room.roomCode, displayName)
                          : room.hostRoom(displayName)
                      }
                    >
                      重新连接
                    </button>
                  )}
                </div>

                <div className="setup-section">
                  <div className="section-line">
                    <h3>玩家席位</h3>
                    <span>
                      {selectedScript.players} 人本 · {room.players.length}/{selectedScript.players} 在线
                    </span>
                  </div>
                  <div className="seat-grid">
                    {room.players.map((player, index) => (
                      <div className="seat" key={player.id}>
                        <span className="seat-avatar">{index + 1}</span>
                        <div>
                          <strong>{player.name}</strong>
                          <small>
                            {player.isHost ? "房主" : player.ready ? "已准备" : "未准备"}
                          </small>
                        </div>
                        <span className={player.ready ? "ready-mark" : "online-dot"}>
                          {player.ready && <Check size={13} />}
                        </span>
                      </div>
                    ))}
                    {Array.from({
                      length: Math.max(0, selectedScript.players - room.players.length),
                    }).map((_, index) => (
                      <div className="seat empty-seat" key={`empty-${index}`}>
                        <span className="seat-avatar">{room.players.length + index + 1}</span>
                        <div>
                          <strong>等待加入</strong>
                          <small>邀请朋友入座</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {room.mode === "guest" && room.self && (
                  <button
                    className={room.self.ready ? "ready-button active" : "ready-button"}
                    onClick={() => room.setReady(!room.self?.ready)}
                  >
                    {room.self.ready ? <Check size={17} /> : <UsersRound size={17} />}
                    {room.self.ready ? "已准备，等待开场" : "我已准备"}
                  </button>
                )}

                {room.mode === "host" && (
                  <>
                    <PrimaryButton
                      onClick={beginGame}
                      className={`wide-button ${room.canStart ? "" : "disabled-button"}`}
                    >
                      <Play size={16} fill="currentColor" />
                      {room.players.length < 2
                        ? `还需 ${selectedScript.players - room.players.length} 位玩家`
                        : room.canStart
                          ? "请主持人开场"
                          : room.players.length < selectedScript.players
                            ? `还需 ${selectedScript.players - room.players.length} 位玩家`
                            : "等待所有玩家准备"}
                    </PrimaryButton>
                    {!room.canStart && (
                      <p className="start-requirement">
                        《雾港来信》是固定六人本；六人到齐并全部准备后才能开场。
                      </p>
                    )}
                  </>
                )}
                <p className="setup-note">
                  <ShieldCheck size={14} /> 房间状态已保存到云端；短暂断线或刷新可自动恢复
                </p>
              </>
            )}
          </div>
        </section>
      </main>
    );
  }

  if (view === "game") {
    return (
      <main className="game-shell">
        <header className="game-header">
          <div className="game-brand">
            <button className="icon-button" onClick={leaveCurrentRoom} aria-label="退出房间">
              <X size={18} />
            </button>
            <Brand />
            <span className="room-label">
              {selectedScript.title} · {room.roomCode}
            </span>
          </div>
          <div className="phase-progress" aria-label={`游戏进度 ${phase + 1}/${phases.length}`}>
            {phases.map((item, index) => (
              <span
                key={item.label}
                className={index <= phase ? "progress-step active" : "progress-step"}
              />
            ))}
          </div>
          <div className="game-actions">
            <button
              className="icon-button"
              onClick={() => setRoleBookOpen(true)}
              aria-label="查看规则与角色本"
            >
              <CircleHelp size={18} />
            </button>
          </div>
        </header>

        {room.status === "error" && (
          <div className="game-connection-alert" role="alert">
            <span>{room.error}</span>
            {room.mode === "guest" ? (
              <button onClick={() => room.joinRoom(room.roomCode, displayName)}>重新连接</button>
            ) : (
              <button onClick={leaveCurrentRoom}>返回首页</button>
            )}
          </div>
        )}

        <div className="game-layout">
          <aside className="game-sidebar left-sidebar">
            <div className="phase-card">
              <span className="eyebrow">当前环节 · {phases[phase].label}</span>
              <h1>{phases[phase].title}</h1>
              <div className="timer">
                <Timer size={18} />
                <span>{formattedTime}</span>
                <small>剩余时间</small>
              </div>
            </div>

            <div className="sidebar-section">
              <div className="section-line">
                <h3>房间玩家</h3>
                <span>{room.players.length}/{selectedScript.players} 在线</span>
              </div>
              <div className="player-list">
                {room.players.map((player, index) => (
                  <div className="player-row" key={player.id}>
                    <span className={`player-avatar avatar-${index}`}>{player.initial}</span>
                    <div>
                      <strong>{player.name}</strong>
                      <small>
                        {player.id === room.self?.id || phase === 7
                          ? player.role
                          : "身份未公开"}
                      </small>
                    </div>
                    {player.id === room.self?.id ? (
                      <span className="you-tag">你</span>
                    ) : (
                      <span className="online-dot" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="identity-card">
              <div>
                <LockKeyhole size={15} />
                <span>我的身份</span>
              </div>
              <strong>{room.self?.role ?? "等待主持人分配"}</strong>
              <p>{room.self?.roleDescription ?? "你的身份只会显示在自己的设备上。"}</p>
              <button onClick={() => setRoleBookOpen(true)}>查看完整角色本</button>
            </div>
          </aside>

          <section className="host-stage">
            <div className="host-profile">
              <div className="host-portrait">
                <span>乌</span>
                <i className="host-live" />
              </div>
              <div>
                <span className="eyebrow">自动主持人</span>
                <h2>乌鸦</h2>
              </div>
              <span className="voice-status">
                <span className="voice-bars">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                正在主持
              </span>
            </div>

            <div className="message-feed">
              <div className="story-date">
                <span />
                1937年 7月13日 · 夜
                <span />
              </div>
              {messages.map((message) => (
                <div
                  className={`message-row ${message.speaker === "player" ? "player-message" : ""}`}
                  key={message.id}
                >
                  <div className="message-meta">
                    <strong>{message.sender}</strong>
                    <span>{message.stamp}</span>
                  </div>
                  <p>{message.text}</p>
                </div>
              ))}
              <div ref={messageEnd} />
            </div>

            {phase === 7 && room.truth && (
              <section className="truth-board">
                <span className="eyebrow">CASE CLOSED · 完整复盘</span>
                <div className={room.solved ? "verdict solved" : "verdict missed"}>
                  <strong>{room.solved ? "指认成功" : "真凶逃过了最高票"}</strong>
                  <span>
                    真凶：{room.truth.murderer} · {room.truth.summary}
                  </span>
                </div>
                <div className="vote-results">
                  {room.voteResults.map((result) => (
                    <div key={result.targetId}>
                      <span>{result.name} · {result.role}</span>
                      <strong>{result.votes} 票</strong>
                    </div>
                  ))}
                </div>
                <h3>案件还原</h3>
                <ol>
                  {room.truth.reconstruction.map((paragraph) => (
                    <li key={paragraph}>{paragraph}</li>
                  ))}
                </ol>
                <div className="proof-grid">
                  {room.truth.proof.map((proof) => (
                    <p key={proof}>{proof}</p>
                  ))}
                </div>
              </section>
            )}

            <div className="host-controls">
              {currentSearchRound && (
                <div className="search-panel">
                  <div className="search-status">
                    <span>第 {currentSearchRound} 轮搜证</span>
                    <strong>{searchesUsed}/2 次</strong>
                  </div>
                  <div className="location-picks">
                    {clueLocations
                      .filter((clue) => clue.round === currentSearchRound)
                      .map((clue) => {
                        const picked = revealedClueIds.includes(clue.clueId);
                        return (
                    <button
                      key={clue.clueId}
                      className={picked ? "picked" : ""}
                      onClick={() => room.searchClue(clue.clueId)}
                      disabled={!picked && searchesUsed >= 2}
                    >
                      <Search size={15} />
                      <span>{clue.location}</span>
                      {picked && <Check size={14} />}
                    </button>
                        );
                      })}
                  </div>
                </div>
              )}
              {phase === 6 && (
                <div className="vote-panel">
                  <div className="vote-heading">
                    <div>
                      <span className="eyebrow">SECRET BALLOT</span>
                      <h3>选择你指认的凶手</h3>
                    </div>
                    <strong>{room.votesSubmitted}/6 已投</strong>
                  </div>
                  <div className="suspect-grid">
                    {room.players
                      .filter((player) => player.id !== room.self?.id)
                      .map((player) => (
                        <button
                          key={player.id}
                          className={selectedVote === player.id ? "selected" : ""}
                          onClick={() => setSelectedVote(player.id)}
                          disabled={room.self?.hasVoted}
                        >
                          <span>{player.initial}</span>
                          <strong>{player.name}</strong>
                        </button>
                      ))}
                  </div>
                  <button
                    className="submit-vote"
                    onClick={submitVote}
                    disabled={!selectedVote || room.self?.hasVoted}
                  >
                    <Vote size={16} />
                    {room.self?.hasVoted ? "你的投票已封存" : "确认提交，不可更改"}
                  </button>
                </div>
              )}
              <div className="ask-row">
                <input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && askHost()}
                  placeholder="和大家讨论，主持人也会回应…"
                  aria-label="发送房间消息"
                />
                <button onClick={askHost} aria-label="发送问题">
                  <MessageCircleMore size={18} />
                </button>
              </div>
              {room.mode === "host" ? (
                <PrimaryButton
                  onClick={advancePhase}
                  className={`game-primary ${phase === 6 && !allVotesSubmitted ? "disabled-button" : ""}`}
                >
                  {phase === 6 && <Vote size={16} />}
                  {phase === 6 && !allVotesSubmitted
                    ? `等待全员投票 · ${room.votesSubmitted}/6`
                    : phases[phase].action}
                </PrimaryButton>
              ) : (
                <div className="guest-waiting">
                  <span className="online-dot" />
                  等待房主推进到下一环节
                </div>
              )}
            </div>
          </section>

          <aside className="game-sidebar clues-sidebar">
            <div className="section-line clue-heading">
              <div>
                <span className="eyebrow">PRIVATE</span>
                <h3>我的线索簿</h3>
              </div>
              <span>{revealedClues.length}/4</span>
            </div>
            <div className="clue-tabs">
              {revealedClues.map((clue, index) => (
                <button
                  key={clue.id}
                  className={activeClueItem?.id === clue.id ? "active" : ""}
                  onClick={() => setActiveClue(clue.id)}
                  aria-label={clue.title}
                >
                  {index + 1}
                </button>
              ))}
            </div>

            {activeClueItem ? (
              <article className="clue-paper">
                <div className="clue-stamp">机密</div>
                <span>{activeClueItem.tag}</span>
                <h2>{activeClueItem.title}</h2>
                <div className="clue-sketch">
                  <Clock3 size={46} strokeWidth={1} />
                  <span>{activeClueItem.mark}</span>
                </div>
                <p>{activeClueItem.text}</p>
                <p className="clue-detail">{activeClueItem.detail}</p>
                <div className="clue-actions">
                  <button onClick={publishClue}>
                    <Eye size={15} />
                    公开线索
                  </button>
                </div>
              </article>
            ) : (
              <div className="locked-clue">
                <LockKeyhole size={24} />
                <strong>线索尚未发现</strong>
                <span>在搜证环节探索场景后解锁</span>
              </div>
            )}

            <div className="host-tip">
              <Sparkles size={16} />
              <div>
                <strong>主持人提示</strong>
                <p>注意所有时间记录使用的是否是同一种钟。</p>
              </div>
            </div>
          </aside>
        </div>

        {roleBookOpen && room.self && (
          <div className="role-book-backdrop" role="presentation">
            <section className="role-book" role="dialog" aria-modal="true" aria-label="我的完整角色本">
              <button
                className="role-book-close"
                onClick={() => setRoleBookOpen(false)}
                aria-label="关闭角色本"
              >
                <X size={18} />
              </button>
              <span className="eyebrow">PRIVATE DOSSIER · 仅你可见</span>
              <h2>{room.self.role}</h2>
              <p className="role-subtitle">{room.self.roleDescription}</p>
              <div className="role-book-section">
                <h3>公开身份</h3>
                <p>{room.self.publicProfile}</p>
              </div>
              <div className="role-book-section">
                <h3>第一幕 · 你所知道的事</h3>
                <p>{room.self.openingScript}</p>
              </div>
              <div className="role-book-section secret-section">
                <h3>绝密信息</h3>
                <p>{room.self.secret}</p>
              </div>
              <div className="role-book-columns">
                <div className="role-book-section">
                  <h3>个人任务</h3>
                  <ul>
                    {room.self.objectives?.map((objective) => (
                      <li key={objective}>{objective}</li>
                    ))}
                  </ul>
                </div>
                <div className="role-book-section">
                  <h3>今晚时间线</h3>
                  <ul>
                    {room.self.timeline?.map((event) => (
                      <li key={event}>{event}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className={`role-book-section second-act ${phase >= 4 ? "unlocked" : ""}`}>
                <h3>第二幕补充</h3>
                <p>
                  {phase >= 4
                    ? room.self.secondAct
                    : "第二轮搜证开启后解锁。请先完成第一幕阅读与首轮讨论。"}
                </p>
              </div>
            </section>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="home-shell">
      <header className="site-header">
        <Brand />
        <nav className={menuOpen ? "nav-open" : ""} aria-label="主导航">
          <a href="#scripts" onClick={() => setMenuOpen(false)}>
            剧本详情
          </a>
          <a href="#host" onClick={() => setMenuOpen(false)}>
            自动主持
          </a>
          <a href="#how" onClick={() => setMenuOpen(false)}>
            怎么玩
          </a>
        </nav>
        <div className="header-actions">
          <span className="host-online">
            <i />
            主持人在线
          </span>
          <button className="header-cta" onClick={() => startSetup()}>
            创建房间
          </button>
          <button
            className="menu-button"
            onClick={() => setMenuOpen((current) => !current)}
            aria-label="打开导航"
          >
            <Menu size={20} />
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">在线剧本杀 · 固定六人完整本</span>
          <h1>
            今晚，<em>谁</em>在说谎？
          </h1>
          <p>
            不用等主持人，不必翻流程本。从角色分配到线索搜证，
            <br />
            乌鸦会按完整流程控场、隔离私密信息，并陪你们走到真相。
          </p>
          <div className="hero-actions">
            <PrimaryButton onClick={() => startSetup()}>
              <Play size={16} fill="currentColor" />
              即刻开局
            </PrimaryButton>
            <a className="secondary-link" href="#scripts">
              查看剧本详情
              <ArrowRight size={16} />
            </a>
          </div>
          <div className="trust-row">
            <span>
              <UsersRound size={17} /> 固定 6 人完整体验
            </span>
            <span>
              <BookOpen size={17} /> 6 份独立角色本
            </span>
            <span>
              <ShieldCheck size={17} /> 私密线索隔离
            </span>
          </div>
        </div>

        <div className="feature-scene">
          <div className="scene-number">01</div>
          <div className="scene-poster">
            <div className="poster-watermark">MYSTERY</div>
            <span className="poster-kicker">民国 · 本格推理</span>
            <div className="poster-title">
              <small>THE LETTER FROM</small>
              <h2>雾港<br />来信</h2>
            </div>
            <div className="poster-seal">谜局<br />独家</div>
            <div className="poster-footer">
              <span>6人</span>
              <span>3–4小时</span>
              <span>进阶</span>
            </div>
          </div>
          <div className="scene-caption">
            <span>本周热门</span>
            <p>“当潮水退去，每个人都留下了无法解释的脚印。”</p>
          </div>
          <button className="round-play" onClick={() => startSetup()} aria-label="开始雾港来信">
            <Play size={20} fill="currentColor" />
          </button>
        </div>
      </section>

      <section className="script-section" id="scripts">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CURATED STORIES</span>
            <h2>今晚，只讲好一个故事</h2>
          </div>
          <p>没有剧本列表，没有试玩章节。《雾港来信》从入局到复盘完整开放。</p>
        </div>

        <article className="single-case-card">
          <div className={`script-art art-${selectedScript.tone}`}>
            <span className="script-count">CASE 01</span>
            <span className="vertical-type">{selectedScript.subtitle}</span>
            <h3>雾港<br />来信</h3>
            <Fingerprint size={66} strokeWidth={0.7} />
          </div>
          <div className="single-case-copy">
            <div className="tag-row">
              <span>{selectedScript.type}</span>
              <span>{selectedScript.difficulty}</span>
              <span>固定六人</span>
            </div>
            <h3>一桩密室枪杀案，两只相差二十分钟的钟</h3>
            <p>{selectedScript.blurb}</p>
            <div className="case-facts">
              <div><strong>6</strong><span>份完整角色本</span></div>
              <div><strong>12</strong><span>条双轮线索</span></div>
              <div><strong>8</strong><span>个主持环节</span></div>
              <div><strong>4</strong><span>项闭环证据</span></div>
            </div>
            <ul className="case-promises">
              <li><Check size={15} /> 凶手视角、平民秘密与个人任务全部独立</li>
              <li><Check size={15} /> 时间诡计、凶器、密室路径和动机均有证据支撑</li>
              <li><Check size={15} /> 全员匿名投票，按真实票型判定破案或误判</li>
            </ul>
            <PrimaryButton onClick={() => startSetup()}>
              <Play size={16} fill="currentColor" />
              创建《雾港来信》房间
            </PrimaryButton>
          </div>
        </article>
      </section>

      <section className="host-section" id="host">
        <div className="host-copy">
          <span className="eyebrow">YOUR PRIVATE GAME MASTER</span>
          <h2>一个熟悉完整流程的自动主持人</h2>
          <p>
            乌鸦按八个环节控制节奏、隔离角色本和私密线索，并在每轮给出不剧透的规则提示。
          </p>
          <div className="host-features">
            <div>
              <span>
                <Timer size={18} />
              </span>
              <div>
                <strong>自动控场</strong>
                <p>按玩家进度推进环节，自动计时与提醒。</p>
              </div>
            </div>
            <div>
              <span>
                <LockKeyhole size={18} />
              </span>
              <div>
                <strong>信息隔离</strong>
                <p>角色本与私密线索只对本人展示。</p>
              </div>
            </div>
            <div>
              <span>
                <MessageCircleMore size={18} />
              </span>
              <div>
                <strong>随时答疑</strong>
                <p>解释规则、纠正流程，但绝不会提前剧透。</p>
              </div>
            </div>
          </div>
          <PrimaryButton onClick={() => startSetup()}>和乌鸦开一局</PrimaryButton>
        </div>

        <div className="host-console">
          <div className="console-top">
            <div className="host-portrait large">
              <span>乌</span>
              <i className="host-live" />
            </div>
            <div>
              <small>DIGITAL GAME MASTER</small>
              <strong>主持人 · 乌鸦</strong>
            </div>
            <span className="console-live">
              <i />
              LIVE
            </span>
          </div>
          <div className="waveform" aria-hidden="true">
            {[32, 54, 24, 72, 45, 84, 38, 64, 28, 76, 48, 90, 35, 66, 30, 52, 26, 70].map(
              (height, index) => (
                <i key={index} style={{ height: `${height}%` }} />
              ),
            )}
          </div>
          <blockquote>
            “各位晚上好。请确认你已经关好房门——因为接下来的四个小时，任何人都不能离开雾港。”
          </blockquote>
          <div className="console-status">
            <span>
              <span className="voice-bars">
                <i />
                <i />
                <i />
                <i />
              </span>
              正在播报开场旁白
            </span>
            <span>00:34 / 01:12</span>
          </div>
        </div>
      </section>

      <section className="how-section" id="how">
        <div className="section-heading">
          <div>
            <span className="eyebrow">NO HOST, NO PROBLEM</span>
            <h2>三步，今晚就开局</h2>
          </div>
        </div>
        <div className="steps">
          {[
            ["01", "凑齐六位玩家", "《雾港来信》固定六人，每个人都会随机获得一份独立角色本。"],
            ["02", "分享房间链接", "朋友用手机或电脑加入，六人准备后由房主统一开场。"],
            ["03", "完成完整推理", "两轮搜证、公开讨论、全员投票与真相复盘按流程自动同步。"],
          ].map(([number, title, text]) => (
            <article key={number}>
              <span>{number}</span>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
              <ArrowRight size={20} />
            </article>
          ))}
        </div>
      </section>

      <section className="final-cta">
        <div>
          <span className="eyebrow">TONIGHT AT MIJU</span>
          <h2>人齐了，故事就开始。</h2>
          <p>六份角色本、十二条线索与完整真相现已全部开放。</p>
        </div>
        <PrimaryButton onClick={() => startSetup()}>创建免费房间</PrimaryButton>
      </section>

      <footer>
        <Brand />
        <p>好故事，不该被等待耽误。</p>
        <span>© 2026 谜局 MIJU</span>
      </footer>
    </main>
  );
}
