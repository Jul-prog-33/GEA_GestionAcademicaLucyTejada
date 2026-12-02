import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { generarCodigoTOTP } from '../../api/src/services/mfa.js';

const { chromium, request } = await import(process.env.GEA_PLAYWRIGHT ?? 'playwright');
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
    if (screenshots) {
      if (role === 'direccion') await page.getByText('Cargando historial…').waitFor({ state: 'hidden' });
      await page.screenshot({ path: join(screenshots, role + '-' + width + '.png'), fullPage: true });
    }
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

async function closeAcademicPeriod(page) {
  await page.goto(base + '/periodos');
  const name = 'Periodo QA ' + Date.now();
  await page.getByRole('button', { name: 'Nuevo periodo' }).click();
  const editor = page.getByRole('dialog', { name: 'Nuevo periodo' });
  await editor.getByLabel('Nombre del periodo').fill(name);
  await editor.getByLabel('Inicio académico').fill('2035-01-01');
  await editor.getByLabel('Fin académico').fill('2035-06-01');
  const created = await requestAfter(page, 'POST', '/periodos', () => editor.getByRole('button', { name: 'Guardar periodo' }).click());
  const { id } = await created.json();
  await page.getByLabel('Buscar periodo').fill(name);
  const row = page.getByRole('row', { name: new RegExp(name) });
  await row.getByRole('button', { name: 'Activar' }).click();
  const activation = page.getByRole('dialog', { name: 'Activar ' + name });
  await requestAfter(page, 'POST', '/periodos/' + id + '/activar', () => activation.getByRole('button', { name: 'Confirmar' }).click());
  await row.getByRole('button', { name: 'Cerrar periodo' }).click();
  const closure = page.getByRole('dialog', { name: 'Cerrar ' + name });
  await requestAfter(page, 'POST', '/periodos/' + id + '/cerrar', () => closure.getByRole('button', { name: 'Confirmar' }).click());
  await page.reload();
  await page.getByLabel('Buscar periodo').fill(name);
  await row.getByText('Cerrado', { exact: true }).waitFor();
  console.log('PASS administrativo: creación, activación y cierre de periodo persistidos');
}

async function registerMinor(page) {
  const name = 'Menor ' + Date.now();
  await page.goto(base + '/menores');
  await page.getByRole('button', { name: 'Registrar menor' }).click();
  const editor = page.getByRole('dialog', { name: 'Registrar menor' });
  const fields = {
    'Tipo de documento': 'TI', 'Número de documento': String(Date.now()), 'Fecha de nacimiento': '2015-01-01',
    Nombres: name, Apellidos: 'Aceptación', Teléfono: '3005550100', Dirección: 'Calle ficticia 12',
    'Barrio o zona': 'Centro', 'Ciudad de origen': 'Pereira'
  };
  for (const [label, value] of Object.entries(fields)) await editor.getByLabel(label, { exact: true }).fill(value);
  await editor.getByLabel('Género').selectOption('Prefiere no decir');
  await editor.getByRole('checkbox', { name: /Autorizo el tratamiento/ }).check();
  const created = await requestAfter(page, 'POST', '/mi/estudiantes', () => editor.getByRole('button', { name: 'Guardar datos' }).click());
  const { estudiante } = await created.json();
  const card = page.getByRole('article').filter({ hasText: name });
  await card.getByRole('button', { name: 'Editar datos' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar menor' });
  await edit.getByLabel('Teléfono').fill('3005550101');
  await requestAfter(page, 'PATCH', '/mi/estudiantes/' + estudiante.id, () => edit.getByRole('button', { name: 'Guardar datos' }).click());
  await page.reload();
  await card.getByText('Autorización vigente').waitFor();
  await card.getByRole('button', { name: 'Editar datos' }).click();
  const phone = page.getByRole('dialog', { name: 'Editar menor' }).getByLabel('Teléfono');
  assert.equal(await phone.inputValue(), '3005550101');
  await page.keyboard.press('Escape');
  console.log('PASS acudiente: registro, autorización individual y edición del menor persistidos');
}

async function downloadReports(page) {
  await page.goto(base + '/reportes');
  for (const format of ['csv', 'xlsx', 'pdf']) {
    await page.getByRole('button', { name: format.toUpperCase(), exact: true }).click();
    const response = await requestAfter(page, 'POST', '/reportes/trabajos',
      () => page.getByRole('button', { name: 'Solicitar reporte', exact: true }).click());
    const report = await response.json();
    assert.equal(report.tipo, 'agregado');
    assert.equal(report.formato, format);
    await page.reload();
    const job = page.getByRole('article').filter({ hasText: format.toUpperCase() + ' · agregado' }).first();
    const trigger = job.getByRole('button', { name: 'Descargar' });
    await trigger.waitFor();
    const ready = page.waitForEvent('download');
    await requestAfter(page, 'GET', '/reportes/trabajos/' + report.id + '/archivo', () => trigger.click());
    const file = await ready;
    assert.equal(file.suggestedFilename(), 'reporte-gea.' + format);
    assert.ok((await stat(await file.path())).size > 0, 'El archivo descargado está vacío');
  }
  console.log('PASS Dirección: creación, seguimiento y descarga CSV, XLSX y PDF agregados');
}

async function mailCode(email, mail, subject) {
  const mailRequest = await request.newContext();
  let message;
  for (let attempt = 0; attempt < 25 && !message; attempt++) {
    const result = await mailRequest.get(mail + '/api/v1/messages');
    if (result.ok()) message = (await result.json()).messages?.find(item => item.Subject === subject && item.To?.some(recipient => recipient.Address === email));
    if (!message) await new Promise(resolve => setTimeout(resolve, 400));
  }
  assert.ok(message, 'La invitación no llegó a Mailpit');
  const result = await mailRequest.get(mail + '/api/v1/message/' + message.ID);
  const content = await result.json();
  await mailRequest.dispose();
  const token = content.Text?.trim().split(/\s+/).at(-1);
  // Keep credentials out of assertion output, screenshots and traces.
  assert.ok(/^[A-Za-z0-9_-]{20,}$/.test(token ?? ''), 'La invitación no contiene un código');
  return token;
}

async function acceptInvitation(email, mail) {
  const token = await mailCode(email, mail, 'Activación de cuenta GEA');
  const invited = await browser.newPage();
  await invited.goto(base + '/invitacion');
  await invited.getByLabel('Código enviado por correo').fill(token);
  await invited.getByLabel('Contraseña', { exact: true }).fill(password);
  await invited.getByLabel('Confirmar contraseña').fill(password);
  await requestAfter(invited, 'POST', '/auth/activar', () => invited.getByRole('button', { name: 'Aceptar invitación', exact: true }).click());
  return invited;
}

async function verifySetup(page) {
  const setup = page.getByRole('heading', { name: 'Configura tu autenticador' });
  await setup.waitFor();
  const qr = page.getByRole('img', { name: 'Código QR de configuración para la aplicación autenticadora' });
  await qr.waitFor();
  assert.ok((await qr.getAttribute('src')).startsWith('data:image/png'), 'El QR no se generó localmente');
  await page.getByText('Configurar manualmente', { exact: true }).click();
  const secret = await page.locator('details code').textContent();
  await page.locator('#codigo-mfa').fill(generarCodigoTOTP(secret));
  await requestAfter(page, 'POST', '/auth/mfa/verificar', () => page.getByRole('button', { name: 'Verificar código' }).click());
  await page.getByRole('heading', { name: 'Códigos de recuperación' }).waitFor();
  const codes = await page.locator('.auth-form li code').allTextContents();
  assert.ok(codes.length > 0, 'No se entregaron códigos de recuperación');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.locator('.app-shell').waitFor();
  return codes[0];
}

async function verifyMfaReplacement(page, email) {
  const credentials = async () => {
    await page.goto(base + '/login');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.locator('#password').fill(password);
    await requestAfter(page, 'POST', '/auth/login', () => page.getByRole('button', { name: 'Iniciar sesión' }).click());
  };
  await credentials();
  const recoveryCode = await verifySetup(page);
  await requestAfter(page, 'POST', '/auth/logout', () => page.getByRole('button', { name: 'Cerrar sesión' }).click());
  await credentials();
  await page.getByRole('button', { name: 'Usar un código de recuperación' }).click();
  await page.locator('#codigo-mfa').fill(recoveryCode);
  await requestAfter(page, 'POST', '/auth/mfa/recuperar', () => page.getByRole('button', { name: 'Verificar código' }).click());
  await verifySetup(page);
}

async function invite(page, role) {
  const email = role + '-qa-' + Date.now() + '@ejemplo.test';
  await page.goto(base + '/usuarios');
  await page.getByRole('button', { name: 'Invitar usuario' }).click();
  const form = page.getByRole('dialog', { name: 'Invitar usuario' });
  await form.getByLabel('Nombres').fill('Cuenta');
  await form.getByLabel('Apellidos').fill('Aceptación');
  await form.getByLabel('Correo electrónico').fill(email);
  await form.getByLabel('Rol').selectOption(role);
  await requestAfter(page, 'POST', '/usuarios', () => form.getByRole('button', { name: 'Enviar invitación' }).click());
  await page.reload();
  await page.getByLabel('Buscar usuario').fill(email);
  await page.getByText(email, { exact: true }).waitFor();
  const mail = process.env.GEA_MAILPIT_URL;
  if (mail) {
    const invited = await acceptInvitation(email, mail);
    if (role === 'administrativo') await verifyMfaReplacement(invited, email);
    else await signIn(invited, email);
    await invited.close();
  }
  console.log('PASS TI: invitación ' + role + ' persistida' + (mail ? ' y aceptada desde Mailpit' : '') +
    (mail && role === 'administrativo' ? ', MFA inicial y de reemplazo verificados' : ''));
}

async function publicAccount() {
  const mail = process.env.GEA_MAILPIT_URL;
  assert.ok(mutate && mail, 'El registro de aceptación requiere base y Mailpit desechables');
  const number = String(Date.now());
  const email = 'estudiante-qa-' + number + '@ejemplo.test';
  const page = await browser.newPage();
  const newPassword = 'NuevaClaveGEA26!';
  try {
    await page.goto(base + '/registro');
    await page.getByText(/Acepto la política de privacidad vigente/).waitFor();
    const fields = {
      Nombres: 'Estudiante', Apellidos: 'Aceptación', 'Tipo de documento': 'CC', 'Número de documento': number,
      'Fecha de nacimiento': '1995-01-01', Teléfono: '3005550100', Dirección: 'Dirección ficticia 10',
      'Barrio o zona': 'Centro', 'Ciudad de origen': 'Pereira', 'Correo electrónico': email,
      Contraseña: password, 'Confirmar contraseña': password
    };
    for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel('Género', { exact: true }).selectOption('Prefiere no decir');
    await page.getByRole('checkbox', { name: /Acepto la política/ }).check();
    await requestAfter(page, 'POST', '/auth/registro', () => page.getByRole('button', { name: 'Crear cuenta', exact: true }).click());
    await page.getByLabel('Código enviado por correo').fill(await mailCode(email, mail, 'Activación de cuenta GEA'));
    await requestAfter(page, 'POST', '/auth/activar', () => page.getByRole('button', { name: 'Activar cuenta', exact: true }).click());
    await signIn(page, email);
    await requestAfter(page, 'POST', '/auth/logout', () => page.getByRole('button', { name: 'Cerrar sesión' }).click());
    await page.goto(base + '/recuperar');
    await page.getByLabel('Correo electrónico').fill(email);
    await requestAfter(page, 'POST', '/auth/recuperar', () => page.getByRole('button', { name: 'Solicitar código', exact: true }).click());
    await page.goto(base + '/restablecer');
    await page.getByLabel('Código enviado por correo').fill(await mailCode(email, mail, 'Recuperación de contraseña GEA'));
    await page.getByLabel('Contraseña', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmar contraseña').fill(newPassword);
    await requestAfter(page, 'POST', '/auth/restablecer', () => page.getByRole('button', { name: 'Restablecer contraseña', exact: true }).click());
    await signIn(page, email, null, newPassword);
    console.log('PASS público: registro, activación, recuperación con Mailpit y acceso con la nueva contraseña');
  } finally { await page.close(); }
}

try {
  if (process.env.GEA_BROWSER_ROLE === 'publico') await publicAccount();
  for (const [role, email, route, mfa] of profiles) {
    if (process.env.GEA_BROWSER_ROLE && role !== process.env.GEA_BROWSER_ROLE) continue;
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
      if (mutate && process.env.GEA_REPORTING_ACCEPTANCE === '1') await downloadReports(page);
    }
    if (mutate && role === 'acudiente') await registerMinor(page);
    if (mutate && role === 'administrativo') {
      await createProgram(page);
      await closeAcademicPeriod(page);
    }
        if (mutate && role === 'ti') {
      await invite(page, 'educador');
      if (process.env.GEA_MAILPIT_URL) await invite(page, 'administrativo');
    }
    await requestAfter(page, 'POST', '/auth/logout', () => page.getByRole('button', { name: 'Cerrar sesión' }).click());
    await page.waitForURL('**/login');
    await page.close();
    console.log('PASS ' + role + ': acceso, recarga, 1440/768/390 y cierre de sesión');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
