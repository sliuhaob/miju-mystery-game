"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Eye,
  Fingerprint,
  Headphones,
  LockKeyhole,
  Menu,
  MessageCircleMore,
  Mic2,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  UserRound,
  UsersRound,
  Vote,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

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

type HostMessage = {
  id: number;
  speaker: "host" | "player";
  text: string;
  stamp: string;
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

const players = [
  { name: "你", role: "林晚钟", status: "已就绪", initial: "晚" },
  { name: "阿岚", role: "许雾生", status: "思考中", initial: "雾" },
  { name: "小川", role: "沈墨", status: "在线", initial: "墨" },
  { name: "Nana", role: "白筠", status: "在线", initial: "筠" },
  { name: "大宇", role: "顾淮", status: "在线", initial: "淮" },
  { name: "橙子", role: "唐梨", status: "在线", initial: "梨" },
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
  const [view, setView] = useState<"home" | "setup" | "game">("home");
  const [selectedScript, setSelectedScript] = useState(scripts[0]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [phase, setPhase] = useState(0);
  const [seconds, setSeconds] = useState(11 * 60 + 38);
  const [revealedClues, setRevealedClues] = useState<number[]>([0]);
  const [activeClue, setActiveClue] = useState(0);
  const [question, setQuestion] = useState("");
  const [copied, setCopied] = useState(false);
  const [messages, setMessages] = useState<HostMessage[]>([
    {
      id: 1,
      speaker: "host",
      text: phases[0].text,
      stamp: "20:03",
    },
  ]);
  const messageEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (view !== "game" || phase >= 6) return;
    const timer = window.setInterval(() => {
      setSeconds((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view, phase]);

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
    setPhase(0);
    setSeconds(11 * 60 + 38);
    setMessages([
      {
        id: Date.now(),
        speaker: "host",
        text: phases[0].text,
        stamp: new Date().toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
    setView("game");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function advancePhase() {
    if (phase === 6) {
      setView("home");
      setPhase(0);
      return;
    }
    const next = phase + 1;
    setPhase(next);
    setSeconds(next === 3 ? 12 * 60 : next === 4 ? 5 * 60 : 11 * 60 + 38);
    setMessages((current) => [
      ...current,
      {
        id: Date.now(),
        speaker: "host",
        text: phases[next].text,
        stamp: new Date().toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
  }

  function askHost() {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) return;
    const now = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    setMessages((current) => [
      ...current,
      { id: Date.now(), speaker: "player", text: cleanQuestion, stamp: now },
      {
        id: Date.now() + 1,
        speaker: "host",
        text: "可以。这个问题不涉及剧透：你只能陈述角色明确知道的事实，但可以选择暂时不公开自己的私密动机。",
        stamp: now,
      },
    ]);
    setQuestion("");
  }

  function copyRoomCode() {
    navigator.clipboard?.writeText("MIST-0713");
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  if (view === "setup") {
    return (
      <main className="setup-shell">
        <header className="minimal-header">
          <Brand />
          <button className="text-button" onClick={() => setView("home")}>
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
              <span className="eyebrow">创建线上房间</span>
              <h2>让故事，从这张桌子开始</h2>
              <p>主持人会自动分配角色、私发线索，并按照玩家进度推进每一幕。</p>
            </div>

            <div className="room-code">
              <div>
                <span>房间邀请码</span>
                <strong>MIST-0713</strong>
              </div>
              <button onClick={copyRoomCode}>{copied ? <Check size={18} /> : "复制"}</button>
            </div>

            <div className="setup-section">
              <div className="section-line">
                <h3>玩家席位</h3>
                <span>{selectedScript.players} 人本 · 已就绪 6/6</span>
              </div>
              <div className="seat-grid">
                {players.map((player, index) => (
                  <div className="seat" key={player.name}>
                    <span className="seat-avatar">{index + 1}</span>
                    <div>
                      <strong>{player.name}</strong>
                      <small>{index === 0 ? "房主" : "已加入"}</small>
                    </div>
                    <span className="online-dot" />
                  </div>
                ))}
              </div>
            </div>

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

            <PrimaryButton onClick={beginGame} className="wide-button">
              <Play size={16} fill="currentColor" />
              请主持人开场
            </PrimaryButton>
            <p className="setup-note">
              <ShieldCheck size={14} /> 每位玩家仅能查看自己的角色与私密线索
            </p>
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
            <button className="icon-button" onClick={() => setView("home")} aria-label="退出房间">
              <X size={18} />
            </button>
            <Brand />
            <span className="room-label">雾港来信 · MIST-0713</span>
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
                <span>6/6 在线</span>
              </div>
              <div className="player-list">
                {players.map((player, index) => (
                  <div className="player-row" key={player.name}>
                    <span className={`player-avatar avatar-${index}`}>{player.initial}</span>
                    <div>
                      <strong>{player.name}</strong>
                      <small>{player.role}</small>
                    </div>
                    {index === 0 ? (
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
              <strong>林晚钟</strong>
              <p>《申报》记者 · 受邀调查港务署长失踪案</p>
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
                    <strong>{message.speaker === "host" ? "主持人 · 乌鸦" : "你"}</strong>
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
                  placeholder="有规则问题？私下问主持人…"
                  aria-label="向主持人提问"
                />
                <button onClick={askHost} aria-label="发送问题">
                  <MessageCircleMore size={18} />
                </button>
              </div>
              <PrimaryButton onClick={advancePhase} className="game-primary">
                {phase === 4 && <Vote size={16} />}
                {phases[phase].action}
              </PrimaryButton>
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
