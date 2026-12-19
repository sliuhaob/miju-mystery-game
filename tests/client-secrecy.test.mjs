import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

async function readTree(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const contents = await Promise.all(
    entries.map(async (entry) => {
      const target = path.join(directory, entry.name);
      return entry.isDirectory() ? readTree(target) : readFile(target, "utf8").catch(() => "");
    }),
  );
  return contents.join("\n");
}

test("GitHub Pages build contains no private story answers", async () => {
  const clientBuild = await readTree(
    fileURLToPath(new URL("../github-pages-dist", import.meta.url)),
  );
  const serverBuild = await readTree(fileURLToPath(new URL("../dist/server", import.meta.url)));
  const forbiddenClientText = [
    "你就是杀死周敬潮的人",
    "断裂的击针簧",
    "茶中的药是你放的",
    "许雾生在标准时间 22:40 射杀周敬潮",
    "陆青禾验尸补页",
    "你杀了洪铎",
    "合页上的山茶能和制片人胸针拼合",
    "红票是你寄的",
    "程岚在 20:08 用铜质奖杯杀害洪铎",
  ];

  for (const secret of forbiddenClientText) {
    assert.doesNotMatch(clientBuild, new RegExp(secret), `client leaked: ${secret}`);
  }

  assert.match(serverBuild, /你就是杀死周敬潮的人/);
  assert.match(serverBuild, /断裂的击针簧/);
  assert.match(serverBuild, /你杀了洪铎/);
  assert.match(serverBuild, /许雾生在标准时间 22:40 射杀周敬潮/);
});
