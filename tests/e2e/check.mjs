import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 920 } });
page.on("pageerror", (err) => console.log(err.stack?.slice(0, 650)));
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type()))
    console.log(m.text().slice(0, 220));
});
await page.goto("http://localhost:5173");
await page.waitForTimeout(750);
await page.screenshot({ path: "/tmp/ink.png" });
console.log((await page.locator("body").innerText()).slice(0, 260));
await browser.close();
