// Pruebas de seguridad: PIN de encargado, respaldos maliciosos, CSV
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const h = require('./helpers');

test.beforeEach(async ({ page }) => {
  await h.abrirApp(page);
});

test('el PIN se guarda cifrado y rechaza PIN corto', async ({ page }) => {
  await h.abrirAjustes(page);
  await page.fill('#set-pin', '12');
  await page.click('#save-settings');
  await expect(h.toast(page)).toContainText('entre 4 y 8');
  await page.fill('#set-pin', '1234');
  await page.click('#save-settings');
  const db = await h.leerDB(page);
  expect(db.settings.pinHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(db)).not.toContain('"1234"');
});

const accionesProtegidas = [
  ['anular venta', async page => {
    await h.elegirMostrador(page); await h.agregarProducto(page, 1); await h.cobrar(page); await page.click('#cancel-modal');
    await h.irA(page, 'ventas'); await page.click('[data-annulsale]');
  }],
  ['ingresar mercadería', async page => { await h.irA(page, 'stock'); await page.click('[data-restock="1"]'); }],
  ['ajustar stock', async page => { await h.irA(page, 'stock'); await page.click('[data-adjust="1"]'); }],
  ['editar producto', async page => { await h.irA(page, 'stock'); await page.click('[data-editprod="1"]'); }],
  ['movimiento de efectivo', async page => { await h.irA(page, 'ventas'); await page.click('#add-cash-mov'); }],
  ['abrir ajustes', async page => { await h.abrirAjustes(page); }],
];

for (const [nombre, accion] of accionesProtegidas) {
  test(`con PIN activo, "${nombre}" pide autorización`, async ({ page }) => {
    await h.definirPin(page, '4821');
    await accion(page);
    await expect(page.locator('#pin-input')).toBeVisible();
  });
}

test('PIN incorrecto no autoriza y el correcto sí', async ({ page }) => {
  await h.definirPin(page, '4821');
  await h.irA(page, 'stock');
  await page.click('[data-adjust="1"]');
  await h.ingresarPin(page, '0000');
  await expect(h.toast(page)).toContainText('PIN incorrecto');
  await expect(page.locator('#stock-qty')).toHaveCount(0);
  await h.ingresarPin(page, '4821');
  await expect(page.locator('#stock-qty')).toBeVisible();
});

test('tres intentos fallidos bloquean el PIN', async ({ page }) => {
  await h.definirPin(page, '4821');
  await h.irA(page, 'stock');
  await page.click('[data-adjust="1"]');
  for (let i = 0; i < 3; i++) await h.ingresarPin(page, '0000');
  await expect(h.toast(page)).toContainText('Bloqueado');
  await h.ingresarPin(page, '4821');
  await expect(page.locator('#stock-qty')).toHaveCount(0);
});

test('un respaldo malicioso no ejecuta código', async ({ page }) => {
  const evil = {
    products: [{ id: '"><img src=x onerror="window.pwned=1">', name: '<b>x</b>', category: 'Café',
      price: '1"><img src=x onerror="window.pwned=2">', stock: '5', min: 1, color: 'red;background:url(//evil)' }],
    tables: [{ id: 1, name: 'M1', items: [{ id: '1"><svg onload=window.pwned=3>', name: 'a', price: 1, qty: '2"><svg onload=window.pwned=4>' }] }],
    sales: [],
  };
  const file = path.join(os.tmpdir(), `respaldo-malicioso-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(evil));
  await h.abrirAjustes(page);
  await page.setInputFiles('#backup-import', file);
  await expect(page.locator('#modalbg')).not.toHaveClass(/on/);
  for (const s of ['inicio', 'caja', 'mesas', 'stock', 'ventas']) await h.irA(page, s);
  const r = await page.evaluate(() => ({ pwned: window.pwned, imgs: document.querySelectorAll('img').length, svg: document.querySelectorAll('svg[onload]').length }));
  expect(r).toEqual({ pwned: undefined, imgs: 0, svg: 0 });
  const db = await h.leerDB(page);
  expect(db.products[0].color).toMatch(/^#/);
});

test('el CSV exportado neutraliza fórmulas de Excel', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 1);
  await page.click('#checkout');
  await page.click('[data-pay="Cuenta corriente"]');
  await page.fill('#cc-customer', '=HYPERLINK("http://evil")');
  await page.click('#confirm-checkout');
  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.click('#export-csv')]);
  const csv = fs.readFileSync(await descarga.path(), 'utf8');
  expect(csv).toContain(`"'=HYPERLINK`);
});
