"use client";

import { AudioLines, BookOpen, Check, CircleHelp, Feather, KeyRound, RotateCcw, UsersRound, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { library, caseIds, art, type CaseId } from "../game/library";
import { savedStatus } from "../game/solo";

export function Brand() {
  return <div className="imprint"><span>谜</span>谜局</div>;
}

export function Portrait({ id, index }: { id: CaseId; index: number }) {
  return <span className="likeness" aria-hidden="true" style={{ backgroundImage: art(library[id].portraits), backgroundPosition: (index % 3) * 50 + "% " + Math.floor(index / 3) * 100 + "%" }} />;
}

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="case-sheet" ref={ref} aria-label={title} onCancel={close}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <section><header><h2>{title}</h2><button className="plain" onClick={close} aria-label="关闭"><X /></button></header>{children}</section>
  </dialog>;
}

// A continuous filtered noise bed and a slowly beating low chord. Only runs after a gesture.
export function Ambience({ id }: { id: CaseId }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => () => { void audio.current?.close(); }, []);
  function toggle() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setPlaying(false);
      return;
    }
    try {
      const ctx = new AudioContext();
      audio.current = ctx;
      const volume = ctx.createGain();
      volume.gain.value = 0;
      volume.gain.linearRampToValueAtTime(0.13, ctx.currentTime + 1.7);
      volume.connect(ctx.destination);
      const noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i=0; i<data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = id === "fog-v2" ? 1450 : 530;
      src.buffer = noise;
      src.loop = true;
      src.connect(filter).connect(volume);
      src.start();
      for (const frequency of id === "fog-v2" ? [98, 98.16, 147] : [110, 110.22, 164.8]) {
        const osc = ctx.createOscillator();
        osc.frequency.value = frequency;
        const gain = ctx.createGain();
        gain.gain.value = 0.065;
        osc.connect(gain).connect(volume);
        osc.start();
      }
      setPlaying(true);
    } catch { setFailed(true); }
  }
  return <button className="plain" aria-label="环境音" title={playing ? "关闭环境音" : "打开环境音"} aria-pressed={playing} onClick={toggle} disabled={failed}>
    {playing ? <AudioLines size={19} /> : <VolumeX size={19} />}<span>{failed ? "音频不可用" : "环境音"}</span>
  </button>;
}

const jobs = {
  "fog-v2": ["报馆记者","钟表匠","港务署翻译","诊所医生","警署探员","照相馆老板"],
  "snow-v1": ["录音师","编剧","女主演","舞台机械师","制片人","剧照摄影师"],
};
const profiles = {
  "fog-v2": ["她把老师没能刊出的半篇稿子背了十年。这次，信上的字迹究竟是谁的？","离港十年的钟表匠三天前突然回来，开口只问钟楼停了多久。","周署长最信任的翻译。她父亲的签名还留在一份旧契约上。","她有一把能打开仓库正门的钥匙，还记得每位病人的习惯。","重查溺亡案的探员。十年前，他在父亲手下负责登记证物。","她守着一间旧暗房。没有人知道，火盆里烧掉了多少张底片。"],
  "snow-v1": ["她能分辨每一支麦克风的底噪，却没料到有人会在监听带上留下她的过去。","写了八年的剧本，直到散场也没能为自己写出一句台词。","她今晚谢了三次幕。只有她知道，掌声里还欠了另一个人的名字。","在白桦剧院待了半辈子。他能闭着眼睛在布景间穿行。","她筹来了复排的最后一笔资金，却要在明天之前交出一份账。","负责记录最后一场演出。冲洗出来的照片里，有人离开了原来的位置。"],
};

export function Frontispiece({ id, select, begin, setup }: {
  id: CaseId; select: (id: CaseId) => void; begin: () => void; setup: (join: boolean) => void;
}) {
  const story = library[id];
  const [dialog, setDialog] = useState<"help" | number | null>(null);
  const [save, setSave] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSave(savedStatus(id)), 0);
    return () => clearTimeout(timer);
  }, [id]);
  return <main className="marquee" data-story={id}>
    <div key={id} className="backdrop" style={{ backgroundImage: art(story.cover) }} />
    <header className="mast"><Brand /><nav>
      <Ambience key={id} id={id} />
      <button className="plain" onClick={() => setDialog("help")} aria-label="玩法说明"><CircleHelp size={18} /><span>玩法说明</span></button>
      <button className="outline" onClick={() => setup(true)}><KeyRound size={17} />加入房间</button>
    </nav></header>
    <section className="billing" aria-live="polite">
      <div className="dateline"><span>{story.era}</span><i />{story.place}</div>
      <h1>{story.title}<small>原创</small></h1>
      <div className="subtitle">{story.english}</div>
      <p>{story.intro}</p>
      <div className="play-choices">
        <button className="gild" onClick={begin}>{save ? <RotateCcw size={19} /> : <Feather size={20} />}{save || "单人入局"}</button>
        <button className="outline" onClick={() => setup(false)}><UsersRound size={20} />六人开房</button>
      </div>
      <div className="mode-caption"><span>饰演{story.job} · {story.lead}</span><span>好友联机 · 120 分钟</span></div>
    </section>
    <section className="reel">
      <div className="case-pick">
        <h2>选择剧本</h2>
        <div>{caseIds.map(key => {
          const entry = library[key];
          return <button key={key} aria-pressed={id === key} onClick={() => select(key)}>
            <span style={{ backgroundImage: art(entry.cover) }} />
            <div><strong>{entry.title}</strong><small>{entry.style}</small></div>
            {key === id && <Check size={16} />}
          </button>;
        })}</div>
      </div>
      <div className="cast-pick">
        <h2>登场人物</h2>
        <div>{story.cast.map((name, i) =>
          <button key={name} onClick={() => setDialog(i)}><Portrait id={id} index={i} /><span>{name}</span></button>
        )}</div>
      </div>
    </section>
    {dialog !== null && <Sheet title={dialog === "help" ? "玩法说明" : "登场人物"} close={() => setDialog(null)}>
      {dialog === "help" ? <div className="readable">
        <h3><Feather size={18}/> 单人入局</h3>
        <p>你将以{story.job}{story.lead}的身份办案。翻阅角色本，两轮调查共 18 件物证，向另外五人出示证物，配对线索并还原六个事件。最后独立提交五项判断。角色回应由剧本预设，乌鸦会按进度给提示。</p>
        <p>单人不倒计时。进度和笔记保存在当前浏览器，调查需要联网。两个剧本各有一份存档。单人与联机共用同一真相，和朋友玩之前请留意剧透。</p>
        <h3><UsersRound size={18}/> 六人联机</h3>
        <p>房主选择剧本并创建房间，把邀请链接或房间码发给五位朋友。每个人用自己的设备准备好，开场后随机拿到角色本。</p>
        <p>乌鸦负责 12 阶段的计时、点名、提示和复盘。可以隐瞒自己的秘密，不能编造证据。想公布身份时，打开角色本，点「公开身份」。</p>
      </div> : <div className="profile">
        <Portrait id={id} index={dialog} />
        <h3>{story.cast[dialog]}</h3><small>{jobs[id][dialog]}{dialog === 0 && " · 单人主角"}</small>
        <p>{profiles[id][dialog]}</p>
        <div>{story.cast.map((name, i) => <button key={name} aria-label={name} aria-pressed={dialog === i} onClick={() => setDialog(i)}><Portrait id={id} index={i} /></button>)}</div>
        {dialog === 0 && <button className="gild" onClick={begin}><BookOpen size={17} />{save || "单人入局"}</button>}
      </div>}
    </Sheet>}
  </main>;
}
