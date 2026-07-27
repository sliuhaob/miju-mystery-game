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
  assert.match(html, /<title>谜局 MIJU｜自带主持人的在线剧本杀<\/title>/i);
  assert.match(html, /今晚，<em>谁<\/em>在说谎/);
  assert.match(html, /AI 全程主持/);
  assert.match(html, /创建房间/);
});

test("includes server-backed room and invite-link implementation", async () => {
  const [page, roomHook, roomApi, schema, packageJson, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/useMultiplayerRoom.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/room/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(packageJson, /"peerjs"/);
  assert.doesNotMatch(roomHook, /PeerClient|peer\.connect|turns:/);
  assert.match(roomHook, /hostedApiOrigin/);
  assert.match(roomHook, /syncIntervalMs = 1_800/);
  assert.match(roomHook, /window\.sessionStorage/);
  assert.match(roomApi, /export async function POST/);
  assert.match(roomApi, /action === "create"/);
  assert.match(roomApi, /action === "join"/);
  assert.match(roomApi, /Access-Control-Allow-Origin/);
  assert.match(schema, /sqliteTable\("rooms"/);
  assert.match(schema, /sqliteTable\(\s*"players"/);
  assert.match(schema, /sqliteTable\(\s*"messages"/);
  assert.match(roomHook, /searchParams\.set\("room", roomCode\)/);
  assert.match(page, /复制邀请链接/);
  assert.match(page, /重新连接/);
  assert.match(page, /房间状态已保存到云端/);
  assert.match(css, /\.connection-banner/);
  assert.doesNotMatch(page, /MIST-0713/);
});
