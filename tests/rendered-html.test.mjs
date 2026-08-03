import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the mystery game landing page", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="zh-CN">/i);
  assert.match(html, /<title>雾港来信｜固定六人完整在线剧本杀<\/title>/i);
  assert.match(html, /今晚，<em>谁<\/em>在说谎/);
  assert.match(html, /固定六人/);
  assert.match(html, /今晚，只讲好一个故事/);
  assert.match(html, /创建房间/);
});

test("includes a private six-player server-backed case", async () => {
  const [page, publicCase, privateCase, story, roomHook, roomApi, snapshotModule, schema, packageJson, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/game/fog-v1-public.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/fog-private.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/story.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/useMultiplayerRoom.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/room-snapshot.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(packageJson, /"peerjs"/);
  assert.doesNotMatch(roomHook, /PeerClient|peer\.connect|turns:/);
  assert.match(roomHook, /hostedApiOrigin/);
  assert.match(roomHook, /syncIntervalMs = 1_800/);
  assert.match(roomHook, /window\.localStorage/);
  assert.match(roomApi, /export async function POST/);
  assert.match(roomApi, /action === "create"/);
  assert.match(roomApi, /action === "join"/);
  assert.match(roomApi, /action === "search"/);
  assert.match(roomApi, /action === "submit-deduction"/);
  assert.match(roomApi, /action === "reveal-identity"/);
  assert.match(roomApi, /action === "move-timeline"/);
  assert.match(roomApi, /cluesById/);
  assert.match(snapshotModule, /truth: review \? truth : undefined/);
  assert.match(snapshotModule, /player\.id === recipientId/);
  assert.match(roomApi, /Access-Control-Allow-Origin/);
  assert.match(schema, /sqliteTable\("rooms"/);
  assert.match(schema, /sqliteTable\(\s*"players"/);
  assert.match(schema, /sqliteTable\(\s*"messages"/);
  assert.match(schema, /sqliteTable\(\s*"room_clues"/);
  assert.match(schema, /sqliteTable\(\s*"deductions"/);
  assert.match(roomHook, /searchParams\.set\("room", roomCode\)/);
  assert.match(page, /复制邀请链接/);
  assert.match(page, /关闭标签页后仍可恢复/);
  assert.match(page, /两小时完整流程/);
  assert.match(page, /18/);
  assert.equal((story.match(/roleDescription: "/g) ?? []).length, 6);
  assert.equal((story.match(/background:/g) ?? []).length, 6);
  assert.equal((story.match(/forcedDisclosure:/g) ?? []).length, 6);
  assert.equal((publicCase.match(/clueId: "/g) ?? []).length, 12);
  assert.match(privateCase, /murderer: "许雾生"/);
  assert.doesNotMatch(page, /cluePool|from "\.\/api\/room\/fog-private"/);
  assert.doesNotMatch(publicCase, /你就是杀死周敬潮的人|断裂的击针簧/);
  assert.match(css, /\.connection-banner/);
  assert.doesNotMatch(page, /MIST-0713/);
});
