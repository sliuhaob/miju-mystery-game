import type { ClueItem, PrivateEvidence, RoleDossier, TimelineEvent, TruthContent } from "../../game/types";
export type Interview = {
  opening: [string, string];
  first: [string, string, string];
  second: [string, string, string];
};
export type SoloStory = {
  prologue: string[];
  choice: string;
  options: [string, string];
  responses: [string, string];
  interviews: Interview[];
  links: [string, string, string, string, string][];
  endings: [string, string, string];
  personal: [string, string];
};
export type Mystery = {
  roles: RoleDossier[];
  cluePool: ClueItem[];
  cluesById: Map<string, ClueItem>;
  privateEvidence: PrivateEvidence[];
  hostScripts: string[];
  phaseHints: string[][];
  timelineEvents: TimelineEvent[];
  timelineSlots: string[];
  secondarySlots: string[];
  timelineAnswer: Map<string, { standardSlot: string; clockSlot: string }>;
  deductionOptions: { weapons: string[]; escapes: string[]; deathTimes: string[] };
  truth: TruthContent;
  correct: [string, string, string, string, string];
  reasons: string[];
  taskClues: string[][];
  bonus: [string, string][];
  outcomes: Record<string, [string, string]>;
  solo: SoloStory;
};
