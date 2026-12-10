import { expect, test } from "@playwright/test";

const pin = process.env.TEPOKMANIA_TEST_PIN!;

test("installs the application shell and uses only the static offline fallback", async ({ page, context, request }) => {
  const home = await page.goto("/");
  expect(home?.headers()["content-security-policy"]).toMatch(/script-src [^;]*'nonce-[^']+'[^;]*'strict-dynamic'/);
  expect(home?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { level: 1, name: "Kas Tepokmania" })).toBeVisible();
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ start_url: "/", display: "standalone", lang: "id" });
  expect(manifest.icons).toEqual(expect.arrayContaining([expect.objectContaining({ purpose: "maskable", sizes: "512x512" })]));
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBe(true);
    const bytes = await response.body();
    const dimension = Number(icon.sizes.split("x")[0]);
    expect(bytes.readUInt32BE(16)).toBe(dimension);
    expect(bytes.readUInt32BE(20)).toBe(dimension);
  }

  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cdp = await context.newCDPSession(page);
  const eligibility = await cdp.send("Page.getInstallabilityErrors");
  expect(eligibility.installabilityErrors).toEqual([]);
  await expect.poll(() => page.evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)))).flat();
  })).toEqual(["/pwa/offline.html"]);

  await page.goto("/deposit");
  const dialog = page.getByRole("dialog", { name: "Masukkan PIN admin" });
  await expect(dialog).toBeVisible();
  await context.setOffline(true);
  await expect(dialog.getByRole("button", { name: "Sedang offline" })).toBeDisabled();
  await context.setOffline(false);
  await dialog.getByLabel("PIN admin").fill(pin);
  await dialog.getByRole("button", { name: "Buka akses" }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByText("Tambah pemain baru", { exact: true }).click();
  await page.getByLabel("Nama pemain baru").fill("Pemain Offline Uji");
  await page.getByLabel("Nominal deposit").fill("100000");
  await page.getByRole("button", { name: "Tinjau deposit" }).click();
  const review = page.getByRole("alertdialog", { name: "Konfirmasi deposit" });
  await expect(review).toBeVisible();

  let submits = 0;
  page.on("request", (req) => { if (req.method() === "POST" && req.url().endsWith("/api/deposit")) submits++; });
  await context.setOffline(true);
  await expect(review.getByRole("button", { name: "Sedang offline" })).toBeDisabled();
  await context.setOffline(false);
  await expect(review.getByRole("button", { name: "Simpan transaksi" })).toBeEnabled();
  expect(submits).toBe(0);

  await context.setOffline(true);
  await page.goto("/saldo");
  await expect(page.getByRole("heading", { name: "Sedang offline" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saldo pemain" })).toHaveCount(0);
  await context.setOffline(false);
  await page.getByRole("link", { name: "Buka beranda" }).click();
  await expect(page.getByRole("heading", { name: "Kas Tepokmania" })).toBeVisible();
  expect(submits).toBe(0);
});
