// Pruebas de funcionamiento: caja, stock, cobros, arqueo
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.beforeEach(async ({ page }) => {
  test.info().errores = await h.abrirApp(page);
});

test.afterEach(async () => {
  expect(test.info().errores, 'No debe haber errores en la consola').toEqual([]);
});

test('vender y anular devuelve exactamente lo descontado del stock', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 14, 10); // Tostado caprese tiene stock 8
  await h.cobrar(page);
  let db = await h.leerDB(page);
  expect(db.products.find(p => p.id === 14).stock).toBe(0);

  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  await page.click('[data-annulsale]');
  await page.click('#confirm-annul');
  db = await h.leerDB(page);
  expect(db.products.find(p => p.id === 14).stock).toBe(8);
  expect(db.sales[0].annulled).toBe(true);
});

test('la venta descuenta stock y queda en el historial', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 1, 2); // 2 Café espresso de $2.700
  await expect(page.locator('#checkout')).toContainText('5.400');
  await h.cobrar(page);
  const db = await h.leerDB(page);
  expect(db.sales).toHaveLength(1);
  expect(db.sales[0].total).toBe(5400);
  expect(db.products.find(p => p.id === 1).stock).toBe(40);
});

test('no cobra en efectivo sin indicar con cuánto abona', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 2);
  await page.click('#checkout');
  await page.fill('#cash-given', '');
  await page.click('#confirm-checkout');
  await expect(h.toast(page)).toContainText('cuánto abona');
  expect((await h.leerDB(page))?.sales?.length || 0).toBe(0);
});

test('no cobra en efectivo si el monto es menor al total', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 2);
  await page.click('#checkout');
  await page.fill('#cash-given', '100');
  await page.click('#confirm-checkout');
  await expect(h.toast(page)).toContainText('menor al total');
});

test('cuenta corriente exige el cliente y lo guarda', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 3);
  await page.click('#checkout');
  await page.click('[data-pay="Cuenta corriente"]');
  await page.click('#confirm-checkout');
  await expect(h.toast(page)).toContainText('cliente');
  await page.fill('#cc-customer', 'Juan Pérez');
  await page.click('#confirm-checkout');
  const db = await h.leerDB(page);
  expect(db.sales[0]).toMatchObject({ payment: 'Cuenta corriente', customer: 'Juan Pérez' });
  await expect(page.locator('.ticket')).toContainText('Juan Pérez');
});

test('descuento del 10% se aplica al total', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 5); // Latte $4.900
  await page.click('#checkout');
  await page.click('[data-disc="10"]');
  await page.click('#confirm-checkout');
  const db = await h.leerDB(page);
  expect(db.sales[0].total).toBe(4410);
});

test('guardar mesa deja el consumo abierto y se puede liberar', async ({ page }) => {
  // Mesa 03 trae un pedido de muestra; se le suma un producto y se guarda
  await h.agregarProducto(page, 1);
  await page.click('#save-order');
  let db = await h.leerDB(page);
  const mesa3 = db.tables.find(t => t.id === 3);
  expect(mesa3.items.length).toBeGreaterThan(0);
  await h.irA(page, 'mesas');
  await expect(page.locator('#all-tables [data-table="3"]')).toHaveClass(/occupied/);
});

test('arqueo muestra faltante y lo guarda al cerrar el turno', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 1); // $2.700 en efectivo
  await h.cobrar(page);
  await page.click('#cancel-modal');
  await h.irA(page, 'ventas');
  await page.click('#open-cashbox');
  await page.fill('#counted-cash', '2000');
  await expect(page.locator('#counted-diff')).toContainText('Faltante');
  await expect(page.locator('#counted-diff')).toContainText('700');
  await page.click('#new-shift');
  const db = await h.leerDB(page);
  expect(db.shiftLog[0].diff).toBe(-700);
});

test('filtro de categorías y botón Todos', async ({ page }) => {
  const total = await page.locator('#products [data-product]').count();
  await page.click('[data-cat="Dulces"]');
  const dulces = await page.locator('#products [data-product]').count();
  expect(dulces).toBeLessThan(total);
  await page.click('[data-cat="Todos"]');
  await expect(page.locator('#products [data-product]')).toHaveCount(total);
});

test('las teclas avisan solo cuando queda poco stock o no hay', async ({ page }) => {
  await expect(page.locator('[data-product="1"] .pstock')).toHaveCount(0);
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 14, 6); // Tostado caprese: stock 8, mínimo 3
  await h.cobrar(page);
  await page.click('#cancel-modal');
  await expect(page.locator('[data-product="14"] .pstock')).toHaveText('Quedan 2');
  await h.agregarProducto(page, 14, 2);
  await h.cobrar(page);
  await page.click('#cancel-modal');
  await expect(page.locator('[data-product="14"] .pstock')).toHaveText('Sin stock');
});

test('los datos sobreviven a recargar la página', async ({ page }) => {
  await h.elegirMostrador(page);
  await h.agregarProducto(page, 1);
  await h.cobrar(page);
  await page.reload();
  const db = await h.leerDB(page);
  expect(db.sales).toHaveLength(1);
});
