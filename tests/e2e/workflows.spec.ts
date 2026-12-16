import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { todayJakarta } from "../../lib/format";

const origin = "http://127.0.0.1:3101";
const pin = process.env.TEPOKMANIA_TEST_PIN!;
const playerName = "Pemain Browser";
const date = todayJakarta();

const publicPages = [
  ["/", "Kas Tepokmania"], ["/riwayat", "Riwayat mabar"], ["/saldo", "Saldo pemain"], ["/tunggakan", "Tunggakan pemain"],
] as const;
const protectedPages = [
  ["/patungan", "Catat patungan mabar"], ["/deposit", "Top-up deposit"], ["/pengeluaran", "Pembelian kok"],
] as const;

async function fits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function unlock(page: Page) {
  await expect(page.getByRole("dialog", { name: "Masukkan PIN admin" })).toBeVisible();
  await page.getByLabel("PIN admin", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Buka akses", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Masukkan PIN admin" })).toBeHidden();
}

async function confirm(page: Page, title: string) {
  const dialog = page.getByRole("alertdialog", { name: title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(dialog).toBeHidden();
}

test("public and locked pages fit mobile, tablet, and desktop widths", async ({ page }) => {
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const [path, title] of [...publicPages, ...protectedPages]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: title, includeHidden: true })).toBeVisible();
      await fits(page);
      if (protectedPages.some(([href]) => href === path)) {
        await expect(page.getByRole("dialog", { name: "Masukkan PIN admin" })).toBeVisible();
      } else {
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
    }
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Arus kas", exact: true }).getByText("Belum ada transaksi kas")).toBeVisible();
  const mobile = page.getByRole("navigation", { name: "Navigasi seluler" });
  await expect(mobile).toBeVisible();
  await mobile.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog", { name: "Menu klub" }).getByRole("link", { name: "Tunggakan" }).click();
  await expect(page).toHaveURL("/tunggakan");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("navigation", { name: "Navigasi utama" })).toBeVisible();
});

test("direct writes reject absent, forged and expired grants and cross-origin requests", async ({ request }) => {
  for (const api of ["/api/patungan", "/api/deposit", "/api/pengeluaran"]) {
    const unauthorized = await request.post(api, { data: {}, headers: { Origin: origin } });
    expect(unauthorized.status()).toBe(401);
    const forged = await request.post(api, { data: {}, headers: { Origin: origin, Cookie: "tepokmania-admin=invalid" } });
    expect(forged.status()).toBe(401);
  }
  const payload = Buffer.from(JSON.stringify({ purpose: "tepokmania-admin", exp: Math.floor(Date.now() / 1000) - 1 })).toString("base64url");
  const signature = createHmac("sha256", Buffer.from(process.env.ADMIN_COOKIE_SECRET!, "hex")).update(payload).digest("base64url");
  expect((await request.post("/api/deposit", { data: {}, headers: { Origin: origin, Cookie: `tepokmania-admin=${payload}.${signature}` } })).status()).toBe(401);
  expect((await request.post("/api/admin/pin", { data: { pin }, headers: { Origin: "https://example.com" } })).status()).toBe(403);
  expect((await request.post("/api/admin/lock")).status()).toBe(403);
});

test("mobile workflows save and reconcile the required fixture, then export real arrears", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/deposit");
  await unlock(page);
  await expect.poll(async () => (await context.cookies())[0]).toMatchObject({
    name: "tepokmania-admin", path: "/", httpOnly: true, sameSite: "Strict",
  });

  await page.getByText("Tambah pemain baru", { exact: true }).click();
  await page.getByLabel("Nama pemain baru").fill(playerName);
  await page.getByLabel("Tanggal top-up").fill(date);
  await page.getByLabel("Nominal deposit").fill("100000");
  await page.route("**/api/deposit", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort();
  }, { times: 1 });
  await page.getByRole("button", { name: "Tinjau deposit" }).click();
  const depositDialog = page.getByRole("alertdialog", { name: "Konfirmasi deposit" });
  await depositDialog.getByRole("button", { name: "Simpan transaksi" }).click();
  const replayResponse = page.waitForResponse((response) => response.url().endsWith("/api/deposit") && response.status() === 200);
  await depositDialog.getByRole("button", { name: "Coba simpan lagi" }).click();
  expect((await replayResponse).status()).toBe(200);
  await expect(depositDialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Deposit berhasil dicatat." })).toBeVisible();

  await page.goto("/patungan");
  await page.getByRole("searchbox", { name: "Cari nama pemain" }).fill("browser");
  await page.getByRole("checkbox", { name: new RegExp(playerName) }).check();
  const add = page.getByRole("button", { name: `Tambah kok ${playerName}` });
  await add.click();
  await add.click();
  await expect(page.getByText("1 pemain · 3 kok", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tinjau sesi mabar" }).click();
  await confirm(page, "Konfirmasi sesi mabar");
  await expect(page.getByRole("status").filter({ hasText: "Sesi mabar berhasil dicatat." })).toBeVisible();

  await page.getByText("Cash / Transfer", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Cash / Transfer" })).toBeChecked();
  await expect(page.getByText("Pilih Cash / Transfer jika pembayaran semua pemain sudah diterima.")).toBeVisible();
  await add.click();
  await add.click();
  await page.getByRole("button", { name: "Tinjau sesi mabar" }).click();
  await confirm(page, "Konfirmasi sesi mabar");
  await expect(page.getByRole("status").filter({ hasText: "Sesi mabar berhasil dicatat." })).toBeVisible();

  await page.goto("/pengeluaran");
  await page.getByLabel("Keterangan").fill("Pembelian kok browser");
  await page.getByLabel("Nominal pengeluaran").fill("90000");
  await page.getByRole("button", { name: "Tinjau pengeluaran" }).click();
  await confirm(page, "Konfirmasi pengeluaran");
  await expect(page.getByRole("status").filter({ hasText: "Pengeluaran berhasil dicatat." })).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("Rp 19.000", { exact: true })).toBeVisible();
  const cashFlow = page.getByRole("region", { name: "Arus kas", exact: true });
  const cashTable = cashFlow.getByRole("table", { name: "Transaksi kas" });
  const cashRows = cashTable.locator("tbody").getByRole("row");
  await expect(cashTable.getByRole("columnheader")).toHaveText(["Tanggal", "Keterangan", "Nominal"]);
  await expect(cashRows).toHaveCount(3);
  await expect(cashRows.filter({ hasText: "Pembelian kok" })).toContainText("−Rp 90.000");
  await expect(cashRows.filter({ hasText: "Pembayaran mabar" })).toContainText("+Rp 9.000");
  await expect(cashRows.filter({ hasText: `Top-up deposit · ${playerName}` })).toContainText("+Rp 100.000");
  await expect(cashFlow).not.toContainText("Pembelian kok browser");

  const longName = `Pemain${"Panjang".repeat(10)}`;
  const headers = { Origin: origin };
  const newDeposit = await page.request.post("/api/deposit", {
    headers, data: { key: randomUUID(), date, amount: "100000000", player: { kind: "new", name: longName } },
  });
  expect(newDeposit.status()).toBe(201);
  for (const category of ["OPERASIONAL", "OTHER"]) {
    const response = await page.request.post("/api/pengeluaran", {
      headers, data: { key: randomUUID(), date: category === "OTHER" ? "2000-01-01" : date, amount: "1000", category, description: "Biaya uji" },
    });
    expect(response.status()).toBe(201);
  }

  await page.goto("/");
  await expect(cashRows).toHaveCount(5);
  await expect(cashRows.filter({ hasText: longName })).toContainText("+Rp 100.000.000");
  await expect(cashRows.filter({ hasText: "Operasional" })).toContainText("−Rp 1.000");
  await expect(cashFlow.getByRole("button", { name: "Halaman sebelumnya" })).toBeDisabled();
  await cashFlow.getByRole("link", { name: "Halaman berikutnya" }).click();
  await expect(page).toHaveURL("/?halaman=2#arus-kas");
  await expect(cashRows).toHaveCount(1);
  await expect(cashRows.first()).toContainText("Pengeluaran lainnya");
  await expect(cashRows.first().getByRole("cell", { name: "1 Jan 2000" }).locator("time")).toHaveAttribute("datetime", "2000-01-01");
  await expect(cashFlow.getByRole("button", { name: "Halaman berikutnya" })).toBeDisabled();
  await cashFlow.getByRole("link", { name: "Halaman sebelumnya" }).click();
  await expect(page).toHaveURL("/#arus-kas");
  await expect(cashRows).toHaveCount(5);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    await expect(cashRows.filter({ hasText: longName })).toBeVisible();
    await expect.poll(() => cashTable.evaluate((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth)).toBe(0);
    await fits(page);
  }
  await page.goto("/?halaman=999999");
  await expect(page).toHaveURL("/#arus-kas");
  await page.goto("/?halaman=0");
  await expect(page).toHaveURL("/#arus-kas");
  await page.setViewportSize({ width: 360, height: 780 });

  await page.goto("/riwayat");
  await page.getByLabel("Tanggal mabar").fill(date);
  await page.getByRole("button", { name: "Tampilkan" }).click();
  await expect(page.getByText("Rp 22.500", { exact: true })).toBeVisible();
  await expect(page.getByText("Kas Rp 9.000", { exact: true })).toBeVisible();

  await page.goto("/saldo");
  await page.getByRole("searchbox", { name: "Nama pemain" }).fill("browser");
  await page.getByRole("button", { name: "Cari", exact: true }).click();
  await page.getByRole("link", { name: /Pemain Browser/ }).click();
  await expect(page.locator("#riwayat-pemain").getByText("Rp 86.500", { exact: true })).toBeVisible();

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    for (const [path, title] of protectedPages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await fits(page);
    }
  }

  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/patungan");
  for (let count = 0; count < 20; count++) await add.click();
  await page.getByRole("button", { name: "Tinjau sesi mabar" }).click();
  await confirm(page, "Konfirmasi sesi mabar");
  await expect(page.getByRole("status").filter({ hasText: "Sesi mabar berhasil dicatat." })).toBeVisible();

  await page.goto("/tunggakan");
  await expect(page.getByRole("link", { name: /Pemain Browser.*Rp 3.500/ })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh PNG" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(`tunggakan-tepokmania-${date}.png`);
  const png = await readFile((await download.path())!);
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1950);
  expect(png.readUInt32BE(20) % 3).toBe(0);

  await page.goto("/deposit");
  await page.getByRole("button", { name: "Nama pemain" }).click();
  await page.getByRole("combobox", { name: "Cari nama pemain" }).fill("browser");
  await page.getByRole("option", { name: playerName }).click();
  await page.getByLabel("Nominal deposit").fill("3500");
  await page.getByRole("button", { name: "Tinjau deposit" }).click();
  await confirm(page, "Konfirmasi deposit");
  await page.goto("/tunggakan");
  await expect(page.getByRole("heading", { name: "Tidak ada tunggakan" })).toBeVisible();

  await page.getByRole("button", { name: "Kunci akses" }).click();
  await expect.poll(async () => (await context.cookies()).some((cookie) => cookie.name === "tepokmania-admin")).toBe(false);
  await page.goto("/deposit");
  await expect(page.getByRole("dialog", { name: "Masukkan PIN admin" })).toBeVisible();
  const bypass = await page.request.post("/api/deposit", { headers: { Origin: origin }, data: {} });
  expect(bypass.status()).toBe(401);
});

test("PIN rate limit is shared across requests and ignores spoofed forwarding headers", async ({ request }) => {
  expect((await request.post("/api/admin/pin", { data: { pin: Number(pin) }, headers: { Origin: origin } })).status()).toBe(422);
  const wrong = `${pin.slice(0, 3)}${(Number(pin[3]) + 1) % 10}`;
  for (let i = 0; i < 4; i++) {
    const result = await request.post("/api/admin/pin", { data: { pin: wrong }, headers: { Origin: origin, "x-forwarded-for": `192.0.2.${i + 1}` } });
    expect(result.status()).toBe(401);
  }
  const blocked = await request.post("/api/admin/pin", {
    data: { pin }, headers: { Origin: origin, "x-forwarded-for": "192.0.2.99", "x-vercel-forwarded-for": "192.0.2.100", "x-test": randomUUID() },
  });
  expect(blocked.status()).toBe(429);
  expect(Number(blocked.headers()["retry-after"])).toBeGreaterThan(0);
});
