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

test("includes real-time room and invite-link implementation", async () => {
  const [page, roomHook, packageJson, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/useMultiplayerRoom.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(packageJson, /"peerjs":\s*"1\.5\.5"/);
  assert.match(roomHook, /new PeerClient/);
  assert.match(roomHook, /peer\.connect/);
  assert.match(roomHook, /type:\s*"sync"/);
  assert.match(roomHook, /type:\s*"ready"/);
  assert.match(roomHook, /turns:openrelay\.metered\.ca:443/);
  assert.match(roomHook, /connectionTimeoutMs = 15_000/);
  assert.match(roomHook, /searchParams\.set\("room", roomCode\)/);
  assert.match(page, /复制邀请链接/);
  assert.match(page, /重新连接/);
  assert.match(page, /房主需保持页面打开/);
  assert.match(css, /\.connection-banner/);
  assert.doesNotMatch(page, /MIST-0713/);
});
