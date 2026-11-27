// Pruebas de: alertas en mesas, promociones, gastos y proveedores
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.beforeEach(async ({ page }) => {
  await h.abrirApp(page);
});

// Modifica los datos guardados y recarga (para simular el paso del tiempo)
async function editarDatos(page, fn) {
  await page.evaluate(([k, src]) => {
    const db = JSON.parse(localStorage.getItem(k));
    new Function('db', src)(db);
    localStorage.setItem(k, JSON.stringify(db));
  }, [h.DB_KEY, fn]);
  await page.reload();
  await expect(page.locator('#login-screen')).toBeHidden();
}

test.describe('alertas en mesas', () => {
  test('sentar clientes y alerta de "sin pedir"', async ({ page }) => {
    await h.irA(page, 'mesas');
    await page.click('[data-ftable="1"]');
    await h.desplegarPedido(page);
    await page.click('#seat-btn');
    await h.irA(page, 'mesas');
    await expect(page.locator('[data-ftable="1"]')).toHaveClass(/st-busy/);
    await expect(page.locator('[data-ftable="1"] .ft-alert')).toHaveCount(0);
    await editarDatos(page, `const t = db.tables.find(x => x.id === 1); t.seatedAt = t.openedAt = new Date(Date.now() - 20 * 60000).toISOString();`);
    await h.irA(page, 'mesas');
    await expect(page.locator('[data-ftable="1"] .ft-alert')).toContainText('Sin pedir');
  });

  test('alerta de "sin volver a pedir" y se limpia al pedir', async ({ page }) => {
    await editarDatos(page, `const t = db.tables.find(x => x.id === 3); t.lastOrderAt = new Date(Date.now() - 40 * 60000).toISOString();`);
    await h.irA(page, 'mesas');
    await expect(page.locator('[data-ftable="3"] .ft-alert')).toContainText('min sin pedir');
    await page.click('[data-ftable="3"]');
    await h.agregarProducto(page, 26);
    await h.desplegarPedido(page);
    await page.click('#save-order');
    await h.irA(page, 'mesas');
    await expect(page.locator('[data-ftable="3"] .ft-alert')).toHaveCount(0);
  });
});

test.describe('promociones', () => {
  async function crearPromo(page, { nombre, tipo, productos = [], n, m, pct, precio, combo = {} }) {
    await h.irA(page, 'stock');
    await page.click('#add-promo');
    await page.fill('#pr-name', nombre);
    await page.selectOption('#pr-type', tipo);
    if (tipo === 'nxm') { await page.fill('#pr-n', String(n)); await page.fill('#pr-m', String(m)); }
    if (tipo === 'pct') await page.fill('#pr-pct', String(pct));
    if (tipo === 'combo') {
      await page.fill('#pr-price', String(precio));
      for (const [id, q] of Object.entries(combo)) await page.fill(`[data-pc="${id}"]`, String(q));
    } else {
      for (const id of productos) await page.check(`[data-pp="${id}"]`);
    }
    await page.click('#pr-save');
    await expect(h.toast(page)).toContainText('Promoción creada');
    await h.irA(page, 'caja');
  }

  test('2x1 descuenta la unidad gratis', async ({ page }) => {
    await crearPromo(page, { nombre: '2x1 Chicles', tipo: 'nxm', n: 2, m: 1, productos: [26] });
    await h.elegirMostrador(page);
    await h.agregarProducto(page, 26, 3); // 3 x $1.500 → paga 2
    await expect(page.locator('#checkout')).toContainText('3.000');
    await h.cobrar(page);
    const db = await h.leerDB(page);
    expect(db.sales[0].promoAmount).toBe(1500);
    expect(db.sales[0].total).toBe(3000);
    await expect(page.locator('.ticket')).toContainText('2x1 Chicles');
  });

  test('combo a precio fijo', async ({ page }) => {
    await crearPromo(page, { nombre: 'Desayuno', tipo: 'combo', precio: 6500, combo: { 3: 1, 10: 2 } });
    await h.elegirMostrador(page);
    await h.agregarProducto(page, 3);     // café con leche $3.900
    await h.agregarProducto(page, 10, 2); // medialunas 2 x $1.800
    await expect(page.locator('#checkout')).toContainText('6.500');
  });

  test('porcentaje y promoción desactivada', async ({ page }) => {
    await crearPromo(page, { nombre: '10% bebidas', tipo: 'pct', pct: 10, productos: [24] });
    await h.elegirMostrador(page);
    await h.agregarProducto(page, 24); // gaseosa $3.500 → $3.150
    await expect(page.locator('#checkout')).toContainText('3.150');
    await h.irA(page, 'stock');
    await page.locator('.promo-row', { hasText: '10% bebidas' }).locator('[data-ptoggle]').uncheck();
    await h.irA(page, 'caja');
    await expect(page.locator('#checkout')).toContainText('3.500');
  });

  test('un cajero necesita autorización para crear promociones', async ({ page }) => {
    await h.crearUsuario(page, 'Caja', 'cajero', '5555');
    await h.entrarComo(page, 'Caja', '5555');
    await h.irA(page, 'stock');
    await page.click('#add-promo');
    await expect(page.locator('#modal')).toContainText('Autorización requerida');
  });
});

test.describe('gastos y proveedores', () => {
  test('proveedor, gasto vencido, pago con efectivo de la caja y resultado', async ({ page }) => {
    // una venta de $1.500 en efectivo
    await h.elegirMostrador(page);
    await h.agregarProducto(page, 26);
    await h.cobrar(page);
    await page.click('#cancel-modal');

    await h.irA(page, 'gastos');
    await page.click('#add-supplier');
    await page.fill('#sp-name', 'Lácteos del Sur');
    await page.fill('#sp-cat', 'Lácteos');
    await page.click('#sp-save');
    await expect(page.locator('#supplier-list')).toContainText('Lácteos del Sur');

    const ayer = new Date(Date.now() - 864e5);
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await page.click('#add-expense');
    await page.fill('#ex-amount', '1000');
    await page.selectOption('#ex-sup', { label: 'Lácteos del Sur' });
    await page.fill('#ex-desc', 'Leche');
    await page.fill('#ex-due', ymd(ayer));
    await page.click('#ex-save');

    await expect(page.locator('#exp-alerts')).toContainText('Vencido');
    await expect(page.locator('#supplier-list')).toContainText('1.000');
    await expect(page.locator('#exp-result')).toContainText('500'); // 1.500 − 1.000

    await page.locator('#exp-alerts [data-epay]').click();
    await page.selectOption('#ep-method', 'Efectivo de la caja');
    await page.click('#ep-ok');
    await expect(page.locator('#supplier-list')).toContainText('Al día');
    await expect(page.locator('#exp-alerts-panel')).toBeHidden();

    const db = await h.leerDB(page);
    expect(db.cashbox.movements[0]).toMatchObject({ type: 'out', amount: 1000 });
    await h.irA(page, 'ventas');
    await expect(page.locator('#sales-summary-cards')).toContainText('500'); // efectivo esperado 1.500 − 1.000
  });

  test('cajeros y mozos no ven gastos', async ({ page }) => {
    await h.crearUsuario(page, 'Caja', 'cajero', '5555');
    await h.entrarComo(page, 'Caja', '5555');
    await expect(page.locator('.nav button[data-page="gastos"]')).toHaveClass(/hidden/);
  });
});
