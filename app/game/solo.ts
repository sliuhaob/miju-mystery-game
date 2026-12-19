import type { ClueItem, PrivateEvidence, RoleDossier, TruthContent } from "./types";

export type SoloInput =
  | { kind: "begin" }
  | { kind: "search"; id: string }
  | { kind: "ask"; index: number; evidence: string }
  | { kind: "link"; ids: string[] }
  | { kind: "choice"; open: boolean }
  | { kind: "seal"; placements: string[][]; answers: string[] };

export type Puzzle = { id: string; label: string };
export type SoloLog = { inputs: SoloInput[]; placements: string[][]; answers: string[]; notes: string; pins: string[] };
export function emptyLog(): SoloLog {
  return { inputs: [], placements: [], answers: [], notes: "", pins: [] };
}
export type SoloView = {
  prologue: string[];
  role: Omit<RoleDossier, "endings" | "forcedDisclosure" | "secondAct"> & { secondAct?: string };
  evidence: PrivateEvidence;
  stage: 0 | 1 | 2 | 3;
  scenes: { id: string; location: string; round: number; tag: string }[];
  found: ClueItem[];
  people: {
    name: string; job: string; about: string;
    replies: { question: string; answer: string; evidence: string }[];
    next?: string; lead?: string; ready: boolean;
  }[];
  links: { prompt: string; ids?: string[]; result?: string; hint: string }[];
  decision: { prompt: string; options: string[]; response?: string };
  goals: { label: string; done: boolean }[];
  hint: string;
  challenge?: {
    events: Puzzle[]; slots: string[][]; questions: { label: string; options: string[] }[];
  };
  review?: {
    score: number; ending: string; personal: string; truth: TruthContent;
    corrections: { label: string; yours: string; correct: string; reason: string }[];
    timeline: string[][]; epilogues: { name: string; text: string }[];
  };
};
export const saveKey = (id: string) => "miju:solo:1:" + id;
export function savedStatus(id: string) {
  try {
    const inputs = JSON.parse(localStorage.getItem(saveKey(id)) ?? "null")?.inputs;
    return inputs?.at(-1)?.kind === "seal" ? "查看复盘" : inputs?.length ? "继续推理" : "";
  } catch { return ""; }
}
