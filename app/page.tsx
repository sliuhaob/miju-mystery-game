"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Fingerprint,
  LockKeyhole,
  MessageCircleMore,
  Play,
  Share2,
  ShieldCheck,
  Timer,
  UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { GameShell } from "./components/game/GameShell";
import { caseInfo } from "./game/fog-public";
import { useMultiplayerRoom } from "./useMultiplayerRoom";

function Brand() {
  return <div className="brand" aria-label="谜局"><span className="brand-mark">谜</span><span className="brand-name">谜局</span></div>;
}

function PrimaryButton({ children, onClick, disabled = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className={`primary-button ${disabled ? "disabled-button" : ""}`} onClick={onClick} disabled={disabled}>{children}<ArrowRight size={17} /></button>;
}

export default function Home() {
  const room = useMultiplayerRoom();
  const [view, setView] = useState<"home" | "setup" | "game">("home");
  const [joinIntent, setJoinIntent] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("room");
    if (!code) return;
    const timer = window.setTimeout(() => {
      setJoinIntent(true);
      setJoinCode(code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
      setView("setup");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (room.started) setView("game");
      else if (room.mode !== "idle") setView("setup");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [room.mode, room.started]);

  function leave() {
    room.leaveRoom();
    setView("home");
    window.history.replaceState({}, "", window.location.pathname);
  }

  async function copyInvite() {
    if (!room.inviteUrl) return;
    await navigator.clipboard?.writeText(room.inviteUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  async function shareInvite() {
    if (!room.inviteUrl) return;
    if (navigator.share) {
      await navigator.share({ title: "加入《雾港来信》", text: `固定六人在线剧本杀，房间码 ${room.roomCode}`, url: room.inviteUrl });
    } else await copyInvite();
  }

  if (view === "game") return <GameShell room={room} onLeave={leave} />;

  if (view === "setup") {
    return (
      <main className="setup-shell">
        <header className="minimal-header"><Brand /><button className="text-button" onClick={() => room.mode === "idle" ? setView("home") : leave()}><ArrowLeft size={16} /> 返回首页</button></header>
        <section className="setup-wrap">
          <div className="setup-cover cover-fog"><div className="cover-noise" /><span className="cover-kicker">谜局独家剧本</span><div><span className="cover-index">CASE 01</span><h1>雾港来信</h1><p>民国 · 本格推理 · 两小时完整版</p></div><div className="cover-foot"><span>MIJU ORIGINAL</span><Fingerprint size={32} /></div></div>
          <div className="setup-panel">
            <div className="setup-heading">
              <span className="eyebrow">{room.mode === "idle" ? joinIntent ? "受邀加入房间" : "创建线上房间" : room.status === "connected" ? "实时房间已连接" : "正在恢复房间"}</span>
              <h2>{room.mode === "idle" ? "人齐之后，故事就会开场" : "邀请五位朋友入座"}</h2>
              <p>六人角色、准备状态、主持计时、公共证据和游戏进度都会在所有设备上同步。</p>
            </div>

            {room.mode === "idle" ? (
              <div className="join-form">
                <label><span>你的昵称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="例如：阿岚" maxLength={12} autoFocus /></label>
                {joinIntent && <label><span>6 位房间码</span><input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder="例如：7K8M2Q" maxLength={6} /></label>}
                {room.error && <p className="connection-error">{room.error}</p>}
                <PrimaryButton onClick={() => joinIntent ? room.joinRoom(joinCode, displayName) : room.hostRoom(displayName)}><UsersRound size={16} /> {joinIntent ? "加入朋友的房间" : "创建房间并邀请朋友"}</PrimaryButton>
                <button className="join-switch" onClick={() => setJoinIntent((current) => !current)}>{joinIntent ? "返回创建新房间" : "已有邀请码？加入朋友"}</button>
              </div>
            ) : (
              <>
                <div className="room-code"><div><span>房间邀请码</span><strong>{room.roomCode || "连接中"}</strong></div><div className="invite-actions"><button onClick={copyInvite} aria-label="复制邀请链接">{copied ? <Check size={18} /> : <Copy size={18} />}</button><button onClick={shareInvite} aria-label="分享邀请链接"><Share2 size={18} /></button></div></div>
                <div className={`connection-banner status-${room.status}`}><span className="online-dot" /><span className="connection-copy">{room.status === "connected" ? "房间在线 · 链接可直接发给朋友" : room.error || "正在建立实时连接…"}</span></div>
                <div className="setup-section">
                  <div className="section-line"><h3>玩家席位</h3><span>固定 6 人 · {room.players.length}/6 入座</span></div>
                  <div className="seat-grid">
                    {room.players.map((player, index) => <div className="seat" key={player.id}><span className="seat-avatar">{index + 1}</span><div><strong>{player.name}</strong><small>{player.isHost ? "房主" : player.ready ? "已准备" : "未准备"}</small></div>{player.ready && <span className="ready-mark"><Check size={13} /></span>}</div>)}
                    {Array.from({ length: Math.max(0, 6 - room.players.length) }).map((_, index) => <div className="seat empty-seat" key={index}><span className="seat-avatar">{room.players.length + index + 1}</span><div><strong>等待加入</strong><small>邀请朋友入座</small></div></div>)}
                  </div>
                </div>
                {room.mode === "guest" && room.self && <button className={room.self.ready ? "ready-button active" : "ready-button"} onClick={() => room.setReady(!room.self?.ready)}>{room.self.ready ? <Check size={17} /> : <UsersRound size={17} />}{room.self.ready ? "已准备，等待开场" : "我已准备"}</button>}
                {room.mode === "host" && <PrimaryButton onClick={room.startGame} disabled={!room.canStart}><Play size={16} fill="currentColor" />{room.canStart ? "开启两小时完整流程" : room.players.length < 6 ? `还需 ${6 - room.players.length} 位玩家` : "等待所有玩家准备"}</PrimaryButton>}
                <p className="setup-note"><ShieldCheck size={14} /> 座位凭据保存在本机；刷新、断网或关闭标签页后仍可恢复</p>
              </>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="home-shell">
      <header className="site-header"><Brand /><nav aria-label="主导航"><a href="#case">完整剧本</a><a href="#host">自动主持</a><a href="#how">邀请玩法</a></nav><div className="header-actions"><span className="host-online"><i /> 主持人在线</span><button className="header-cta" onClick={() => setView("setup")}>创建房间</button></div></header>
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow">固定六人 · 真正两小时 · 在线实时同步</span><h1>今晚，<em>谁</em>在说谎？</h1><p>一封来自十年前死者的信，把六名旧识重新带回雾港。<br />乌鸦负责控场、计时与信息隔离，你们只需要邀请朋友并开始推理。</p><div className="hero-actions"><PrimaryButton onClick={() => setView("setup")}><Play size={16} fill="currentColor" /> 创建六人房间</PrimaryButton><a className="secondary-link" href="#case">查看完整内容 <ArrowRight size={16} /></a></div><div className="trust-row"><span><UsersRound size={17} /> 6 台设备实时同步</span><span><BookOpen size={17} /> 6 份完整角色本</span><span><ShieldCheck size={17} /> 私密内容服务端隔离</span></div></div>
        <div className="feature-scene"><div className="scene-number">01</div><div className="scene-poster"><div className="poster-watermark">MYSTERY</div><span className="poster-kicker">民国 · 本格推理</span><div className="poster-title"><small>THE LETTER FROM</small><h2>雾港<br />来信</h2></div><div className="poster-seal">谜局<br />独家</div><div className="poster-footer"><span>6人</span><span>120分钟</span><span>进阶</span></div></div><div className="scene-caption"><span>完整版本</span><p>“当潮水退去，每个人都留下了无法解释的脚印。”</p></div><button className="round-play" onClick={() => setView("setup")} aria-label="开始雾港来信"><Play size={20} fill="currentColor" /></button></div>
      </section>
      <section className="script-section" id="case">
        <div className="section-heading"><div><span className="eyebrow">ONE COMPLETE MYSTERY</span><h2>今晚，只讲好一个故事</h2></div><p>没有剧本列表，没有试玩章节。《雾港来信》从入局到复盘完整开放。</p></div>
        <article className="single-case-card"><div className="script-art art-fog"><span className="script-count">CASE 01</span><span className="vertical-type">民国 · 本格推理</span><h3>雾港<br />来信</h3><Fingerprint size={66} /></div><div className="single-case-copy"><div className="tag-row"><span>{caseInfo.type}</span><span>{caseInfo.difficulty}</span><span>固定六人</span></div><h3>一桩密室枪杀案，两只相差二十分钟的钟</h3><p>{caseInfo.blurb}</p><div className="case-facts"><div><strong>6</strong><span>份完整角色本</span></div><div><strong>18</strong><span>张双轮线索</span></div><div><strong>12</strong><span>个主持阶段</span></div><div><strong>120</strong><span>分钟流程</span></div></div><ul className="case-promises"><li><Check size={15} /> 身份可主动公开，角色秘密仍严格隔离</li><li><Check size={15} /> 两轮搜证、双时间轴、私证与五项封存答案</li><li><Check size={15} /> 团队得分、四种结局与六名角色后续</li></ul><PrimaryButton onClick={() => setView("setup")}><Play size={16} fill="currentColor" /> 创建《雾港来信》房间</PrimaryButton></div></article>
      </section>
      <section className="host-section" id="host"><div className="host-copy"><span className="eyebrow">DETERMINISTIC GAME MASTER</span><h2>乌鸦是规则驱动的自动主持人</h2><p>它不是随意发挥的聊天 AI。阶段、计时、点名、提示和复盘都由服务器统一控制，六台设备看到同一个事实版本。</p><div className="host-features"><div><span><Timer size={18} /></span><div><strong>服务端计时</strong><p>暂停、恢复、超时与阶段推进保持一致。</p></div></div><div><span><LockKeyhole size={18} /></span><div><strong>隐私快照</strong><p>未公开线索和他人角色本不会发到你的设备。</p></div></div><div><span><MessageCircleMore size={18} /></span><div><strong>三级提示</strong><p>按当前阶段逐步给方向、关联与接近答案的提示。</p></div></div></div></div><div className="host-console"><div className="console-top"><div className="host-portrait large"><span>乌</span><i className="host-live" /></div><div><small>AUTOMATIC GAME MASTER</small><strong>主持人 · 乌鸦</strong></div><span className="console-live"><i /> LIVE</span></div><blockquote>“海雾已经封住码头。可以隐瞒，不能编造。请确认你看到的，是自己的角色本。”</blockquote><div className="console-status"><span>12 阶段状态机正在待命</span><span>120:00</span></div></div></section>
      <section className="how-section" id="how"><div className="section-heading"><div><span className="eyebrow">INVITE AND PLAY</span><h2>三步，和朋友真正开一局</h2></div></div><div className="steps">{[["01", "创建房间", "房主获得邀请码和邀请链接，分享给另外五位朋友。"], ["02", "六人分别入座", "每个人用自己的手机或电脑加入，准备后随机领取独立角色。"], ["03", "跟随乌鸦完成两小时", "搜证、公开、时间轴、私证、答题与复盘会持续同步。"]].map(([number, title, text]) => <article key={number}><span>{number}</span><div><h3>{title}</h3><p>{text}</p></div><ArrowRight size={20} /></article>)}</div></section>
      <section className="final-cta"><div><span className="eyebrow">TONIGHT AT MIJU</span><h2>人齐了，故事就开始。</h2><p>一个剧本，六个秘密，两小时完整真相。</p></div><PrimaryButton onClick={() => setView("setup")}>创建免费房间</PrimaryButton></section>
    </main>
  );
}
