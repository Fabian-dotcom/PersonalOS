export default async function run(page, ui) {
  const errors = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("CONSOLE: " + m.text());
  });
  await page.goto("http://localhost:5174", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  const apiBase = await page.evaluate(async () => {
    try {
      const r = await fetch("http://localhost:8031/registry");
      return "registry direkt: " + r.status;
    } catch (e) {
      return "registry direkt FEHLER: " + e.message;
    }
  });
  const text = await page.evaluate(() => document.body.innerText.slice(0, 300));
  const kpis = await page.evaluate(
    () => document.querySelectorAll(".kpi").length,
  );
  const navTabs = await page.evaluate(() =>
    [...document.querySelectorAll("nav button")].map((b) => b.textContent),
  );
  const failed = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((r) => r.responseStatus >= 400)
      .map((r) => `${r.responseStatus} ${r.name}`),
  );
  return { kpis, navTabs, text, apiBase, failed, errors };
}
