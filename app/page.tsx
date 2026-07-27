"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Copy,
  Eye,
  Fingerprint,
  Headphones,
  LockKeyhole,
  Menu,
  MessageCircleMore,
  Mic2,
  Play,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Timer,
  UserRound,
  UsersRound,
  Vote,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMultiplayerRoom } from "./useMultiplayerRoom";

type ScriptItem = {
  id: string;
  title: string;
  subtitle: string;
  players: number;
  duration: string;
  difficulty: string;
  type: string;
  blurb: string;
  tone: string;
};

const scripts: ScriptItem[] = [
  {
    id: "fog",
    title: "雾港来信",
    subtitle: "民国 · 本格推理",
    players: 6,
    duration: "4小时",
    difficulty: "进阶",
    type: "硬核",
    blurb: "一封迟到十年的遗书，把六位故人重新召回雾港。钟声响起前，找出被潮水掩埋的真相。",
    tone: "fog",
  },
  {
    id: "last-train",
    title: "零点末班车",
    subtitle: "都市 · 封闭空间",
    players: 5,
    duration: "3.5小时",
    difficulty: "适中",
    type: "还原",
    blurb: "末班地铁驶入不存在的第十三站。车上的每个人，都收到了一张写着自己死期的车票。",
    tone: "train",
  },
  {
    id: "red-ink",
    title: "红墨水",
    subtitle: "校园 · 情感推理",
    players: 6,
    duration: "3小时",
    difficulty: "新手",
    type: "情感",
    blurb: "毕业十年后的同学会，一本被涂改的纪念册，让所有人再次面对那场无人承认的意外。",
    tone: "ink",
  },
];

const phases = [
  {
    label: "开场",
    title: "雾港，1937",
    text: "轮船的汽笛划破夜色。你们在旧海关仓库醒来，桌上放着一封沾了海水的信。请各位确认自己的身份，记住：有些记忆只属于你。",
    action: "领取我的身份",
  },
  {
    label: "读本",
    title: "被剪去的十年",
    text: "请阅读你的第一幕故事。你可以隐瞒秘密，但不能编造剧本之外的事实。阅读完成后，我会开启第一轮搜证。",
    action: "我已读完 · 开始搜证",
  },
  {
    label: "搜证",
    title: "第一轮搜证",
    text: "仓库、旧码头与钟楼已经开放。每人有两次搜证机会。选择区域后，我会把线索私密发送给你。",
    action: "结束搜证 · 公开线索",
  },
  {
    label: "公聊",
    title: "线索公开",
    text: "所有人已完成搜证。请决定哪些线索要公开，并围绕 22:40 的枪声展开讨论。你们有十二分钟。",
    action: "讨论完毕 · 进入投票",
  },
  {
    label: "投票",
    title: "最后指认",
    text: "潮水正在上涨。请在倒计时结束前完成指认；得票最高者将面对最终质询。平票时，我会自动加开一轮辩护。",
    action: "提交我的投票",
  },
  {
    label: "复盘",
    title: "真相，浮出水面",
    text: "六张车票、两封遗书、一次被伪造的潮汐记录。你们已经拼出了最后的答案。现在，请听我讲完雾港真正的故事。",
    action: "揭晓完整真相",
  },
  {
    label: "落幕",
    title: "海雾散去之后",
    text: "凶手是许雾生。他利用旧钟楼慢了二十分钟的机械钟制造不在场证明，却忽略了港务日志记录的是电报时间。你们成功找到了真凶。",
    action: "再开一局",
  },
];

const cluePool = [
  {
    tag: "关键物证",
    title: "停摆的怀表",
    text: "表针停在 22:40，后盖刻着“给 W”。表壳内侧有新鲜的盐结晶。",
  },
  {
    tag: "人物关系",
    title: "烧焦的合影",
    text: "照片上共有七人。被撕掉的人影旁，仍留着半枚警校徽章。",
  },
  {
    tag: "时间线",
    title: "港务值班簿",
    text: "当夜 22:20，雾笛因电路故障提前鸣响；记录使用的是标准电报时间。",
  },
];

const phaseDurations = [11 * 60 + 38, 11 * 60 + 38, 11 * 60 + 38, 12 * 60, 5 * 60, 8 * 60, 0];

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
  const [selectedScript, setSelectedScript] = useState(scripts[0]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [seconds, setSeconds] = useState(phaseDurations[0]);
  const [revealedClues, setRevealedClues] = useState<number[]>([0]);
  const [activeClue, setActiveClue] = useState(0);
  const [question, setQuestion] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinIntent, setJoinIntent] = useState(false);
  const [copied, setCopied] = useState(false);
  const messageEnd = useRef<HTMLDivElement>(null);
  const phase = room.phase;
  const messages = room.messages;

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

  const formattedTime = useMemo(() => {
    const minutes = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const secs = (seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${secs}`;
  }, [seconds]);

  function startSetup(script = scripts[0]) {
    setSelectedScript(script);
    setView("setup");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function beginGame() {
    if (!room.canStart) return;
    room.startGame(phases[0].text);
  }

  function advancePhase() {
    if (phase === 6) {
      room.leaveRoom();
      setView("home");
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }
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

                {room.mode === "host" && (
                  <div className="setup-options">
                    <label>
                      <span>主持模式</span>
                      <select defaultValue="immersive" aria-label="主持模式">
                        <option value="immersive">沉浸模式 · 推荐</option>
                        <option value="fast">快速模式</option>
                        <option value="guide">新手引导模式</option>
                      </select>
                      <ChevronDown size={16} />
                    </label>
                    <label>
                      <span>语音旁白</span>
                      <select defaultValue="crow" aria-label="语音旁白">
                        <option value="crow">乌鸦 · 低沉男声</option>
                        <option value="moon">月白 · 清冷女声</option>
                      </select>
                      <ChevronDown size={16} />
                    </label>
                  </div>
                )}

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
                        ? "至少邀请 1 位朋友"
                        : room.canStart
                          ? "请主持人开场"
                          : "等待所有玩家准备"}
                    </PrimaryButton>
                    {!room.canStart && (
                      <p className="start-requirement">所有朋友点击“我已准备”后，房主即可开场。</p>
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
          <div className="phase-progress" aria-label={`游戏进度 ${phase + 1}/7`}>
            {phases.map((item, index) => (
              <span
                key={item.label}
                className={index <= phase ? "progress-step active" : "progress-step"}
              />
            ))}
          </div>
          <div className="game-actions">
            <button className="sound-button">
              <Headphones size={16} />
              音效已开启
            </button>
            <button className="icon-button" aria-label="帮助">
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
                        {player.id === room.self?.id ? player.role : "身份未公开"}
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
              <button>查看完整角色本</button>
            </div>
          </aside>

          <section className="host-stage">
            <div className="host-profile">
              <div className="host-portrait">
                <span>乌</span>
                <i className="host-live" />
              </div>
              <div>
                <span className="eyebrow">AI 主持人</span>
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
                  {message.speaker === "host" && (
                    <button className="replay-button">
                      <Mic2 size={14} />
                      重听旁白
                    </button>
                  )}
                </div>
              ))}
              <div ref={messageEnd} />
            </div>

            <div className="host-controls">
              {phase === 2 && (
                <div className="location-picks">
                  {["旧码头", "钟楼", "海关仓库"].map((location, index) => (
                    <button
                      key={location}
                      className={revealedClues.includes(index) ? "picked" : ""}
                      onClick={() =>
                        setRevealedClues((current) =>
                          current.includes(index) ? current : [...current, index],
                        )
                      }
                    >
                      <Search size={15} />
                      {location}
                      {revealedClues.includes(index) && <Check size={14} />}
                    </button>
                  ))}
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
                <PrimaryButton onClick={advancePhase} className="game-primary">
                  {phase === 4 && <Vote size={16} />}
                  {phases[phase].action}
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
              <span>{revealedClues.length}/3</span>
            </div>
            <div className="clue-tabs">
              {cluePool.map((clue, index) => (
                <button
                  key={clue.title}
                  className={activeClue === index ? "active" : ""}
                  onClick={() => setActiveClue(index)}
                  disabled={!revealedClues.includes(index)}
                  aria-label={revealedClues.includes(index) ? clue.title : `未解锁线索 ${index + 1}`}
                >
                  {revealedClues.includes(index) ? index + 1 : <LockKeyhole size={13} />}
                </button>
              ))}
            </div>

            {revealedClues.includes(activeClue) ? (
              <article className="clue-paper">
                <div className="clue-stamp">机密</div>
                <span>{cluePool[activeClue].tag}</span>
                <h2>{cluePool[activeClue].title}</h2>
                <div className="clue-sketch">
                  <Clock3 size={46} strokeWidth={1} />
                  <span>22:40</span>
                </div>
                <p>{cluePool[activeClue].text}</p>
                <div className="clue-actions">
                  <button>
                    <Eye size={15} />
                    公开线索
                  </button>
                  <button>
                    <BookOpen size={15} />
                    记笔记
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
      </main>
    );
  }

  return (
    <main className="home-shell">
      <header className="site-header">
        <Brand />
        <nav className={menuOpen ? "nav-open" : ""} aria-label="主导航">
          <a href="#scripts" onClick={() => setMenuOpen(false)}>
            精选剧本
          </a>
          <a href="#host" onClick={() => setMenuOpen(false)}>
            AI 主持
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
          <span className="eyebrow">在线剧本杀 · AI 全程主持</span>
          <h1>
            今晚，<em>谁</em>在说谎？
          </h1>
          <p>
            不用等主持人，不必翻流程本。从角色分配到线索搜证，
            <br />
            乌鸦会把控节奏、回答规则，并陪你们走到真相。
          </p>
          <div className="hero-actions">
            <PrimaryButton onClick={() => startSetup()}>
              <Play size={16} fill="currentColor" />
              即刻开局
            </PrimaryButton>
            <a className="secondary-link" href="#scripts">
              浏览全部剧本
              <ArrowRight size={16} />
            </a>
          </div>
          <div className="trust-row">
            <span>
              <UsersRound size={17} /> 3–8 人在线畅玩
            </span>
            <span>
              <Mic2 size={17} /> 沉浸式语音旁白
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
              <span>4小时</span>
              <span>进阶</span>
            </div>
          </div>
          <div className="scene-caption">
            <span>本周热门</span>
            <p>“当潮水退去，每个人都留下了无法解释的脚印。”</p>
          </div>
          <button className="round-play" onClick={() => startSetup(scripts[0])} aria-label="开始雾港来信">
            <Play size={20} fill="currentColor" />
          </button>
        </div>
      </section>

      <section className="script-section" id="scripts">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CURATED STORIES</span>
            <h2>今晚，挑一个故事</h2>
          </div>
          <p>每个剧本都经过专业主持人校对，线索、节奏与复盘完整可玩。</p>
        </div>

        <div className="script-grid">
          {scripts.map((script, index) => (
            <article className="script-card" key={script.id}>
              <div className={`script-art art-${script.tone}`}>
                <span className="script-count">0{index + 1}</span>
                <span className="vertical-type">{script.subtitle}</span>
                <h3>{script.title}</h3>
                <Fingerprint size={54} strokeWidth={0.7} />
              </div>
              <div className="script-info">
                <div className="tag-row">
                  <span>{script.type}</span>
                  <span>{script.difficulty}</span>
                </div>
                <p>{script.blurb}</p>
                <div className="card-meta">
                  <span>
                    <UserRound size={15} /> {script.players}人
                  </span>
                  <span>
                    <Clock3 size={15} /> {script.duration}
                  </span>
                  <button onClick={() => startSetup(script)} aria-label={`开始${script.title}`}>
                    <ArrowRight size={18} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="host-section" id="host">
        <div className="host-copy">
          <span className="eyebrow">YOUR PRIVATE GAME MASTER</span>
          <h2>一个真正懂游戏的主持人</h2>
          <p>
            乌鸦不只是念台词。它会识别游戏进度、控制信息边界，在你们卡住时给出不剧透的提示。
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
              <small>AI GAME MASTER</small>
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
            ["01", "选一个故事", "从本格、还原到情感本，按人数与时长快速筛选。"],
            ["02", "邀请你的朋友", "分享房间码，朋友用手机或电脑即可加入。"],
            ["03", "交给主持人", "角色、线索、计时与复盘，全程自动完成。"],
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
          <p>本周新玩家可免费体验《雾港来信》第一幕。</p>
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
