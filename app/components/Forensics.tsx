"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Clock4, Square } from "lucide-react";
import type { CaseId } from "../game/library";

function clockText(minutes: number) {
  return [Math.floor(minutes / 60) % 24, minutes % 60].map(n => String(n).padStart(2,"0")).join(":");
}

function ClockBench() {
  const [time, setTime] = useState(22 * 60 + 30);
  const [drift, setDrift] = useState(0);
  return <details className="bench">
    <summary><Clock4 size={18}/> 双钟校时台</summary>
    <p>按照检修单调整钟楼的偏差，再拖动电报时钟。把两只钟的读数与证词对照。</p>
    <div className="dial-row">
      {[time,time + drift].map((value, i) => <div key={i}>
        <div className="dial" aria-hidden="true">
          <i style={{transform:"rotate(" + (value / 2) + "deg)"}} />
          <b style={{transform:"rotate(" + (value * 6) + "deg)"}} />
        </div>
        <small>{i === 0 ? "电报时钟" : "钟楼"}</small>
        <output>{clockText(value)}</output>
      </div>)}
    </div>
    <label>钟楼偏差　{drift === 0 ? "无" : (drift < 0 ? "慢 " : "快 ") + Math.abs(drift) + " 分钟"}
      <input type="range" min={-30} max={30} step={5} value={drift} onChange={e=>setDrift(+e.target.value)}/>
    </label>
    <label>标准时间　{clockText(time)}
      <input type="range" min={1320} max={1390} value={time} onChange={e=>setTime(+e.target.value)}/>
    </label>
  </details>;
}

// Audible reconstructions of the nonverbal cues, with equivalent visual and text tracks.
const samples = [
  { id:"s1-monitor", title:"耳机混音", caption:"短、短、长，接着提示音", tones:[[0,660,.11],[.36,660,.11],[.93,470,.26],[1.74,280,.55]] },
  { id:"s2-audio", title:"壁麦原声", caption:"闷响后两声碎裂，无提示音", tones:[[.1,94,.49],[.4,1550,.18],[.51,1910,.21]] },
  { id:"s2-tape", title:"午后样带", caption:"短、短、长，接着提示音", tones:[[0,660,.11],[.36,660,.11],[.93,470,.26],[1.74,280,.55]] },
];
function ListeningBench({ known }: { known: string[] }) {
  const [playing, setPlaying] = useState("");
  const [error, setError] = useState(false);
  const active = useRef<AudioContext | null>(null);
  useEffect(() => () => { void active.current?.close(); active.current=null; }, []);
  function play(sample: typeof samples[number]) {
    void active.current?.close();
    active.current = null;
    setPlaying("");
    if (playing === sample.id) return;
    try {
      const context = new AudioContext();
      active.current = context;
      setPlaying(sample.id);
      const start = context.currentTime + .04;
      sample.tones.forEach(([offset,hz,duration], i) => {
        const tone = context.createOscillator();
        const gain = context.createGain();
        const at = start + offset;
        tone.frequency.value = hz;
        tone.type = "triangle";
        gain.gain.setValueAtTime(0,at);
        gain.gain.linearRampToValueAtTime(.12,at+.008);
        gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
        tone.connect(gain).connect(context.destination);
        if (i === sample.tones.length - 1) tone.onended = () => {
          if (active.current !== context) return;
          active.current=null;
          setPlaying("");
          void context.close();
        };
        tone.start(at);
        tone.stop(at+duration);
      });
    } catch {setPlaying(""); setError(true);}
  }
  return <details className="bench">
    <summary><AudioLines size={18}/> 分轨试听台</summary>
    <p>对比敲击的间隔。以下为声响模拟，口令以提示音代替。搜到相关物证后可解锁更多声轨。</p>
    {samples.filter(s=>known.includes(s.id)).map(s => <div className="track" key={s.id}>
      <button className="outline" aria-pressed={playing===s.id} disabled={error} onClick={()=>play(s)}>
        {playing === s.id ? <Square size={14}/> : <AudioLines size={16}/>}{s.title}
      </button>
      <div><div className="wave">{s.tones.map(([t,,d])=><i key={t} style={{left:t*42+"%",width:d*42+"%"}}/>)}</div>
        <small>{s.caption}</small></div>
    </div>)}
    {error && <small>音频暂不可用，可核对上方节奏图。</small>}
  </details>;
}

export function Forensics({id, known}: {id:CaseId; known:string[]}) {
  if (id === "fog-v2") return known.includes("r1-clock") ? <ClockBench/> : null;
  return samples.some(s=>known.includes(s.id)) ? <ListeningBench known={known}/> : null;
}
