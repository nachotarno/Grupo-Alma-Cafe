// Funciones de ayuda compartidas por las pruebas
const { expect } = require('@playwright/test');

const DB_KEY = 'ronda-demo-v2';
const ENCARGADO = { nombre: 'Lucía', pin: '1234' };

// Abre la app; en la primera vez crea el usuario encargado y entra
async function abrirApp(page, { configurar = true } = {}) {
  const errores = [];
  page.on('pageerror', e => errores.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('dialog', d => d.accept()); // acepta los confirm() de la app
  await page.goto('/');
  await expect(page.locator('#login-screen')).toBeVisible();
  if (configurar) {
    await page.fill('#setup-name', ENCARGADO.nombre);
    await page.fill('#setup-pin', ENCARGADO.pin);
    await page.fill('#setup-pin2', ENCARGADO.pin);
    await page.click('#setup-ok');
    await expect(page.locator('#login-screen')).toBeHidden();
  }
  return errores;
}

const leerDB = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), DB_KEY);

// Cambia de sección (el menú es desplegable, así que se usa el botón directamente)
async function irA(page, seccion) {
  await page.evaluate(s => document.querySelector(`.nav button[data-page="${s}"]`).click(), seccion);
}

async function abrirAjustes(page) {
  await page.evaluate(() => document.querySelector('#nav-settings').click());
}

async function abrirUsuarios(page) {
  await page.evaluate(() => document.querySelector('#nav-users').click());
}

async function crearUsuario(page, nombre, rol, pin) {
  await abrirUsuarios(page);
  await page.click('#user-add');
  await page.fill('#u-name', nombre);
  await page.selectOption('#u-role', rol);
  await page.fill('#u-pin', pin);
  await page.click('#u-save');
  await expect(page.locator('#user-add')).toBeVisible();
  await page.click('#cancel-modal');
}

async function cambiarUsuario(page) {
  await page.click('#user-pill');
  await page.click('#um-switch');
  await expect(page.locator('#login-screen')).toBeVisible();
}

async function entrarComo(page, nombre, pin) {
  if (await page.locator('#login-screen').isHidden()) await cambiarUsuario(page);
  await page.locator('.user-tile', { hasText: nombre }).click();
  await page.fill('#login-pin', pin);
  await page.press('#login-pin', 'Enter');
  await expect(page.locator('#login-screen')).toBeHidden();
}

// En celular el pedido está plegado: lo despliega si hace falta
async function desplegarPedido(page) {
  const panel = page.locator('#cart-panel');
  if (await page.locator('#cart-toggle').isVisible() && (await panel.getAttribute('class')).includes('collapsed')) {
    await page.click('#cart-toggle');
  }
}

async function plegarPedido(page) {
  const panel = page.locator('#cart-panel');
  if (await page.locator('#cart-toggle').isVisible() && !(await panel.getAttribute('class')).includes('collapsed')) {
    await page.click('#cart-toggle');
  }
}

async function elegirMostrador(page) {
  await desplegarPedido(page);
  await page.click('[data-mode="mostrador"]');
  await plegarPedido(page);
}

// Agrega un producto. Si tiene adicionales, elige los indicados (o ninguno) y confirma.
async function agregarProducto(page, id, veces = 1, extras = []) {
  for (let i = 0; i < veces; i++) {
    await page.click(`[data-product="${id}"]`);
    const confirmar = page.locator('#confirm-mods');
    if (await confirmar.isVisible()) {
      for (const e of extras) await page.locator('.mod-opt', { hasText: e }).locator('input').check();
      await confirmar.click();
    }
  }
}

async function cobrar(page, { medio, cliente, abona } = {}) {
  await page.click('#checkout');
  if (medio) await page.click(`[data-pay="${medio}"]`);
  if (cliente !== undefined) await page.fill('#cc-customer', cliente);
  if (abona !== undefined) await page.fill('#cash-given', String(abona));
  await page.click('#confirm-checkout');
}

async function ingresarPin(page, pin) {
  await expect(page.locator('#pin-input')).toBeVisible();
  await page.fill('#pin-input', pin);
  await page.click('#pin-ok');
}

const toast = page => page.locator('#toast');

module.exports = {
  DB_KEY, ENCARGADO, abrirApp, leerDB, irA, abrirAjustes, abrirUsuarios, crearUsuario, entrarComo, cambiarUsuario,
  desplegarPedido, plegarPedido, elegirMostrador, agregarProducto, cobrar, ingresarPin, toast,
};
