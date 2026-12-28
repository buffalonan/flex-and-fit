const { test, expect, _android } = require("@playwright/test");

const PKG = "io.github.buffalonan.flexandfit";

test("the app opens, has no server set until you type one, and saves a session on the phone", async () => {
  const [device] = await _android.devices();
  expect(device, "no emulator found by adb").toBeTruthy();
  try {
    // A freshly booted emulator can still have its screen off or locked; then the WebView has no size and
    // nothing in it counts as visible. Wake and unlock it, and bring the app to the front.
    const mostrar = async () => {
      await device.shell("input keyevent KEYCODE_WAKEUP");
      await device.shell("wm dismiss-keyguard");
      await device.shell(`am start -W -n ${PKG}/.MainActivity`);
    };
    await mostrar();
    // Debug builds let Playwright drive the app's WebView like a browser tab.
    const page = await (await device.webView({ pkg: PKG }, { timeout: 60_000 })).page();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Android may still be starting after "boot completed" and cover or lock the app again, so doing it once isn't enough.
    await expect(async () => {
      if (await page.evaluate(() => window.innerWidth) > 0) return;
      await mostrar();
      const foco = String(await device.shell("dumpsys window | grep -E 'mCurrentFocus|mDreamingLockscreen'")).trim();
      expect(await page.evaluate(() => window.innerWidth), `the WebView has no size (screen off?)\n${foco}`).toBeGreaterThan(0);
    }).toPass({ timeout: 60_000, intervals: [1000, 2000, 5000] });
    await expect(page.locator("#entrenos")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#listaFuerza .wcard")).toHaveCount(5);
    await expect(page.locator("#listaPlantillas .wcard")).toHaveCount(3);
    expect(await page.evaluate(() => window.Capacitor.isNativePlatform())).toBe(true);
    // Native HTTP lets the app reach the Mac's plain-http server from the app's https origin.
    expect(await page.evaluate(() => window.Capacitor.isPluginAvailable("CapacitorHttp"))).toBe(true);
    // The updater answers with the installed version (a debug build: versionCode 1, never offered an update on its own).
    expect(await page.evaluate(() => window.Capacitor.registerPlugin("Actualizar").version())).toMatchObject({ codigo: 1, depuracion: true });

    const notas = `emulador-${Date.now()}`;
    await page.click('.tabs button[data-tab="historial"]');
    await page.click("#nuevaBox summary");
    await page.fill('#nueva textarea[name="notas"]', notas);
    await page.click('#nueva button[type="submit"]');
    await expect(page.locator("#nuevaOk")).toBeVisible();
    // A fresh install has no server address (it's typed in Perfil), so the session stays on the phone.
    await expect(page.locator("#syncPill")).toHaveText("Solo en este dispositivo");
    expect(await page.inputValue("#servidor")).toBe("");
    await expect(page.locator("#lista")).toContainText(notas);
    // The stretching player opens on the phone.
    await page.click('.tabs button[data-tab="entrenos"]');
    await page.click('#hoyCard .wcard');
    await page.click("#detEmpezar");
    await expect(page.locator("#reproductor")).toBeVisible();
    await page.click("#repSalir");
    await page.click("#salirDescartar");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  } finally {
    await device.close();
  }
});
