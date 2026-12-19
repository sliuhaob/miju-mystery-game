import type { SoloInput, SoloView } from "../../game/solo";
import { library, type CaseId } from "../../game/library";
import type { Mystery } from "./case-types";

export function challengeFor(book: Mystery, id: CaseId) {
  const names = book.roles.map(r => r.role);
  const { weapons, escapes, deathTimes } = book.deductionOptions;
  const meta = library[id];
  const labels = ["凶手", "凶器", meta.escape, "案发时间", meta.fifth];
  return {
    events: book.timelineEvents,
    slots: [book.timelineSlots, book.secondarySlots],
    questions: [names, weapons, escapes, deathTimes, names].map((options, i) => ({ label: labels[i], options })),
  };
}

function ensure(test: unknown): asserts test {
  if (!test) throw new Error("行动与当前线索不符，请重试或重新开局。");
}

// Reconstruct only what this protagonist has earned. A log never refers to a multiplayer room.
export function investigate(book: Mystery, id: CaseId, inputs: SoloInput[]): SoloView {
  ensure(Array.isArray(inputs) && inputs.length <= 45);
  const { solo, roles, cluePool, privateEvidence } = book;
  const { secondAct, role, roleDescription, initial, publicProfile, background, openingScript, secret, objectives, timeline, relationships } = roles[0];
  const people: SoloView["people"] = roles.slice(1).map(r => ({
    name: r.role, job: r.roleDescription, about: r.publicProfile, replies: [], ready: false,
  }));
  const links: SoloView["links"] = solo.links.map(([prompt, , , , hint]) => ({ prompt, hint }));
  const found: SoloView["found"] = [];
  const seen = (key: string) => found.some(c => c.id === key);
  let stage: SoloView["stage"] = 0;
  let response: string | undefined;
  let reveal = false;
  let review: SoloView["review"];
  const challenge = challengeFor(book, id);
  const count = (depth: number) => people.filter(p => p.replies.length >= depth).length;
  const crossed = () => links.filter(link => link.result).length;
  const gates = () => stage === 1 ? [
    { label: "找到第一轮全部物证 · " + found.length + "/9", done: found.length >= 9 },
    { label: "听取五份口供 · " + count(1) + "/5", done: count(1) === 5 },
    { label: "向三人出示物证 · " + count(2) + "/3", done: count(2) >= 3 },
    { label: "完成一组证据关联", done: crossed() >= 1 },
  ] : [
    { label: "补齐第二轮物证 · " + (found.length - 9) + "/9", done: found.length === 18 },
    { label: "追问三人的私证 · " + count(3) + "/3", done: count(3) >= 3 },
    { label: "共完成三组关联 · " + crossed() + "/3", done: crossed() >= 3 },
  ];
  const ready = () => gates().every(g => g.done);
  function nextQuestion(index: number) {
    const { opening, first, second } = solo.interviews[index];
    const depth = people[index].replies.length;
    if (depth === 0) return ["", ...opening];
    if (depth === 1) return first;
    if (depth === 2 && stage >= 2) return second;
  }
  for (const input of inputs) {
    ensure(input && stage !== 3);
    if (input.kind === "begin") {
      ensure(stage === 0);
      stage = 1;
      continue;
    }
    ensure(stage > 0);
    if (input.kind === "search") {
      const item = book.cluesById.get(input.id);
      ensure(item && !seen(item.id) && item.round <= stage);
      found.push(item);
    } else if (input.kind === "ask") {
      ensure(Number.isInteger(input.index) && people[input.index]);
      const next = nextQuestion(input.index);
      ensure(next && (!next[0] || seen(next[0])));
      if (next[0] !== input.evidence) throw new Error(people[input.index].name + "摇了摇头。“这件东西跟你问我的事有什么关系？” 重新核对物证来源，试试另一件。");
      const person = people[input.index];
      person.replies.push({ evidence: next[0], question: next[1], answer: next[2] });
      if (person.replies.length === 3) {
        const proof = privateEvidence[input.index + 1];
        person.replies[2].answer += "【" + proof.title + "】" + proof.text;
      }
    } else if (input.kind === "link") {
      ensure(Array.isArray(input.ids) && input.ids.length === 2 && input.ids[0] !== input.ids[1] && input.ids.every(seen));
      const index = solo.links.findIndex(([,a,b]) => input.ids.includes(a) && input.ids.includes(b));
      if (index < 0) throw new Error("这两件物证还无法相互印证。留意问题中的地点、时间和痕迹，再试一组。");
      ensure(!links[index].result);
      links[index].ids = input.ids;
      links[index].result = solo.links[index][3];
    } else if (input.kind === "choice") {
      ensure(stage === 1 && ready() && typeof input.open === "boolean");
      reveal = input.open;
      response = solo.responses[reveal ? 0 : 1];
      stage = 2;
    } else if (input.kind === "seal") {
      ensure(stage === 2 && ready());
      const { placements, answers } = input;
      ensure(Array.isArray(placements) && placements.length === 6 && Array.isArray(answers) && answers.length === 5);
      const timeline = challenge.events.map((event, i) => {
        const row = placements[i];
        ensure(Array.isArray(row) && row.length === 2 && row.every((v, j) => challenge.slots[j].includes(v)));
        const correct = book.timelineAnswer.get(event.id)!;
        return [correct.standardSlot, correct.clockSlot];
      });
      const corrections = challenge.questions.map(({label, options}, i) => {
        ensure(options.includes(answers[i]));
        return { label, yours: answers[i], correct: book.correct[i], reason: book.reasons[i] };
      });
      const verdict = corrections.reduce((sum, item, i) => sum + (item.correct === item.yours ? [25, 10, 10, 10, 10][i] : 0), 0);
      const timePoints = timeline.filter((pair, i) => pair.every((v,j) => placements[i][j] === v)).length * 3;
      const score = verdict + timePoints + crossed() * 2 + count(3) + (count(3) === 5 ? 2 : 0);
      const outcome = answers[0] !== book.correct[0] ? 2 : score >= 85 ? 0 : 1;
      review = {
        score, ending: solo.endings[outcome], personal: solo.personal[reveal ? 0 : 1],
        truth: book.truth, timeline, corrections,
        epilogues: roles.map((r, i) => ({
          name: r.role, text: r.endings[outcome === 2 ? 3 : (i === 0 ? reveal : people[i - 1].replies.length === 3) ? outcome : 2],
        })),
      };
      stage = 3;
    } else ensure(false);
  }
  people.forEach((person, i) => {
    const next = nextQuestion(i);
    if (!next) return;
    const clue = book.cluesById.get(next[0]);
    person.next = next[1];
    person.lead = clue && clue.location + " · " + clue.tag;
    person.ready = !clue || seen(clue.id);
  });
  const goals = stage === 0 || stage === 3 ? [] : gates();
  const hint = goals.find(g => !g.done)?.label ?? (stage === 1 ? "回到案情，决定如何处置你的秘密。" : "核对时间线，封存五项答案。");
  return {
    stage, prologue: solo.prologue,
    role: { role, roleDescription, initial, publicProfile, background, openingScript, secret, objectives, timeline, relationships, secondAct: stage >= 2 ? secondAct : undefined },
    evidence: privateEvidence[0],
    scenes: cluePool.filter(c => c.round <= stage).map(({ id, location, tag, round }) => ({ id, location, tag, round })),
    found, people, links: links.slice(0, stage >= 2 ? 5 : 2),
    decision: { prompt: solo.choice, options: solo.options, response }, goals, hint,
    challenge: stage >= 2 && ready() ? challenge : undefined,
    review,
  };
}
