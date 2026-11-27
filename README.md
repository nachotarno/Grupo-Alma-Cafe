# Grupo Alma Café — Ronda (caja y pedidos)

App de caja y pedidos para cafetería: mostrador y mesas, cobros, stock, arqueo de caja, usuarios con roles y plano del salón.

**App publicada:** https://nachotarno.github.io/Grupo-Alma-Cafe/

> Demo de navegador: los datos se guardan solo en el navegador de cada equipo. No emite comprobantes fiscales.

## Pruebas automáticas

Con cada cambio que se sube a `main`, GitHub Actions:

1. **Prueba la app** en computadora y en celular (Playwright): ventas, stock, anulaciones, cuenta corriente, arqueo, usuarios y roles, plano del salón, respaldos maliciosos, CSV, diseño y accesibilidad.
2. **Mide rendimiento y buenas prácticas** con Lighthouse (solo informa, no bloquea).
3. **Publica la app** en GitHub Pages **solo si las pruebas pasan**.

El resultado se ve en la pestaña **Actions**: ✅ todo bien, ❌ algo se rompió. Dentro de cada ejecución, en *Artifacts*, está el informe con capturas.

Para un escaneo de seguridad de la página publicada: **Actions → Escaneo de seguridad (ZAP) → Run workflow**.

### Correr las pruebas en tu computadora

Requiere Node.js 20 o superior y Python 3.

```bash
npm ci
npx playwright install chromium
npm test
```

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | La app completa |
| `INSTRUCCIONES_RONDA.txt` | Instrucciones de uso |
| `tests/` | Pruebas automáticas |
| `.github/workflows/` | Configuración de GitHub Actions |
| `playwright.config.js`, `lighthouserc.json`, `package.json` | Configuración de las pruebas |
