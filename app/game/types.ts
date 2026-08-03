export type ScriptItem = {
  id: string;
  title: string;
  subtitle: string;
  players: number;
  duration: string;
  difficulty: string;
  type: string;
  blurb: string;
  tone: string;
};

export type PhaseItem = {
  id: string;
  label: string;
  title: string;
  text: string;
  action: string;
  durationSec: number;
  minDurationSec?: number;
};

export type PublicClueLocation = {
  clueId: string;
  round: 1 | 2;
  location: string;
};

export type ClueItem = {
  id: string;
  round: 1 | 2;
  location: string;
  tag: string;
  title: string;
  text: string;
  detail: string;
  mark: string;
};

export type TruthContent = {
  murderer: string;
  summary: string;
  reconstruction: string[];
  proof: string[];
};

export type RoleDossier = {
  role: string;
  roleDescription: string;
  initial: string;
  publicProfile: string;
  background: string;
  relationships: string[];
  openingScript: string;
  secret: string;
  objectives: string[];
  timeline: string[];
  secondAct: string;
  forcedDisclosure: string;
  endings: [string, string, string, string];
};

export type PrivateEvidence = {
  id: string;
  role: string;
  title: string;
  text: string;
};

export type TimelineEvent = {
  id: string;
  label: string;
};

export type TimelinePlacement = {
  eventId: string;
  standardSlot: string;
  clockSlot: string;
  updatedBy?: string;
};

export type DeductionInput = {
  suspectPlayerId: string;
  weapon: string;
  escapeMethod: string;
  deathTime: string;
  letterAuthorPlayerId: string;
};

export type TeamResult = {
  score: number;
  outcome: string;
  outcomeTitle: string;
  summary: string;
};
