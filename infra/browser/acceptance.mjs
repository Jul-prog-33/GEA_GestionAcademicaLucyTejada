import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { generarCodigoTOTP } from '../../api/src/services/mfa.js';

const { chromium } = await import(process.env.GEA_PLAYWRIGHT ?? 'playwright');
const base = process.env.GEA_BROWSER_URL ?? 'http://127.0.0.1:8080';
const screenshots = process.env.GEA_BROWSER_CAPTURES;
const mutate = process.env.GEA_DISPOSABLE_MUTATIONS === '1';
const password = process.env.GEA_DEMO_PASSWORD ?? 'LucyTejada2026*';
const profiles = [
  ['estudiante', 'estudiante.adulto@ejemplo.com', '/mi-academico'],
  ['acudiente', 'acudiente@ejemplo.com', '/menores'],
  ['educador', 'educador.teatro@lucytejada.gov.co', '/inicio-educador'],
  ['administrativo', 'admin@lucytejada.gov.co', '/matriculas', 'JBSWY3DPEHPK3PXQ'],
  ['direccion', 'direccion@lucytejada.gov.co', '/reportes'],
  ['ti', 'ti@lucytejada.gov.co', '/usuarios', 'JBSWY3DPEHPK3PXP']
];

const browser = await chromium.launch();
if (screenshots) await mkdir(screenshots, { recursive: true });
const errors = [];

async function requestAfter(page, method, path, action) {
  const response = page.waitForResponse(item =>
    new URL(item.url()).pathname === '/api' + path && item.request().method() === method);
  await action();
  const result = await response;
  assert.ok(result.ok(), method + ' ' + path + ' returned ' + result.status());
  return result;
}

async function signIn(page, email, secret, initialPassword = password) {
  await page.goto(base + '/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.locator('#password').fill(initialPassword);
  await requestAfter(page, 'POST', '/auth/login', () => page.getByRole('button', { name: 'Iniciar sesión' }).click());
  if (secret) {
    await page.locator('#codigo-mfa').fill(generarCodigoTOTP(secret));
    await requestAfter(page, 'POST', '/auth/mfa/verificar', () => page.getByRole('button', { name: 'Verificar código' }).click());
  }
  await page.locator('.app-shell').waitFor();
}

async function responsive(page, role, route) {
  await page.goto(base + route);
  await page.locator('.app-shell h1').waitFor();
  await page.reload();
  await page.locator('.app-shell h1').waitFor();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 900) {
      await page.locator('.sidebar').waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Abrir navegación' }).click();
      await page.locator('.sidebar.mobile-open').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.sidebar').waitFor({ state: 'hidden' });
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, role + ' ancho ' + width);
    if (screenshots) await page.screenshot({ path: join(screenshots, role + '-' + width + '.png'), fullPage: true });
  }
}

async function createProgram(page) {
  await page.goto(base + '/programas');
  const marker = 'Programa QA ' + Date.now();
  await page.getByRole('button', { name: 'Nuevo programa' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo programa' });
  await form.getByLabel('Nombre').fill(marker);
  const created = await requestAfter(page, 'POST', '/programas', () => form.getByRole('button', { name: 'Guardar programa' }).click());
  const record = await created.json();
  await page.getByLabel('Buscar programa').fill(marker);
  await page.getByRole('row', { name: new RegExp(marker) }).waitFor();
  await page.getByRole('button', { name: 'Editar ' + marker }).click();
  const edit = page.getByRole('dialog', { name: 'Editar programa' });
  await edit.getByLabel('Descripción').fill('Descripción de aceptación');
  await requestAfter(page, 'PATCH', '/programas/' + record.id, () => edit.getByRole('button', { name: 'Guardar programa' }).click());
  await page.reload();
  await page.getByLabel('Buscar programa').fill(marker);
  await page.getByText('Descripción de aceptación', { exact: true }).waitFor();
  console.log('PASS administrativo: crear, editar y comprobar persistencia del programa');
}

async function inviteEducator(page) {
  const email = 'educador-qa-' + Date.now() + '@ejemplo.test';
  await page.getByRole('button', { name: 'Invitar usuario' }).click();
  const form = page.getByRole('dialog', { name: 'Invitar usuario' });
  await form.getByLabel('Nombres').fill('Docente');
  await form.getByLabel('Apellidos').fill('Aceptación');
  await form.getByLabel('Correo electrónico').fill(email);
  await requestAfter(page, 'POST', '/usuarios', () => form.getByRole('button', { name: 'Enviar invitación' }).click());
  await page.reload();
  await page.getByLabel('Buscar usuario').fill(email);
  await page.getByText(email, { exact: true }).waitFor();
  const mail = process.env.GEA_MAILPIT_URL;
  if (mail) {
    let message;
    for (let attempt = 0; attempt < 25 && !message; attempt++) {
      const result = await page.request.get(mail + '/api/v1/messages?limit=50');
      if (result.ok()) message = (await result.json()).messages?.find(item => item.To?.some(recipient => recipient.Address === email));
      if (!message) await new Promise(resolve => setTimeout(resolve, 400));
    }
    assert.ok(message, 'La invitación no llegó a Mailpit');
    const result = await page.request.get(mail + '/api/v1/message/' + message.ID);
    const content = await result.json();
    const token = content.Text?.trim().split(/\s+/).at(-1);
    assert.match(token ?? '', /^[A-Za-z0-9_-]{20,}$/);
    const invited = await browser.newPage();
    await invited.goto(base + '/invitacion');
    await invited.getByLabel('Código enviado por correo').fill(token);
    await invited.getByLabel('Contraseña', { exact: true }).fill(password);
    await invited.getByLabel('Confirmar contraseña').fill(password);
    await requestAfter(invited, 'POST', '/auth/activar', () => invited.getByRole('button', { name: 'Aceptar invitación', exact: true }).click());
    await signIn(invited, email);
    await invited.close();
  }
  console.log('PASS TI: invitación persistida' + (mail ? ', recibida en Mailpit y aceptada por el docente' : ''));
}

try {
  for (const [role, email, route, mfa] of profiles) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', error => errors.push({ role, name: error.name }));
    await signIn(page, email, mfa);
    await responsive(page, role, route);
    await page.setViewportSize({ width: 1440, height: 900 });
    if (role === 'estudiante') {
      await page.goto(base + '/usuarios');
      await page.getByRole('heading', { name: 'Acceso denegado' }).waitFor();
      await page.goto(base + route);
    }
    if (role === 'direccion') {
      assert.equal(await page.getByLabel('Tipo de reporte').count(), 0);
    }
    if (mutate && role === 'administrativo') await createProgram(page);
    if (mutate && role === 'ti') await inviteEducator(page);
    await requestAfter(page, 'POST', '/auth/logout', () => page.getByRole('button', { name: 'Cerrar sesión' }).click());
    await page.waitForURL('**/login');
    await page.close();
    console.log('PASS ' + role + ': acceso, recarga, 1440/768/390 y cierre de sesión');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
