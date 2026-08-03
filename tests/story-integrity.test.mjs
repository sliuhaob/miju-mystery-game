import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("V2 story manifest is complete and exactly two hours", async () => {
  const [publicCase, privateCase, story] = await Promise.all([
    readFile(new URL("../app/game/fog-public.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/fog-private.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/story.ts", import.meta.url), "utf8"),
  ]);

  const durations = [...publicCase.matchAll(/durationSec: ([0-9]+),/g)].map((match) =>
    Number(match[1]),
  );
  const publicClues = [...publicCase.matchAll(/clueId: "([^"]+)"/g)].map(
    (match) => match[1],
  );
  const privateClues = [...privateCase.matchAll(/^    id: "(r[12]-[^"]+)",/gm)].map(
    (match) => match[1],
  );
  const evidence = [...privateCase.matchAll(/^    id: "(p[0-9]{2}-[^"]+)",/gm)].map(
    (match) => match[1],
  );

  assert.equal(durations.length, 12);
  assert.equal(durations.reduce((total, duration) => total + duration, 0), 7_200);
  assert.equal(publicClues.length, 18);
  assert.equal(new Set(publicClues).size, 18);
  assert.equal(privateClues.length, 18);
  assert.deepEqual(new Set(privateClues), new Set(publicClues));
  assert.equal(evidence.length, 6);
  assert.equal(new Set(evidence).size, 6);
  assert.equal((story.match(/roleDescription: "/g) ?? []).length, 6);
  assert.match(privateCase, /murderer: "许雾生"/);
});
