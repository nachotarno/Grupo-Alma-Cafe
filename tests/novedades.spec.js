// Pruebas de: adicionales, comanda de cocina, pago dividido, cierre ciego y reportes
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.beforeEach(async ({ page }) => {
  await h.abrirApp(page);
});

test('adicionales: suman al precio y quedan como línea aparte', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 5, 1, ['Leche de almendras']); // Latte $4.900 + $600
  await h.agregarProducto(page, 5);                             // Latte solo
  await expect(page.locator('[data-product="5"] .inbag')).toHaveText('2');
  await h.desplegarPedido(page);
  await expect(page.locator('#cartrows')).toContainText('Latte (Leche de almendras)');
  await h.plegarPedido(page);
  await expect(page.locator('#checkout')).toContainText('10.400');
  await h.cobrar(page);
  const db = await h.leerDB(page);
  expect(db.sales[0].items).toHaveLength(2);
  expect(db.products.find(p => p.id === 5).stock).toBe(16);
});

test('adicionales: se editan desde el producto', async ({ page }) => {
  await h.irA(page, 'stock');
  await page.click('[data-editprod="7"]'); // Té, sin adicionales
  await page.fill('#prod-mods', 'Miel | 200\nLimón | 0');
  await page.click('#confirm-prod');
  await h.irA(page, 'caja');
  await page.click('[data-product="7"]');
  await expect(page.locator('.mod-opt')).toHaveCount(2);
  await expect(page.locator('.mod-opt').first()).toContainText('Miel');
});

test('comanda: separa por sector y envía solo lo nuevo', async ({ page }) => {
  // Mesa 03: café con leche, medialuna y agua (Barra) + tostado (Cocina)
  await h.desplegarPedido(page);
  await page.click('#kitchen-btn');
  await expect(page.locator('.ticket.kitchen')).toHaveCount(2);
  await expect(page.locator('.ticket.kitchen[data-sector="Barra"] .kline')).toHaveCount(3);
  await expect(page.locator('.ticket.kitchen[data-sector="Cocina"] .kline')).toHaveCount(1);
  await page.click('#cancel-modal');
  await h.plegarPedido(page);
  await h.agregarProducto(page, 13); // Tostado de jamón (Cocina)
  await h.desplegarPedido(page);
  await expect(page.locator('#cartrows')).toContainText('1 sin enviar');
  await page.click('#kitchen-btn');
  await expect(page.locator('.ticket.kitchen')).toHaveCount(1);
  await expect(page.locator('.ticket.kitchen')).toContainText('Tostado de jamón');
  await expect(page.locator('.ticket.kitchen')).toContainText('COCINA');
  await page.click('#cancel-modal');
  // Kiosco no lleva comanda
  await h.plegarPedido(page);
  await h.agregarProducto(page, 26);
  await h.desplegarPedido(page);
  await page.click('#kitchen-btn');
  await expect(h.toast(page)).toContainText('no llevan comanda');
  const db = await h.leerDB(page);
  const mesa = db.tables.find(t => t.id === 3);
  expect(mesa.items.every(x => x.sent === x.qty)).toBe(true);
});

test('pago dividido: exige que los montos sumen el total', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 26, 2); // 2 Chicle = $3.000
  await page.click('#checkout');
  await page.click('#split-toggle');
  await page.fill('[data-split="Efectivo"]', '2000');
  await expect(page.locator('#split-rest')).toContainText('Falta asignar');
  await page.click('#confirm-checkout');
  await expect(h.toast(page)).toContainText('tienen que sumar');
  await page.fill('[data-split="Débito / crédito"]', '1000');
  await expect(page.locator('#split-rest')).toContainText('Montos completos');
  await page.click('#confirm-checkout');
  await expect(page.locator('.ticket')).toContainText('Efectivo');
  await expect(page.locator('.ticket')).toContainText('Débito / crédito');
  const db = await h.leerDB(page);
  expect(db.sales[0].payment).toBe('Dividido');
  expect(db.sales[0].payments).toEqual([{ method: 'Efectivo', amount: 2000 }, { method: 'Débito / crédito', amount: 1000 }]);

  // El arqueo solo cuenta la parte en efectivo
  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  await page.click('#open-cashbox');
  await expect(page.locator('#modal .changebox').first()).toContainText('2.000');
});

test('pago dividido con cuenta corriente pide el cliente', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 26, 2);
  await page.click('#checkout');
  await page.click('#split-toggle');
  await page.fill('[data-split="Efectivo"]', '1000');
  await page.fill('[data-split="Cuenta corriente"]', '2000');
  await page.click('#confirm-checkout');
  await expect(h.toast(page)).toContainText('cliente');
  await page.fill('#cc-customer', 'Ana Gómez');
  await page.click('#confirm-checkout');
  const db = await h.leerDB(page);
  expect(db.sales[0].customer).toBe('Ana Gómez');
});

test('cierre ciego: no muestra lo esperado y da el resultado al cerrar', async ({ page }) => {
  await h.abrirAjustes(page);
  await page.check('#set-blind');
  await page.click('#save-settings');
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 26); // $1.500 en efectivo
  await h.cobrar(page);
  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  await expect(page.locator('#sales-summary-cards')).toContainText('Oculto');
  await page.click('#open-cashbox');
  await expect(page.locator('#modal')).not.toContainText('Efectivo esperado en cajón');
  await page.click('#new-shift');
  await expect(h.toast(page)).toContainText('Anotá el efectivo contado');
  await page.fill('#counted-cash', '1000');
  await expect(page.locator('#counted-diff')).toHaveText('');
  await page.click('#new-shift');
  await expect(page.locator('#close-result')).toContainText('Faltante');
  await expect(page.locator('#close-result')).toContainText('500');
});

test('cierre ciego: el cajero no ve el detalle sin el PIN del encargado', async ({ page }) => {
  await h.abrirAjustes(page);
  await page.check('#set-blind');
  await page.click('#save-settings');
  await h.crearUsuario(page, 'Caja', 'cajero', '5555');
  await h.entrarComo(page, 'Caja', '5555');
  await h.irA(page, 'ventas');
  await page.click('#open-cashbox');
  await page.click('#reveal-cash');
  await h.ingresarPin(page, h.ENCARGADO.pin);
  await expect(page.locator('#modal')).toContainText('Efectivo esperado en cajón');
});

test('reportes: productos más vendidos y ventas por hora', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 26, 3);
  await h.agregarProducto(page, 27);
  await h.cobrar(page);
  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  await expect(page.locator('#top-products .rep-row').first()).toContainText('Chicle');
  await expect(page.locator('#top-products .rep-row').first()).toContainText('3 u.');
  await expect(page.locator('#sales-by-hour .rep-row')).toHaveCount(1);
});
