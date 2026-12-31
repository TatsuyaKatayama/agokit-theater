import { chromium } from "playwright-core";
import { serve } from "../../backend/server.mjs";
import { mkdir, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import source from "../../samples/search-01.json" with { type: "json" };
import assert from "node:assert/strict";
const folder = await mkdtemp(join(tmpdir(), "theater-ui-"));
await cp("samples", folder, { recursive: true });
const server = await serve({ port: 0, folder });
let browser;
try {
  await mkdir("artifacts", { recursive: true });
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  const scripts = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname.startsWith("/api/shows/")) scripts.push(url.pathname);
  });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 180));
  });
  page.setDefaultTimeout(12000);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForSelector(".play");
  await page.waitForTimeout(2400);
  await page.waitForFunction(
    () => document.querySelectorAll(".actor").length === 4,
  );
  await page.screenshot({ path: "artifacts/theater.png" });
  const fit = page.getByTitle("画面にフィット");
  const expand = page.getByTitle("全画面表示");
  assert.notEqual(
    await fit.locator("svg").innerHTML(),
    await expand.locator("svg").innerHTML(),
  );
  await fit.click();
  await expand.click();
  const engineer = page.locator('.actor[data-role="engineer"] button');
  const filter = page.getByLabel("担当で絞り込み");
  await engineer.click();
  await page.waitForSelector(".sheet-body:has-text('試しながら考える')");
  await page.screenshot({ path: "artifacts/avatar-card.png" });
  await page.keyboard.press("Escape");
  await page.getByTitle("全画面を解除").click();
  assert.equal(await filter.inputValue(), "-1");
  await engineer.click();
  await page.getByRole("button", { name: "実装の履歴を見る" }).click();
  assert.equal(await filter.inputValue(), "2");
  await engineer.click();
  await page.getByRole("button", { name: "履歴の絞り込みを解除" }).click();
  assert.equal(await filter.inputValue(), "-1");
  await page.getByTitle("案件の概要").click();
  await page
    .getByRole("button", { name: "設計", exact: true })
    .and(page.locator(".cast-picker button"))
    .click();
  await page.waitForSelector(".sheet-body:has-text('利用者の小さな迷い')");
  await page.keyboard.press("Escape");
  await page.getByTitle("次のイベント").click();
  await page.locator(".events button").first().click();
  assert.match(await page.getByRole("dialog").innerText(), /event/);
  await page.keyboard.press("Escape");
  await page.locator(".director>button").click();
  await page.locator(".menu button").last().click();
  await page.waitForSelector("text=設計の席へ");
  assert.equal(await page.getByLabel("再生位置").inputValue(), "96");
  await page.getByTitle("案件の概要").click();
  await page.locator(".cast-picker button").filter({ hasText: "実装" }).click();
  await page.waitForSelector(".sheet-body:has-text('監査の直前だけ弱気')");
  const saved = page.waitForEvent("download");
  await page.getByLabel("全員の設定書を保存").click();
  const download = await saved;
  const { readFile } = await import("node:fs/promises");
  const sheets = JSON.parse(
    await readFile(await download.path(), "utf8"),
  ).characters;
  assert.equal(Object.keys(sheets).length, 4);
  assert.match(sheets.engineer.personality, /監査の直前だけ弱気/);
  await page.screenshot({ path: "artifacts/characters.png" });
  await page.keyboard.press("Escape");
  const moveTo = async (time) => {
    await page.getByLabel("再生位置").evaluate((input, t) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(input, String(t));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, time);
    await page.waitForTimeout(350);
  };
  await moveTo(102);
  await page.waitForSelector("text=エラーの特等席は入力欄の下でどう？");
  await page.screenshot({ path: "artifacts/consult.png" });
  await moveTo(37);
  await page.screenshot({ path: "artifacts/walk.png" });
  await moveTo(47);
  await page.waitForSelector('.stage[data-room="meeting"]');
  assert.equal(await page.locator(".actor").count(), 3);
  assert.equal(await page.locator('[data-role="reviewer"]').count(), 0);
  await page.screenshot({ path: "artifacts/meeting.png" });
  await moveTo(136);
  assert.equal(await page.locator(".task").count(), 2);
  assert.equal(await page.locator(".step.now small").count(), 2);
  await page.screenshot({ path: "artifacts/distribute.png" });
  await moveTo(157);
  await page.waitForSelector('[data-role="engineer"] .speech');
  await page.screenshot({ path: "artifacts/handoff.png" });
  await page.locator(".caption").click();
  const detail = await page.getByRole("dialog").innerText();
  assert.match(detail, /agokit/);
  assert.match(detail, /#111/);
  await page.keyboard.press("Escape");
  await moveTo(171);
  await page.waitForSelector(".verdict.pass");
  await page.screenshot({ path: "artifacts/review.png" });
  await moveTo(172.6);
  await page.waitForSelector('[data-effect="petals"][data-motion="jump"]');
  await page.screenshot({ path: "artifacts/celebrate.png" });
  await moveTo(29);
  await page.waitForSelector('[data-effect="bulb"]');
  await page.screenshot({ path: "artifacts/bulb.png" });
  await moveTo(194);
  await page.waitForSelector('.stage[data-room="retrospective"] .notes');
  assert.equal(await page.locator(".actor").count(), 4);
  await page.screenshot({ path: "artifacts/retro.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: "artifacts/retro-mobile.png" });
  await engineer.click();
  await page.waitForSelector(".sheet-body:has-text('監査の直前だけ弱気')");
  await page.screenshot({ path: "artifacts/avatar-mobile.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await moveTo(218);
  await page.waitForSelector('[data-role="owner"]');
  assert.equal(await page.locator(".actor").count(), 2);
  await page.screenshot({ path: "artifacts/owner.png" });
  await moveTo(17);
  await page.waitForSelector('.stage[data-room="office"]');
  await page.screenshot({ path: "artifacts/visit.png" });
  const beforePlayback = scripts.length;
  await page.getByLabel("再生速度").selectOption("5");
  await page.getByTitle("最初から").click();
  await page.locator(".play").click();
  await page.waitForTimeout(800);
  await page.locator(".play").click();
  assert.ok(Number(await page.getByLabel("再生位置").inputValue()) >= 2);
  await moveTo(210);
  await page.getByLabel("再生速度").selectOption("60");
  await page.locator(".play").click();
  await page.waitForFunction(
    () => document.querySelector("input[type=range]").value === "220",
  );
  await page.getByTitle("再生", { exact: true }).click();
  await page.waitForFunction(
    () => Number(document.querySelector("input[type=range]").value) < 150,
  );
  await page.getByTitle("一時停止").click();
  assert.equal(scripts.length, beforePlayback);
  await page.locator(".project>button").click();
  await page.getByLabel("案件の状態").selectOption("live");
  await page.waitForSelector("text=該当する案件がありません");
  await page.getByLabel("案件の状態").selectOption("past");
  await page.getByLabel("案件を検索").fill("#97");
  assert.equal(await page.locator(".menu button").count(), 1);
  await page.locator(".menu button").click();
  await page.waitForSelector(".project>button:has-text('検索機能の改善')");
  await page.waitForSelector("text=設計の席へ");
  await moveTo(6);
  await page.waitForSelector("text=検索をもっと速くしましょう。");
  await moveTo(50);
  await page.waitForSelector('[data-effect="cloud"]');
  await page.waitForSelector('[data-effect="volcano"]');
  await page.screenshot({ path: "artifacts/weather.png" });
  await moveTo(56);
  await page.waitForSelector(".intertitle:has-text('約5分後')");
  await page.locator(".intertitle button").click();
  assert.equal(await page.getByLabel("再生位置").inputValue(), "58");
  await moveTo(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(650);
  await page.screenshot({ path: "artifacts/mobile.png" });
  await page.locator('.actor[data-role="reviewer"] button').click();
  assert.equal(await filter.inputValue(), "3");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await filter.selectOption("-1");
  await page.getByTitle("案件の概要").click();
  assert.equal(await page.locator(".characters").count(), 0);
  await page.keyboard.press("Escape");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  async function emit(revision, live = true) {
    const id = "stream-" + revision;
    const entry = {
      ...source,
      id,
      project: "stream",
      job: 301,
      title: "ライブ試験",
      revision,
      live,
    };
    entry.scenes = entry.scenes.slice(0, revision + 1);
    await writeFile(join(folder, id + ".json"), JSON.stringify(entry));
  }
  const beforeUpdate = scripts.length;
  await emit(1);
  await page.locator(".project>button").click();
  await page.getByLabel("案件の状態").selectOption("live");
  await page.waitForSelector(".menu button");
  assert.equal(scripts.length, beforeUpdate);
  await page.screenshot({ path: "artifacts/project-mobile.png" });
  await page.locator(".menu button").filter({ hasText: "ライブ試験" }).click();
  await page.waitForSelector(".mode .live");
  await emit(2);
  await page.waitForSelector("text=同じ名前も試してみます。");
  await page.getByTitle("前のイベント").click();
  await emit(3);
  await page.waitForTimeout(1900);
  assert.equal(await page.getByLabel("再生位置").inputValue(), "13");
  await page.locator(".toLive").click();
  await page.waitForSelector("text=試験の記録を確認しました。");
  await page.waitForSelector(".verdict.revise");
  await page.screenshot({ path: "artifacts/revise-mobile.png" });
  await page.locator(".director>button").click();
  await page.locator(".menu button").filter({ hasText: "v1" }).click();
  await page.waitForSelector(".mode span:not(.live)");
  await page.waitForFunction(
    () => document.querySelector("input[type=range]").value === "21",
  );
  assert.equal(await page.getByLabel("再生位置").inputValue(), "21");
  await moveTo(17);
  await page.waitForSelector("text=完全一致を優先しましょう。");
  await emit(4, false);
  await page.locator(".project>button").click();
  await page.getByLabel("案件の状態").selectOption("past");
  await page.locator(".menu button").filter({ hasText: "ライブ試験" }).click();
  await page.waitForSelector(".director b:has-text('v4')");
  assert.equal(await page.locator(".toLive").count(), 0);
  assert.equal(scripts.at(-1), "/api/shows/stream-4");
  assert.deepEqual(errors, []);
  console.log(
    "WebGL, seeking, evidence, direction, speed, cases, mobile layout OK",
  );
} finally {
  await browser?.close();
  server.close();
  await rm(folder, { recursive: true, force: true });
}
