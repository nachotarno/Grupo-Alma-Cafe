// Pruebas de diseño y accesibilidad
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const h = require('./helpers');

const secciones = ['inicio', 'caja', 'mesas', 'stock', 'ventas'];

test.beforeEach(async ({ page }) => {
  await h.abrirApp(page);
});

for (const s of secciones) {
  test(`sección "${s}": sin desborde horizontal y captura`, async ({ page }, info) => {
    await h.irA(page, s);
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desborde, 'La página no debe tener scroll horizontal').toBeLessThanOrEqual(1);
    await info.attach(`${s}-${info.project.name}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
}

test('el nombre del local no se superpone con el título', async ({ page }) => {
  await h.abrirAjustes(page);
  await page.fill('#set-name', 'Panadería La Esquina');
  await page.click('#save-settings');
  const ok = await page.evaluate(() => {
    if (innerWidth <= 760) return true;
    const a = document.querySelector('.brand').getBoundingClientRect();
    const t = document.querySelector('.top h1').getBoundingClientRect();
    return a.right <= t.left;
  });
  expect(ok).toBe(true);
});

test('el encabezado queda fijo al desplazar (computadora)', async ({ page }) => {
  test.skip(page.viewportSize().width <= 760, 'En celular el título se desplaza con la página');
  await h.irA(page, 'stock');
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(200);
  const top = await page.locator('.top h1').boundingBox();
  expect(top.y).toBeLessThan(80);
});

test('los botones principales tienen tamaño táctil suficiente (celular)', async ({ page }) => {
  test.skip(page.viewportSize().width > 760, 'Solo aplica en celular');
  for (const sel of ['#checkout', '#cart-toggle', '[data-product="1"]', '#menu-toggle']) {
    const box = await page.locator(sel).boundingBox();
    expect(box.height, `${sel} debe medir al menos 40 px de alto`).toBeGreaterThanOrEqual(40);
  }
});

for (const s of secciones) {
  test(`accesibilidad (axe) en "${s}": sin problemas críticos`, async ({ page }, info) => {
    await h.irA(page, s);
    const res = await new AxeBuilder({ page }).analyze();
    const criticos = res.violations.filter(v => v.impact === 'critical');
    const otros = res.violations.filter(v => v.impact !== 'critical');
    if (otros.length) {
      await info.attach(`axe-avisos-${s}.json`, { body: JSON.stringify(otros.map(v => ({ id: v.id, impacto: v.impact, descripcion: v.help, elementos: v.nodes.length })), null, 2), contentType: 'application/json' });
    }
    expect(criticos.map(v => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
