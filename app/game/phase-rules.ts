import { phases } from "./fog-public";

export const CASE_VERSION = "fog-v2";
export const PLAYER_COUNT = 6;
export const TURN_DURATION_SEC = 90;
export const RECONNECT_GRACE_SEC = 180;

export type PhaseCapability =
  | "confirm"
  | "turn"
  | "search"
  | "discuss"
  | "timeline"
  | "evidence"
  | "deduction"
  | "review";

export const phaseCapabilities: PhaseCapability[] = [
  "confirm",
  "confirm",
  "turn",
  "search",
  "discuss",
  "confirm",
  "search",
  "timeline",
  "evidence",
  "turn",
  "deduction",
  "review",
];

export const phaseSubmissionKinds = [
  "identity",
  "read",
  "opening",
  "search-one",
  "questioned",
  "second-act",
  "search-two",
  "timeline",
  "secret",
  "final",
  "deduction",
  "review",
] as const;

export const turnPhases = new Set([2, 9]);
export const searchRoundsByPhase = new Map<number, 1 | 2>([
  [3, 1],
  [6, 2],
] as const);

export const totalDurationSec = phases.reduce((total, phase) => total + phase.durationSec, 0);

if (phases.length !== 12 || totalDurationSec !== 7_200) {
  throw new Error("雾港来信 V2 阶段配置必须为 12 阶段、总计 7,200 秒。");
}

export function phaseEndsAt(phase: number, startedAt: number) {
  return startedAt + (phases[phase]?.durationSec ?? 0) * 1000;
}

export function minimumPhaseEndsAt(phase: number, startedAt: number) {
  return startedAt + (phases[phase]?.minDurationSec ?? 0) * 1000;
}
