const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');
const feedback = fs.readFileSync(path.join(root, 'web-operador/src/feedback.js'), 'utf8')
  .replace(/^import[^\n]+\n/, '')
  .replaceAll('export function', 'function');
const css = fs.readFileSync(path.join(root, 'web-operador/src/feedback.css'), 'utf8');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'alberdi-avisos-'));
const chrome = process.env.CHROME_PATH || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');

const test = async () => {
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  const source = document.querySelector('#source');
  source.focus();
  const cancel = confirmAction('<b>¿Cancelar viaje?</b>', 'Cancelar viaje');
  check(document.querySelector('dialog').open, 'modal abierto');
  check(document.querySelector('#alberdi-confirm-message').childElementCount === 0, 'texto sin HTML');
  check(document.activeElement.value === 'cancel', 'foco inicial seguro');
  check(await confirmAction('Duplicado') === false, 'protección contra doble confirmación');
  document.querySelector('[value=cancel]').click();
  check(await cancel === false && document.activeElement === source, 'cancelación y retorno de foco');
  const confirm = confirmAction('¿Cancelar viaje?');
  document.querySelector('[value=confirm]').click();
  check(await confirm === true, 'confirmación');
  const escaped = confirmAction('¿Cancelar viaje?');
  document.querySelector('dialog').requestClose();
  check(await escaped === false, 'cierre seguro');
  notify('success', 'Cambios guardados.');
  notify('error', 'No se pudo guardar.');
  notify('error', 'No se pudo guardar.');
  notify('warning', 'Revisá el importe.');
  notify('info', 'El viaje sigue activo.');
  check(document.querySelectorAll('.alberdi-feedback').length === 4, 'cuatro variantes y deduplicación');
  const region = document.querySelector('.alberdi-toasts');
  check(getComputedStyle(region).pointerEvents === 'none', 'mapa interactivo fuera del aviso');
  const bounds = region.getBoundingClientRect();
  check(bounds.left >= 0 && bounds.right <= innerWidth, 'ancho adaptable');
  await new Promise(resolve => setTimeout(resolve, 5200));
  check(!document.querySelector('.alberdi-success') && document.querySelector('.alberdi-error'), 'éxito temporal y error persistente');
  document.querySelector('.alberdi-error button').click();
  check(!document.querySelector('.alberdi-error'), 'cierre manual');
};

try {
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    const child = '<!doctype html><meta charset="utf-8"><style>' + css +
      '</style><button id="source">Viaje activo</button><script>' + feedback +
      '(' + test.toString() + ')().then(() => parent.postMessage("PASS " + innerWidth, "*"), ' +
      'error => parent.postMessage("FAIL " + error.message, "*"));</script>';
    const html = '<!doctype html><meta charset="utf-8"><output id="result">PENDING</output>' +
      '<iframe title="Interfaz de prueba" style="border:0;width:' + width + 'px;height:' + height + 'px"></iframe>' +
      '<script>const frame = document.querySelector("iframe"); addEventListener("message", event => {' +
      'if (event.source === frame.contentWindow) document.querySelector("output").textContent = event.data;' +
      '}); frame.srcdoc = ' + JSON.stringify(child).replaceAll('<', '\\u003c') + ';</script>';
    const file = path.join(temp, 'test.html');
    fs.writeFileSync(file, html);
    const result = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--dump-dom',
      '--user-data-dir=' + path.join(temp, 'profile-' + width), '--virtual-time-budget=9500',
      pathToFileURL(file).href], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    if (result.error) throw result.error;
    const outcome = result.stdout?.match(/<output id="result">([^<]+)/)?.[1] || 'sin resultado';
    if (result.status !== 0 || outcome !== 'PASS ' + width) throw new Error(width + ' × ' + height + ' · ' + outcome);
    console.log(width + ' × ' + height + ' · PASS');
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
