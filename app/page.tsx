"use client";

import { Check, Copy, Share2, ShieldCheck, UsersRound, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { GameShell } from "./components/game/GameShell";
import { Brand, Frontispiece } from "./components/Scene";
import { SoloGame } from "./components/SoloGame";
import { caseId, library, art, type CaseId } from "./game/library";
import { useMultiplayerRoom } from "./useMultiplayerRoom";

function PrimaryButton({ children, onClick, disabled = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className={`primary-button ${disabled ? "disabled-button" : ""}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

export default function Home() {
  const [selected, setSelected] = useState<CaseId>("fog-v2");
  const room = useMultiplayerRoom();
  const [view, setView] = useState<"home" | "setup" | "game" | "solo">("home");
  const [joinIntent, setJoinIntent] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("room");
    const params = new URLSearchParams(window.location.search);
    if (!code && !params.has("case") && !params.has("solo")) return;
    const timer = window.setTimeout(() => {
      setSelected(caseId(params.get("case")));
      if (!code) {
        if (params.has("solo")) setView("solo");
        return;
      }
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
    try { await navigator.clipboard.writeText(room.inviteUrl); }
    catch { window.prompt("复制邀请链接", room.inviteUrl); return; }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  async function shareInvite() {
    if (!room.inviteUrl) return;
    if (navigator.share) {
      try { await navigator.share({ title: "加入《" + room.story.title + "》", text: "六人在线剧本杀，房间码 " + room.roomCode, url: room.inviteUrl }); }
      catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) await copyInvite(); }
    } else await copyInvite();
  }


  function navigate(next: typeof view, id = selected) {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("case", id);
    if (next === "solo") url.searchParams.set("solo", "1");
    window.history.replaceState({}, "", url);
    setView(next);
    setSelected(id);
    window.scrollTo(0, 0);
  }
  function exitRoom() {
    if (room.mode !== "idle" && room.roomCode && !window.confirm(room.started ? "离开后会清除本机座位，无法重新加入本局。确定离开？" : room.mode === "host" ? "返回首页将解散这个房间，确定吗？" : "确定退出当前房间？")) return;
    setSelected(caseId(room.snapshot?.caseVersion ?? selected));
    leave();
  }
  const story = room.snapshot ? room.story : library[selected];
  if (view === "solo") return <SoloGame key={selected} id={selected} leave={() => navigate("home")} />;
  if (view === "game") return <GameShell room={room} onLeave={exitRoom} />;

  if (view === "setup") {
    return (
      <main className="setup-shell">
        <header className="minimal-header"><Brand /><button className="text-button" onClick={exitRoom}><X size={16} /> 返回首页</button></header>
        <section className="setup-wrap">
          <div className="setup-cover" style={{ backgroundImage: "linear-gradient(0deg, #06100ef7, transparent 77%), " + art(story.cover), backgroundPosition: "76% center", backgroundSize: "cover" }}><span className="cover-kicker">谜局原创剧本</span><div><h1>{story.title}</h1><p>{story.style} · 六人联机</p></div></div>
          <div className="setup-panel">
            <div className="setup-heading">
              <span className="eyebrow">{room.mode === "idle" ? joinIntent ? "受邀加入房间" : "创建线上房间" : room.status === "connected" ? story.title : "正在连接房间"}</span>
              <h2>{room.mode === "idle" ? joinIntent ? "凭房间码入座" : "创建《" + story.title + "》房间" : room.mode === "host" ? "邀请五位朋友入座" : "准备好，等房主开场"}</h2>
              <p>六人角色、准备状态、主持计时、公共证据和游戏进度都会在所有设备上同步。</p>
            </div>

            {room.mode === "idle" ? (
              <div className="join-form">
                <label><span>你的昵称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="例如：阿岚" maxLength={12} autoFocus /></label>
                {joinIntent && <label><span>6 位房间码</span><input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder="例如：7K8M2Q" maxLength={6} /></label>}
                {room.error && <p className="connection-error">{room.error}</p>}
                <PrimaryButton onClick={() => joinIntent ? room.joinRoom(joinCode, displayName) : room.hostRoom(displayName, selected)}><UsersRound size={16} /> {joinIntent ? "加入朋友的房间" : "创建房间并邀请朋友"}</PrimaryButton>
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

  return <Frontispiece id={selected} select={id => navigate("home", id)}
    begin={() => navigate("solo")} setup={join => { setJoinIntent(join); setJoinCode(""); navigate("setup"); }} />;
}
