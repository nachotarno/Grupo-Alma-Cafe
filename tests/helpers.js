// Funciones de ayuda compartidas por las pruebas
const { expect } = require('@playwright/test');

const DB_KEY = 'ronda-demo-v2';

async function abrirApp(page) {
  const errores = [];
  page.on('pageerror', e => errores.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('dialog', d => d.accept()); // acepta los confirm() de la app
  await page.goto('/');
  await expect(page.locator('#products [data-product]').first()).toBeVisible();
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

async function definirPin(page, pin) {
  await abrirAjustes(page);
  await page.fill('#set-pin', pin);
  await page.click('#save-settings');
  await expect(page.locator('#modalbg')).not.toHaveClass(/on/);
}

async function ingresarPin(page, pin) {
  await expect(page.locator('#pin-input')).toBeVisible();
  await page.fill('#pin-input', pin);
  await page.click('#pin-ok');
}

const toast = page => page.locator('#toast');

module.exports = {
  DB_KEY, abrirApp, leerDB, irA, abrirAjustes, desplegarPedido, plegarPedido,
  elegirMostrador, agregarProducto, cobrar, definirPin, ingresarPin, toast,
};
