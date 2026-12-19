import { Pause, Play, Timer } from "lucide-react";
import type { PhaseItem } from "../../game/types";

export function PhaseRail({
  phases,
  phase,
  remaining,
  paused,
  isHost,
  onPause,
  onResume,
}: {
  phases: PhaseItem[];
  phase: number;
  remaining: string;
  paused: boolean;
  isHost: boolean;
  onPause: () => void;
  onResume: () => void;
}) {
  return (
    <div className="v2-phase-rail">
      <div className="v2-phase-title">
        <span>阶段 {phase + 1}/12 · {phases[phase]?.label}</span>
        <strong>{phases[phase]?.title}</strong>
      </div>
      <div className={paused ? "v2-timer paused" : "v2-timer"} aria-live="polite">
        <Timer size={17} />
        <strong>{remaining}</strong>
        <span>{paused ? "已暂停" : "剩余"}</span>
      </div>
      <div className="v2-progress-dots" aria-label={`阶段 ${phase + 1}/12`}>
        {phases.map((item, index) => (
          <i key={item.id} className={index <= phase ? "active" : ""} />
        ))}
      </div>
      {isHost && phase < 11 && (
        <button className="v2-icon-action" onClick={paused ? onResume : onPause}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
          {paused ? "恢复" : "暂停"}
        </button>
      )}
    </div>
  );
}
