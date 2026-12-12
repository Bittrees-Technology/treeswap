#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";
import "../tests/register-cloudflare-loader.mjs";

// Exercise the built worker and its actual client chunks without listening on
// a socket or allowing browser traffic to analytics, wallets or public hosts.
const origin = "http://localhost";
const assets = resolve("dist/client") + sep;
const types = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2" };

async function check() {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const { default: worker } = await import("../dist/server/index.js");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(15000);
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
      if (url.pathname === "/") {
        const response = await worker.fetch(new Request(url, { headers: { accept: "text/html" } }),
          { ASSETS: { fetch: () => new Response(null, { status: 404 }) } },
          { waitUntil() {}, passThroughOnException() {} });
        return route.fulfill({ status: response.status, contentType: "text/html", body: await response.text() });
      }
      const path = resolve(assets, "." + url.pathname);
      const contentType = types[extname(path)];
      if (!path.startsWith(assets) || !contentType) return route.abort();
      const body = await readFile(path).catch(() => null);
      return body ? route.fulfill({ contentType, body }) : route.abort();
    });
    const control = name => page.locator('[data-insights="' + name + '"]');
    for (const tab of ["pay-invoice", "receive-bit"]) {
      await page.goto(origin);
      await control(tab).click();
      await control("use-demo").click();
      await page.getByText(/Simulation only. No BIT/).waitFor();
      await page.locator(".quote-drawer summary").click();
      const offers = page.locator(".offer-row");
      assert.ok(await offers.count() >= 2);
      await offers.nth(1).click();
      await page.locator(".offer-row.selected").getByText(/Arbor Nine|Canopy Labs/).waitFor();
      for (const cancelAt of [1, 2, 0]) {
        await page.locator(".swap-view > .primary-action").click();
        await page.getByText("Reserve this quote.", { exact: true }).waitFor();
        if (cancelAt !== 1) {
          await control("review-exact-invoice").click();
          await page.getByText("Authorize the exact invoice.", { exact: true }).waitFor();
        }
        if (cancelAt) await control("close-simulation").click();
        else {
          await control("simulate-final-confirmation").click();
          await page.getByText("Invoice settled.", { exact: true }).waitFor();
          await control("done").click();
        }
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
    }
    const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    assert.match(sourceCommit, /^[0-9a-f]{40}$/);
    console.log(JSON.stringify({ sourceCommit, simulationOnly: true, directionsPassed: 2, cancellationsPassed: 4 }));
  } finally {
    await browser.close();
  }
}

check().catch(() => {
  console.error("Simulation UI validation failed. Check the local build, Playwright and Chromium.");
  process.exitCode = 1;
});
