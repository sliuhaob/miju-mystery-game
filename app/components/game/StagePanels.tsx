import {
  BookOpen,
  Check,
  Clock3,
  Eye,
  Fingerprint,
  LockKeyhole,
  Search,
  ShieldQuestion,
  Vote,
} from "lucide-react";
import { useState } from "react";
import { Forensics } from "../Forensics";
import { caseId } from "../../game/library";
import type { DeductionInput, TimelinePlacement } from "../../game/types";
import type { useMultiplayerRoom } from "../../useMultiplayerRoom";

type RoomController = ReturnType<typeof useMultiplayerRoom>;

function ConfirmPanel({ room, title, text }: { room: RoomController; title: string; text: string }) {
  const confirmed = (room.self?.lastConfirmedPhase ?? -1) >= room.phase;
  return (
    <section className="v2-action-card">
      <BookOpen size={25} />
      <div><h2>{title}</h2><p>{text}</p></div>
      <button onClick={room.confirmPhase} disabled={confirmed}>
        <Check size={16} /> {confirmed ? "已确认，等待其他玩家" : "我已完成"}
      </button>
    </section>
  );
}

function TurnPanel({ room }: { room: RoomController }) {
  const current = room.players.find((player) => player.id === room.snapshot?.currentTurnPlayerId);
  const mine = current?.id === room.self?.id;
  return (
    <section className="v2-action-card v2-turn-card">
      <span className="eyebrow">乌鸦点名 · {room.snapshot?.turnIndex ?? 0}/6 已完成</span>
      <h2>{current ? `${current.name}正在陈述` : "六人陈述已经完成"}</h2>
      <p>{room.phase === 2 ? "请说明公开身份、赴约原因和最想质问的人。" : "请给出结论、至少两条证据，并回应一项对你的怀疑。"}</p>
      {mine && <button onClick={room.completeTurn}><Check size={16} /> 我的陈述完成</button>}
      {!mine && current && <div className="v2-waiting"><i /> 请让当前玩家完整发言</div>}
    </section>
  );
}

function SearchPanel({ room }: { room: RoomController }) {
  const round = room.phase === 3 ? 1 : 2;
  const own = room.self?.clues?.filter((clue) => clue.round === round) ?? [];
  const locations = room.snapshot?.searchLocations?.filter((location) => location.round === round) ?? [];
  return (
    <div className="v2-panel-stack">
      <section className="v2-action-card">
        <Search size={25} />
        <div><h2>第 {round} 轮搜证 · {own.length}/2 点</h2><p>点击地点领取下一张未发现线索；搜空地点不会扣行动点。</p></div>
        <div className="v2-location-grid">
          {locations.map((location) => (
            <button
              key={location.location}
              onClick={() => room.searchLocation(location.location)}
              disabled={own.length >= 2 || location.remaining === 0}
            >
              <Search size={15} />
              <span>{location.location}</span>
              <small>{location.remaining ? `剩 ${location.remaining} 层` : "已搜空"}</small>
            </button>
          ))}
        </div>
      </section>
      <ClueBoard room={room} />
    </div>
  );
}

export function ClueBoard({ room }: { room: RoomController }) {
  const own = room.self?.clues ?? [];
  const publicIds = new Set(room.snapshot?.publicClues?.map((clue) => clue.id));
  return (
    <section className="v2-clue-board">
      <Forensics id={caseId(room.snapshot?.caseVersion)} known={[...publicIds,...own.map(c=>c.id)]} />
      <div className="v2-section-heading"><div><span className="eyebrow">MY NOTEBOOK</span><h2>我的线索簿</h2></div><strong>{own.length}/4</strong></div>
      {own.length ? own.map((clue) => (
        <article key={clue.id} className="v2-clue-card">
          <div><span>{clue.tag} · {clue.location}</span><strong>{clue.title}</strong></div>
          <p>{clue.text}</p><p className="v2-clue-detail">{clue.detail}</p>
          <button onClick={() => room.shareClue(clue.id)} disabled={room.phase >= 11 || publicIds.has(clue.id)}>
            <Eye size={14} /> {publicIds.has(clue.id) ? "已公开" : "公开给全房间"}
          </button>
        </article>
      )) : <div className="v2-empty"><LockKeyhole size={22} /> 尚未发现线索</div>}
    </section>
  );
}

export function PublicBoard({ room }: { room: RoomController }) {
  const clues = room.snapshot?.publicClues ?? [];
  const evidence = room.snapshot?.publicEvidence ?? [];
  return (
    <section className="v2-public-board">
      <div className="v2-section-heading"><div><span className="eyebrow">SHARED EVIDENCE</span><h2>公共证据板</h2></div><strong>{clues.length + evidence.length}</strong></div>
      <div className="v2-public-grid">
        {clues.map((clue) => <article key={clue.id}><Clock3 size={17} /><strong>{clue.title}</strong><p>{clue.text}</p><details><summary>查看细节</summary><p>{clue.detail}</p></details></article>)}
        {evidence.map((item) => <article key={item.id}><Fingerprint size={17} /><strong>{item.title}</strong><small>{item.playerName}公开</small><p>{item.text}</p></article>)}
      </div>
      {!clues.length && !evidence.length && <div className="v2-empty">线索由发现者主动公开后会出现在这里</div>}
    </section>
  );
}

function TimelineBoard({ room }: { room: RoomController }) {
  const timeline = room.snapshot?.timeline;
  if (!timeline) return null;
  const placements = new Map(timeline.placements.map((item) => [item.eventId, item]));
  function change(eventId: string, field: "standardSlot" | "clockSlot", value: string) {
    const current = placements.get(eventId);
    const next: TimelinePlacement = {
      eventId,
      standardSlot: field === "standardSlot" ? value : current?.standardSlot ?? "",
      clockSlot: field === "clockSlot" ? value : current?.clockSlot ?? "",
    };
    room.moveTimeline(next, field);
  }
  return (
    <section className="v2-timeline-board">
      <div className="v2-section-heading"><div><span className="eyebrow">COLLABORATIVE BOARD</span><h2>现场还原</h2></div><strong>{timeline.placements.filter(p => p.standardSlot && p.clockSlot).length}/6</strong></div>
      <div className="v2-timeline-table">
        <div className="head"><span>事件</span><span>{room.story.axis[0]}</span><span>{room.story.axis[1]}</span></div>
        {timeline.events.map((event) => {
          const current = placements.get(event.id);
          return (
            <div key={event.id}>
              <strong>{event.label}</strong>
              <select disabled={timeline.submitted} aria-label={event.label + room.story.axis[0]} value={current?.standardSlot ?? ""} onChange={(e) => change(event.id, "standardSlot", e.target.value)}>
                <option value="">未放置</option>{timeline.slots.map((slot) => <option key={slot}>{slot}</option>)}
              </select>
              <select disabled={timeline.submitted} aria-label={event.label + room.story.axis[1]} value={current?.clockSlot ?? ""} onChange={(e) => change(event.id, "clockSlot", e.target.value)}>
                <option value="">未放置</option>{timeline.secondarySlots.map((slot) => <option key={slot}>{slot}</option>)}
              </select>
            </div>
          );
        })}
      </div>
      <button className="v2-main-action" onClick={() => { if (window.confirm("提交后所有人都无法再修改时间线，确认已核对两栏？")) room.submitTimeline(); }} disabled={timeline.submitted || timeline.placements.filter(p => p.standardSlot && p.clockSlot).length !== timeline.events.length}>
        <Check size={16} /> {timeline.submitted ? "时间线已提交" : "提交共享时间线"}
      </button>
    </section>
  );
}

function SecretPanel({ room }: { room: RoomController }) {
  const evidence = room.self?.privateEvidence;
  const resolved = Boolean(evidence?.revealed || room.self?.reservedSecret);
  return (
    <div className="v2-panel-stack">
      <section className="v2-secret-card">
        <span className="eyebrow">PRIVATE EVIDENCE · 仅你可见</span>
        <Fingerprint size={28} />
        <h2>{evidence?.title ?? "角色私证"}</h2>
        <p>{evidence?.text ?? "主持人正在核对你的角色私证。"}</p>
        <div>
          <button onClick={room.revealEvidence} disabled={resolved}><Eye size={15} /> 公开私证</button>
          <button onClick={room.reserveSecret} disabled={resolved}><LockKeyhole size={15} /> 保留秘密</button>
        </div>
        {resolved && <small><Check size={14} /> 你的选择已记录，不能撤回</small>}
      </section>
      <PublicBoard room={room} />
    </div>
  );
}

function DeductionForm({ room }: { room: RoomController }) {
  const options = room.snapshot?.deductionOptions;
  const [answer, setAnswer] = useState<DeductionInput>({ suspectPlayerId: "", weapon: "", escapeMethod: "", deathTime: "", letterAuthorPlayerId: "" });
  const complete = Object.values(answer).every(Boolean);
  const submitted = room.self?.hasSubmittedDeduction;
  if (!options) return null;
  return (
    <section className="v2-deduction-form">
      <div className="v2-section-heading"><div><span className="eyebrow">SEALED ANSWER</span><h2>五项最终答案</h2></div><strong>{room.snapshot?.deductionsSubmitted ?? 0}/6 已封存</strong></div>
      <label>凶手<select value={answer.suspectPlayerId} onChange={(e) => setAnswer({ ...answer, suspectPlayerId: e.target.value })}><option value="">请选择</option>{room.players.map((p) => <option value={p.id} key={p.id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}</select></label>
      <label>凶器<select value={answer.weapon} onChange={(e) => setAnswer({ ...answer, weapon: e.target.value })}><option value="">请选择</option>{options.weapons.map((v) => <option key={v}>{v}</option>)}</select></label>
      <label>{room.story.escape}<select value={answer.escapeMethod} onChange={(e) => setAnswer({ ...answer, escapeMethod: e.target.value })}><option value="">请选择</option>{options.escapes.map((v) => <option key={v}>{v}</option>)}</select></label>
      <label>真正案发时间<select value={answer.deathTime} onChange={(e) => setAnswer({ ...answer, deathTime: e.target.value })}><option value="">请选择</option>{options.deathTimes.map((v) => <option key={v}>{v}</option>)}</select></label>
      <label>{room.story.fifth}<select value={answer.letterAuthorPlayerId} onChange={(e) => setAnswer({ ...answer, letterAuthorPlayerId: e.target.value })}><option value="">请选择</option>{room.players.map((p) => <option value={p.id} key={p.id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}</select></label>
      <button
        className="v2-main-action"
        disabled={!complete || submitted}
        onClick={() => {
          if (window.confirm("答案提交后不能修改，且会作为你的匿名票计入团队结算。确认封存吗？")) room.submitDeduction(answer);
        }}
      ><Vote size={16} /> {submitted ? "答案已封存" : "确认提交，不可修改"}</button>
    </section>
  );
}

function ReviewBoard({ room }: { room: RoomController }) {
  const result = room.snapshot?.result;
  const truth = room.snapshot?.truth;
  if (!result || !truth) return <div className="v2-empty">正在等待完整结算数据…</div>;
  return (
    <section className="v2-review-board">
      <span className="eyebrow">CASE CLOSED · {result.score}/100</span>
      <h1>{result.outcomeTitle}</h1><p className="lead">{result.summary}</p>
      <div className="v2-verdict"><strong>真凶：{truth.murderer}</strong><span>{truth.summary}</span></div>
      <h2>票型</h2><div className="v2-votes">{room.snapshot?.voteResults?.map((item) => <div key={item.targetId}><span>{item.name} · {item.role}</span><strong>{item.votes} 票</strong></div>)}</div>
      <h2>五项判断</h2>
      {room.snapshot?.solution?.map((item, i) => <details className="thread" key={i}>
        <summary>{["凶手","凶器",room.story.escape,"案发时间",room.story.fifth][i]} · {item.value}</summary><p>{item.reason}</p>
      </details>)}
      <h2>时间记录</h2>
      {room.snapshot?.timeline?.events.map(event => {
        const expected = room.snapshot?.timeline?.answers?.[event.id];
        const choice = room.snapshot?.timeline?.placements.find(p => p.eventId === event.id);
        return <p key={event.id}>{event.label} · {expected?.standardSlot} / {expected?.clockSlot}
          <small>　{!choice ? "未填写" : expected?.standardSlot === choice.standardSlot && expected?.clockSlot === choice.clockSlot ? "✓ 已还原" : "你们填写了 " + choice.standardSlot + " / " + choice.clockSlot}</small></p>;
      })}
      <h2>完整还原</h2><ol>{truth.reconstruction.map((item) => <li key={item}>{item}</li>)}</ol>
      <div className="proof-grid">{truth.proof.map((item) => <p key={item}>{item}</p>)}</div>
      <h2>个人结局</h2><div className="v2-ending-grid">{room.snapshot?.reviewRoles?.map((item) => <article key={item.playerId}><strong>{item.playerName} · {item.role}</strong><p>{item.ending} · {item.marks}/{item.tasksTotal} 枚个人印记</p><small>{item.secret}</small></article>)}</div>
    </section>
  );
}

export function StagePanel({ room, onOpenRoleBook }: { room: RoomController; onOpenRoleBook: () => void }) {
  const phase = room.phase;
  if (phase === 0) return <ConfirmPanel room={room} title="确认身份与规则" text="打开角色本确认内容可见；你可以隐瞒，但不能编造不存在的事实。" />;
  if (phase === 1) return <ConfirmPanel room={room} title="阅读第一幕" text="阅读成长背景、关系、第一幕、秘密、任务与当夜时间线。" />;
  if (phase === 2 || phase === 9) return <TurnPanel room={room} />;
  if (phase === 3 || phase === 6) return <SearchPanel room={room} />;
  if (phase === 4) return <div className="v2-panel-stack"><section className="v2-action-card"><ShieldQuestion size={25} /><div><h2>第一轮质询</h2><p>至少公开四条线索；每个人完成一次提问或回应后点击确认。</p></div><button onClick={room.completeQuestion} disabled={room.self?.submittedPhases?.some((item) => item.phase === 4 && item.kind === "questioned")}><Check size={16} /> 我已完成质询</button></section><PublicBoard room={room} /></div>;
  if (phase === 5) return <ConfirmPanel room={room} title="阅读第二幕" text={room.story.phases[5].text} />;
  if (phase === 7) return <TimelineBoard room={room} />;
  if (phase === 8) return <SecretPanel room={room} />;
  if (phase === 10) return <DeductionForm room={room} />;
  if (phase === 11) return <ReviewBoard room={room} />;
  return <button onClick={onOpenRoleBook}>打开角色本</button>;
}
