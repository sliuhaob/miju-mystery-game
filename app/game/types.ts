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
  openingScript: string;
  secret: string;
  objectives: string[];
  timeline: string[];
  secondAct: string;
};

export type PrivateEvidence = {
  id: string;
  role: string;
  title: string;
  text: string;
};
