"use client";

import {
  BookOpen, Bookmark, BookmarkCheck, Check, Circle, FilePenLine, Fingerprint, House,
  Lightbulb, Link2, MessagesSquare, NotebookPen, RotateCcw, Search, Stamp, X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { art, library, type CaseId } from "../game/library";
import { emptyLog, saveKey, type SoloInput, type SoloLog, type SoloView } from "../game/solo";
import { roomRequest } from "../useMultiplayerRoom";
import { Ambience, Portrait, Sheet } from "./Scene";
import { Forensics } from "./Forensics";

const sections = ["案情", "搜证", "问话", "关联", "结案"] as const;
const icons = [BookOpen, Search, MessagesSquare, Link2, Stamp];
type Section = typeof sections[number];

function readSave(id: CaseId) {
  const raw = localStorage.getItem(saveKey(id));
  if (!raw) return emptyLog();
  const parsed = JSON.parse(raw);
  if (!parsed || !["inputs","placements","answers","pins"].every(k => Array.isArray(parsed[k])) ||
    typeof parsed.notes !== "string") throw new Error("无法读取本机进度。可以重新开局。");
  return parsed as SoloLog;
}
async function requestView(id: CaseId, inputs: SoloInput[]) {
  const data = await roomRequest("POST", { action: "solo", caseId: id, inputs });
  if (!data.solo) throw new Error("主持人暂时没有回应，请重试。");
  return data.solo;
}

export function SoloGame({ id, leave }: { id: CaseId; leave: () => void }) {
  const story = library[id];
  const [log, setLog] = useState(emptyLog);
  const [view, setView] = useState<SoloView>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [tab, setTab] = useState<Section>("案情");
  const [modal, setModal] = useState<"笔记" | "角色" | "重来" | "封存" | null>(null);
  const [card, setCard] = useState("");
  const [person, setPerson] = useState(0);
  const [offer, setOffer] = useState("");
  const [pair, setPair] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [hint, setHint] = useState(false);
  const [notice, setNotice] = useState("");
  const latest = useRef(log);
  const lock = useRef(false);
  useEffect(() => {
    let stopped = false;
    async function start() {
      try {
        setError("");
        let prior: SoloLog;
        try { prior = readSave(id); }
        catch (e) {
          if (!(e instanceof DOMException)) throw e;
          prior = emptyLog();
          setStorageError(true);
        }
        const initial = await requestView(id, prior.inputs);
        if (stopped) return;
        latest.current = prior;
        setView(initial);
        setLog(prior);
        if (initial.review || (initial.challenge && prior.answers.length)) setTab("结案");
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : "无法读取进度。");
      }
    }
    void start();
    return () => { stopped = true; };
  }, [id, retry]);
  function save(patch: Partial<SoloLog>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setLog(next);
    try { localStorage.setItem(saveKey(id), JSON.stringify(next)); }
    catch { setStorageError(true); }
  }
  function go(target: Section) {
    setTab(target);
    setError("");
    setNotice("");
    setHint(false);
    setOffer("");
    setFilter("");
    window.scrollTo(0, 0);
  }
  async function act(input?: SoloInput) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const inputs = input ? [...log.inputs, input] : [];
    try {
      const next = await requestView(id, inputs);
      setView(next);
      if (!input) {
        save(emptyLog());
        setPair([]);
        setPerson(0);
        setModal(null);
        go("案情");
      } else {
        save({ inputs });
        if (input.kind === "begin") go("搜证");
        if (input.kind === "search") setCard(input.id);
        if (input.kind === "ask") setOffer("");
        if (input.kind === "link") {
          setPair([]);
          const match = next.links.find(l => l.ids?.includes(input.ids[0]) && l.ids?.includes(input.ids[1]));
          setNotice(match?.result ?? "关联已记录");
        }
        if (input.kind === "choice") go("案情");
        if (input.kind === "seal") { setModal(null); go("结案"); }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "网络中断，进度未变，请重试。");
      setModal(null);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const reset = modal === "重来" && <Sheet title="重新开始" close={() => setModal(null)}>
    <p>将清空本机《{story.title}》的单人记录，包括笔记。其他剧本和联机房间不受影响。</p>
    <button className="gild" disabled={busy} onClick={() => void act()}>确认重新开始</button>
  </Sheet>;
  const status = error && <div role="alert" className="case-error">{error}<button aria-label="关闭提示" onClick={() => view ? setError("") : setRetry(retry + 1)}><X size={16}/></button></div>;
  if (!view) return <main className="reading-room pending"><h1>{story.title}</h1>{status || "乌鸦正在拆封卷宗…"}
    {error && <><button className="gild" onClick={() => setRetry(retry + 1)}>重新连接</button><button onClick={() => setModal("重来")}>重新开始</button></>}
    <button onClick={leave}>返回首页</button>{reset}</main>;

  const { stage, role, people, found, links, challenge, review, goals } = view;
  const npc = people[person];
  const clue = found.find(c => c.id === card);
  const finished = goals.every(g => g.done);
  const nextTab: Section = stage === 0 ? "案情" : finished ? stage === 1 ? "案情" : "结案"
    : goals[0].done ? goals[goals.length - 1].done || goals.slice(1,-1).some(g => !g.done) ? "问话" : "关联" : "搜证";
  const title = stage === 0 ? "序章" : stage === 1 ? "第一幕" : stage === 2 ? "第二幕" : "终章";
  const place = story.place;
  const completion = challenge && challenge.events.every((_,i) => challenge.slots.every((list,j) => list.includes(log.placements[i]?.[j]))) &&
    challenge.questions.every((q,i) => q.options.includes(log.answers[i]));
  function togglePin(key: string) {
    save({ pins: log.pins.includes(key) ? log.pins.filter(k => k !== key) : [...log.pins,key] });
  }
  const nav = (target: Section) => <button className="gild" onClick={() => go(target)}>前往{target}</button>;

  return <main className="reading-room" data-story={id}>
    <div className="room-atmos" style={{backgroundImage: art(story.cover)}} />
    <header className="reading-head">
      <button className="plain" onClick={leave} aria-label="返回首页"><House size={19} /><span>首页</span></button>
      <strong>{story.title}<small>单人 · {title}</small></strong>
      <div><Ambience id={id} /><button className="plain" onClick={() => setModal("笔记")}><NotebookPen size={18} />笔记</button>
        <button className="plain" aria-label="重新开始" title="重新开始" onClick={() => setModal("重来")}><RotateCcw size={17} /></button></div>
    </header>
    <div className="investigation">
      <aside className="briefing">
        <button className="whoami" onClick={() => setModal("角色")}>
          <Portrait id={id} index={0} /><span><strong>{role.role}</strong>{story.job} · 角色本</span><BookOpen size={18} />
        </button>
        <div className="objective">
          <h3><FilePenLine size={17} />乌鸦 · {title}</h3>
          {stage === 0 ? <p>读完序章和角色本，再以{role.role}的身份开始调查。</p> : review ? <p>案件已封存。你可以回看调查记录，或开始新的一局。</p> : <>
            {goals.map(goal => <div key={goal.label} className={goal.done ? "solved" : ""}>{goal.done ? <Check size={15}/> : <Circle size={12}/>}{goal.label}</div>)}
            <button className="plain" onClick={() => setHint(!hint)}><Lightbulb size={16} />{hint ? "收起提示" : "给我提示"}</button>
            {hint && <p>{view.hint} {nextTab === "问话" && "选择还没完成对话的人，按提示出示对应地点的物证。"}{nextTab === "关联" && links.find(l => !l.ids)?.hint}</p>}
            {nextTab !== tab && nav(nextTab)}
          </>}
        </div>
        <small className="save-info">{storageError ? "浏览器禁止保存，离开会丢失进度" : busy ? "正在核对…" : "本机自动存档 · 不限时"}</small>
      </aside>
      <div className="workbook">
        {stage > 0 && <nav className="desk-tabs">{sections.map((item,i) => {
          const Icon = icons[i];
          return <button key={item} aria-pressed={item === tab} onClick={() => go(item)}><Icon size={17} />{review && item === "结案" ? "复盘" : item}</button>;
        })}</nav>}
        {status}
        {(tab === "搜证" || tab === "结案") && <Forensics id={id} known={found.map(c=>c.id)} />}
        {notice && <div className="case-notice" role="status"><Check size={17}/>{notice}</div>}
        {tab === "案情" && <article className="readable">
          <header className="chapter" style={{ backgroundImage: "linear-gradient(90deg,#081210e6,transparent), " + art(story.cover) }}>
            <small>{place} · {title}</small><h1>{story.phases[stage < 2 ? 0 : 5].title}</h1>
          </header>
          {stage >= 2 && <div className="memorandum"><h3>你的选择</h3><p>{view.decision.response}</p><h3>重新浮现的记忆</h3><p>{role.secondAct}</p></div>}
          {stage === 2 && nav(nextTab)}
          {view.prologue.map(p => <p key={p}>{p}</p>)}
          <div className="memorandum"><h3>只有你知道</h3><p>{role.openingScript}</p><p>{role.secret}</p></div>
          {stage === 0 && <div className="play-choices">
            <button className="gild" disabled={busy} onClick={() => void act({ kind:"begin" })}><Search size={18}/>开始调查</button>
            <button className="outline" onClick={() => setModal("角色")}>阅读角色本</button>
          </div>}
          {stage === 1 && (finished ? <section className="decision"><h2>幕间抉择</h2><p>{view.decision.prompt}</p>
            {view.decision.options.map((opt,i) => <button className="outline" disabled={busy} key={opt} onClick={() => void act({ kind:"choice", open:i === 0 })}>{opt}</button>)}
            <small>选择后进入第二幕，影响你的个人结局。</small></section> : nav(nextTab))}
        </article>}
        {tab === "搜证" && <section>
          <h2>现场搜证 <small>{found.length} / 18</small></h2>
          <p>点选调查点查看物证。标记的物证在笔记里随时可查。</p>
          {[2,1].filter(n => n <= stage).map(round => <section key={round}>
            <h3>第{round === 1 ? "一" : "二"}轮</h3>
            <div className="scene-grid">{view.scenes.filter(s => s.round === round).map(s => {
              const item = found.find(c => c.id === s.id);
              return <button key={s.id} disabled={busy} className={item ? "searched" : ""} onClick={() => item ? setCard(s.id) : void act({kind:"search",id:s.id})}>
                <small>{item ? <Check size={15}/> : <Search size={15}/>}{s.location}</small>
                <strong>{item?.title ?? s.tag}</strong>
              </button>;
            })}</div>
          </section>)}
          {nextTab !== tab && nav(nextTab)}
        </section>}
        {tab === "问话" && <section>
          <h2>当面问话 <small>口供 · 追问 · 私证</small></h2>
          <div className="interviews">{people.map((p,i) => <button key={p.name} aria-pressed={i===person} onClick={() => { setPerson(i); setOffer(""); setError(""); }}>
            <Portrait id={id} index={i+1}/><strong>{p.name}</strong><small>{p.replies.length} / 3</small>
          </button>)}</div>
          <article className="testimony"><h3>{npc.name} · {npc.job.split(" · ")[0]}</h3><p>{npc.about.replaceAll("你",npc.name)}</p>
            {npc.replies.map(r => <div key={r.question}><strong>{r.question}</strong><p>{r.answer}</p></div>)}
            {!review && (npc.next ? !npc.ready ? <p>需要物证 · {npc.lead}</p> : npc.replies.length === 0 ?
              <button className="gild" disabled={busy} onClick={() => void act({kind:"ask",index:person,evidence:""})}>{npc.next}</button> :
              <div><h3>{npc.next}</h3><small>找一件能让对方开口的物证 · {npc.lead}</small>
                <select value={offer} aria-label="选择出示的物证" onChange={e => {setOffer(e.target.value); setError("");}}>
                  <option value="">选择物证</option>{found.map(c => <option key={c.id} value={c.id}>{c.location} · {c.title}</option>)}
                </select>
                <button className="gild" disabled={busy || !offer} onClick={() => void act({kind:"ask",index:person,evidence:offer})}>出示并追问</button>
              </div> : <p>{stage === 1 ? "第二幕可以继续追问。" : "已拿到这位证人的私证。"}</p>)}
          </article>
          {nextTab !== tab && nav(nextTab)}
        </section>}
        {tab === "关联" && <section>
          <h2>证据关联 <small>已解开 {links.filter(l=>l.ids).length} / {links.length}</small></h2>
          {links.map(l => <details className="thread" key={l.prompt}>
            <summary>{l.ids ? "✓ " : ""}{l.prompt}</summary>
            <p>{l.ids ? l.ids.map(key => found.find(c=>c.id===key)?.title).join(" ＋ ") : "乌鸦提示"}</p><p>{l.result ?? l.hint}</p>
          </details>)}
          {!review && links.some(l => !l.ids) && <>
            <p>针对上方任一疑点选两张物证。点开问题可查看提示。</p>
            {found.length ? <div className="pair-list">{found.map(c =>
              <button aria-pressed={pair.includes(c.id)} key={c.id} onClick={() => { setError(""); setNotice(""); setPair(pair.includes(c.id) ? pair.filter(k => k !== c.id) : [...pair.slice(-1),c.id]); }}>
                {pair.includes(c.id) && <Check size={15}/>}{c.title}
              </button>)}</div> : nav("搜证")}
            <button className="gild" disabled={busy || pair.length !== 2} onClick={() => void act({kind:"link",ids:pair})}><Link2 size={16}/>核对关联 · {pair.length}/2</button>
          </>}
          {nextTab !== tab && found.length > 0 && nav(nextTab)}
        </section>}
        {tab === "结案" && (!challenge ? <section><h2>还不能结案</h2><p>{view.hint}</p>{nav(nextTab)}</section> :
          <section>
            {review && <article className="readable">
              <div className="dateline">{review.score} / 100 · {role.role}</div>
              <h1>{review.ending}</h1><p>{review.personal}</p>
              <div className="memorandum"><h3>真相 · {review.truth.murderer}</h3><p>{review.truth.summary}</p></div>
              {review.corrections.map(c => <div key={c.label} className="correction">
                <strong>{c.label} · {c.correct}</strong><small>{c.yours === c.correct ? "✓ 正确" : "你选了 " + c.yours}</small><p>{c.reason}</p>
              </div>)}
            </article>}
            <h2>现场还原</h2><p>{review ? "每个事件下方列出正确记录。" : "填好两栏并回答五个问题。你可以随时回看物证和口供。"}</p>
            {challenge.events.map(({id:key,label},i) => <div className="rebuild" key={key}>
              <strong>{label}</strong>
              {challenge.slots.map((list,j) => <select key={j} disabled={!!review} aria-label={label + story.axis[j]} value={log.placements[i]?.[j] ?? ""} onChange={e => {
                const rows = challenge.events.map((_,k) => [...(log.placements[k] ?? ["",""])]);
                rows[i][j] = e.target.value;
                save({placements: rows});
              }}><option value="">{story.axis[j]}</option>{list.map(v => <option key={v}>{v}</option>)}</select>)}
              {review && <small>{review.timeline[i].every((v,j)=>v===log.placements[i][j]) ? "✓ " : "应为 "}{review.timeline[i].join(" · ")}</small>}
            </div>)}
            {!review ? <>
              <h2>最终指认</h2>
              {challenge.questions.map((q,i) => <label key={q.label} className="answer">{q.label}
                <select value={log.answers[i] ?? ""} onChange={e => save({answers: challenge.questions.map((_,k) => k === i ? e.target.value : log.answers[k] ?? "")})}>
                  <option value="">请选择</option>{q.options.map(v=><option key={v}>{v}</option>)}
                </select></label>)}
              <button className="gild" disabled={!completion || busy} onClick={() => setModal("封存")}><Stamp size={17}/>封存答案</button>
            </> : <article className="readable">
              <h2>事件经过</h2>{review.truth.reconstruction.map(p => <p key={p}>{p}</p>)}
              <h2>众人后来</h2>{review.epilogues.map(e => <p key={e.name}><strong>{e.name}</strong>　{e.text}</p>)}
              <button className="gild" onClick={leave}>回到剧本选择</button>
            </article>}
            <p className="scoring">指认 65 分，每组正确时间记录 3 分，每组关联 2 分，每份他人私证 1 分，集齐五份再加 2 分。</p>
          </section>)}
      </div>
    </div>
    {reset}
    {modal === "封存" && <Sheet title="确认封存" close={() => setModal(null)}>
      <p>封存后将公开完整真相，不能修改本次答案。未完成的私证和关联也会计入评分。</p>
      <button className="gild" disabled={busy} onClick={() => void act({kind:"seal", answers:log.answers, placements:log.placements})}>确认并查看复盘</button>
    </Sheet>}
    {modal === "角色" && <Sheet title={role.role + " · 角色本"} close={() => setModal(null)}>
      <div className="readable">
        <h3>{role.roleDescription}</h3><p>{role.background}</p>
        <h3>人物关系</h3>{role.relationships.map(p => <p key={p}>{p}</p>)}
        <h3>你的时间线</h3>{role.timeline.map(p => <p key={p}>{p}</p>)}
        <h3>你的秘密</h3><p>{role.secret}</p><h3>{view.evidence.title}</h3><p>{view.evidence.text}</p>
        <h3>个人目标</h3>{role.objectives.map(p => <p key={p}>{p}</p>)}
        {role.secondAct && <><h3>第二幕记忆</h3><p>{role.secondAct}</p></>}
      </div>
    </Sheet>}
    {modal === "笔记" && <Sheet title="调查笔记" close={() => setModal(null)}>
      <textarea placeholder="写下怀疑的人、矛盾的口供……" aria-label="我的笔记" maxLength={5000} value={log.notes} onChange={e=>save({notes:e.target.value})} />
        <Forensics id={id} known={found.map(c=>c.id)} />
        <h3>物证 · {found.length}/18</h3>
      <input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="搜索地点或证物内容" aria-label="搜索物证"/>
      {[...found].sort((a,b) => Number(log.pins.includes(b.id))-Number(log.pins.includes(a.id)))
        .filter(c=>[c.location,c.text,c.title,c.detail,c.tag].join("").includes(filter.trim())).map(c =>
          <details className="thread" key={c.id}><summary>{log.pins.includes(c.id) && "★ "}{c.title}</summary><p>{c.text}</p><p>{c.detail}</p>
            <button className="plain" onClick={() => togglePin(c.id)}>{log.pins.includes(c.id) ? "取消标记" : "标记物证"}</button>
          </details>)}
    </Sheet>}
    {clue && <Sheet title={clue.location + " · " + clue.tag} close={() => setCard("")}>
      <article className="evidence-card"><Fingerprint size={38}/><h2>{clue.title}</h2><p>{clue.text}</p><p>{clue.detail}</p><strong>{clue.mark}</strong></article>
      <div className="play-choices">
        <button className="outline" onClick={() => togglePin(clue.id)}>{log.pins.includes(clue.id) ? <BookmarkCheck size={16}/> : <Bookmark size={16}/>} {log.pins.includes(clue.id) ? "已标记" : "标记物证"}</button>
        <button className="gild" onClick={() => setCard("")}>收进笔记</button>
      </div>
    </Sheet>}
  </main>;
}
