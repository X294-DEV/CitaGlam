// Compila el panel para producción con la URL de la API tomada de CGBG_API_URL.
// Uso: CGBG_API_URL=https://api.ejemplo.com npm run build:prod --workspace apps/cgbg-admin
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function fail(message) {
  console.error(`\n[build:prod] ${message}\n`);
  process.exit(1);
}

const raw = (process.env.CGBG_API_URL ?? '').trim();
if (!raw) fail('Falta la variable de entorno CGBG_API_URL (URL pública de la API).');

let url;
try {
  url = new URL(raw);
} catch {
  fail(`CGBG_API_URL no es una URL válida: "${raw}"`);
}

const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
  fail('CGBG_API_URL debe usar https (http solo se permite con localhost, para pruebas).');
}
if (url.search || url.hash || url.username || url.password) {
  fail('CGBG_API_URL no debe llevar usuario, contraseña, parámetros ni fragmento.');
}

// Sin diagonal final: las rutas del panel se concatenan como `${apiUrl}/ruta`.
const apiUrl = url.href.replace(/\/+$/, '');

const appRoot = path.resolve(__dirname, '..');
const ngBin = path.join(path.dirname(require.resolve('@angular/cli/package.json')), 'bin', 'ng.js');

console.log(`[build:prod] API: ${apiUrl}`);
// Sin shell: el valor se pasa como un argumento, sin problemas de comillas entre sistemas.
const result = spawnSync(
  process.execPath,
  [ngBin, 'build', '--configuration', 'production', '--define', `CGBG_API_URL=${JSON.stringify(apiUrl)}`],
  { stdio: 'inherit', cwd: appRoot },
);
process.exit(result.status ?? 1);
