// Pruebas de ingreso, roles de usuario y plano del salón
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.describe('ingreso y roles', () => {
  test('la primera vez pide crear el encargado', async ({ page }) => {
    await h.abrirApp(page, { configurar: false });
    await expect(page.locator('#login-title')).toHaveText('Configuración inicial');
    await page.fill('#setup-name', 'Lucía');
    await page.fill('#setup-pin', '1234');
    await page.fill('#setup-pin2', '9999');
    await page.click('#setup-ok');
    await expect(h.toast(page)).toContainText('no coinciden');
    await page.fill('#setup-pin2', '1234');
    await page.click('#setup-ok');
    await expect(page.locator('#login-screen')).toBeHidden();
    await expect(page.locator('#shift-user')).toContainText('Lucía');
  });

  test.beforeEach(async ({ page }, info) => {
    if (info.title.startsWith('la primera vez')) return;
    await h.abrirApp(page);
  });

  test('al recargar sigue la sesión; al cambiar de usuario pide PIN', async ({ page }) => {
    await page.reload();
    await expect(page.locator('#login-screen')).toBeHidden();
    await h.cambiarUsuario(page);
    await page.locator('.user-tile', { hasText: 'Lucía' }).click();
    await page.fill('#login-pin', '0000');
    await page.press('#login-pin', 'Enter');
    await expect(h.toast(page)).toContainText('PIN incorrecto');
    await expect(page.locator('#login-screen')).toBeVisible();
  });

  test('el teclado numérico permite ingresar', async ({ page }) => {
    await h.cambiarUsuario(page);
    await page.locator('.user-tile', { hasText: 'Lucía' }).click();
    for (const n of '1234') await page.click(`[data-pk="${n}"]`);
    await page.click('[data-pk="ok"]');
    await expect(page.locator('#login-screen')).toBeHidden();
  });

  test('la venta queda registrada con el usuario', async ({ page }) => {
    await h.crearUsuario(page, 'Caja', 'cajero', '5555');
    await h.entrarComo(page, 'Caja', '5555');
    await h.elegirMostrador(page);
    await h.agregarProducto(page, 26);
    await h.cobrar(page);
    await expect(page.locator('.ticket')).toContainText('Atendió:');
    const db = await h.leerDB(page);
    expect(db.sales[0].user).toBe('Caja');
  });

  test('el mozo no ve ventas ni stock y necesita autorización para cobrar', async ({ page }) => {
    await h.crearUsuario(page, 'Juan', 'mozo', '7777');
    await h.entrarComo(page, 'Juan', '7777');
    await expect(page.locator('#page-mesas')).toHaveClass(/show/);
    for (const p of ['inicio', 'stock', 'ventas']) {
      await expect(page.locator(`.nav button[data-page="${p}"]`)).toHaveClass(/hidden/);
    }
    // puede cargar y guardar la mesa
    await page.click('[data-ftable="1"]');
    await h.agregarProducto(page, 26);
    await h.desplegarPedido(page);
    await page.click('#save-order');
    expect((await h.leerDB(page)).tables[0].items).toHaveLength(1);
    await h.plegarPedido(page);
    // para cobrar pide autorización
    await page.click('#checkout');
    await expect(page.locator('#modal')).toContainText('Autorización requerida');
  });

  test('no se puede quitar al último encargado ni a uno mismo', async ({ page }) => {
    await h.abrirUsuarios(page);
    await expect(page.locator('[data-udel]').first()).toBeDisabled();
  });
});

test.describe('plano del salón', () => {
  test.beforeEach(async ({ page }) => {
    await h.abrirApp(page);
    await h.irA(page, 'mesas');
  });

  test('muestra las mesas con su estado y abre la mesa al tocarla', async ({ page }) => {
    await expect(page.locator('#floor .ftable')).toHaveCount(8);
    await expect(page.locator('[data-ftable="3"]')).toHaveClass(/st-busy/);
    await expect(page.locator('[data-ftable="1"]')).toHaveClass(/st-free/);
    await page.click('[data-ftable="3"]');
    await expect(page.locator('#page-caja')).toHaveClass(/show/);
    await expect(page.locator('#location')).toHaveValue('table-3');
  });

  test('la pre-cuenta marca la mesa como "pidió la cuenta"', async ({ page }) => {
    await page.click('[data-ftable="3"]');
    await h.desplegarPedido(page);
    await page.click('#precheck-btn');
    await page.click('#cancel-modal');
    await h.irA(page, 'mesas');
    await expect(page.locator('[data-ftable="3"]')).toHaveClass(/st-bill/);
  });

  test('en modo edición se arrastra una mesa y queda guardada', async ({ page }) => {
    await page.click('#edit-plan');
    const mesa = page.locator('[data-ftable="1"]');
    const box = await mesa.boundingBox();
    const floor = await page.locator('#floor').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(floor.x + floor.width * 0.5, floor.y + floor.height * 0.5, { steps: 8 });
    await page.mouse.up();
    const t = (await h.leerDB(page)).tables.find(x => x.id === 1);
    expect(Math.abs(t.x - 50)).toBeLessThan(3);
    expect(Math.abs(t.y - 50)).toBeLessThan(3);
    await expect(page.locator('#ft-name')).toHaveValue('Mesa 01');
  });

  test('se cambia la forma y se pasa una mesa a otro ambiente', async ({ page }) => {
    await page.click('#edit-plan');
    await page.click('#area-add');
    await page.fill('#area-name', 'Vereda');
    await page.locator('#area-name').blur();
    await page.locator('[data-area]').first().click();
    await page.click('[data-ftable="2"]');
    await page.selectOption('#ft-shape', 'rect');
    await expect(page.locator('[data-ftable="2"]')).toHaveClass(/shape-rect/);
    await page.selectOption('#ft-area', { label: 'Vereda' });
    await expect(page.locator('#floor .ftable')).toHaveCount(7);
    await page.locator('[data-area]', { hasText: 'Vereda' }).click();
    await expect(page.locator('#floor .ftable')).toHaveCount(1);
  });

  test('vista de lista como alternativa', async ({ page }) => {
    await page.click('#view-list');
    await expect(page.locator('#all-tables')).toBeVisible();
    await expect(page.locator('#floor')).toBeHidden();
    await page.click('#view-plan');
    await expect(page.locator('#floor')).toBeVisible();
  });

  test('el mozo necesita autorización para editar el plano', async ({ page }) => {
    await h.crearUsuario(page, 'Juan', 'mozo', '7777');
    await h.entrarComo(page, 'Juan', '7777');
    await page.click('#edit-plan');
    await expect(page.locator('#modal')).toContainText('Autorización requerida');
  });
});

test.describe('menú lateral y menú de usuario', () => {
  test.beforeEach(async ({ page }) => { await h.abrirApp(page); });

  test('el menú de usuario permite cambiar el propio PIN', async ({ page }) => {
    await page.click('#user-pill');
    await expect(page.locator('#user-menu')).toBeVisible();
    await page.click('#um-pin');
    await page.fill('#my-old', '1234');
    await page.fill('#my-new', '4321');
    await page.fill('#my-new2', '4321');
    await page.click('#my-save');
    await expect(h.toast(page)).toContainText('PIN actualizado');
    await h.entrarComo(page, 'Lucía', '4321');
  });

  test('el menú de un mozo no muestra opciones de encargado', async ({ page }) => {
    await h.crearUsuario(page, 'Juan', 'mozo', '7777');
    await h.entrarComo(page, 'Juan', '7777');
    await page.click('#user-pill');
    await expect(page.locator('#um-users')).toHaveCount(0);
    await expect(page.locator('#um-settings')).toHaveCount(0);
    await expect(page.locator('#um-switch')).toBeVisible();
  });

  test('el menú lateral se achica y lo recuerda (computadora)', async ({ page }) => {
    test.skip(page.viewportSize().width <= 1150, 'Solo en pantallas grandes');
    await page.click('#side-collapse');
    await expect(page.locator('body')).toHaveClass(/side-collapsed/);
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/side-collapsed/);
  });
});
