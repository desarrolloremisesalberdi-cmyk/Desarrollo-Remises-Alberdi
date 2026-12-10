import './feedback.css';

const variants = {
  success: ['✓', 'Éxito'],
  error: ['×', 'Error'],
  warning: ['!', 'Advertencia'],
  info: ['i', 'Información'],
};

export function notify(type, message) {
  let region = document.querySelector('.alberdi-toasts');
  if (!region) {
    region = document.createElement('section');
    region.className = 'alberdi-toasts';
    region.setAttribute('aria-label', 'Notificaciones');
    document.body.append(region);
  }
  const key = type + ':' + message;
  if (Array.from(region.children).some(item => item.dataset.notice === key)) return;

  const [icon, label] = variants[type];
  const card = document.createElement('article');
  card.dataset.notice = key;
  card.className = 'alberdi-feedback alberdi-' + type;
  const symbol = document.createElement('span');
  symbol.className = 'alberdi-feedback-icon';
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = icon;
  const copy = document.createElement('div');
  copy.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const title = document.createElement('strong');
  title.textContent = label;
  const body = document.createElement('div');
  body.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Cerrar notificación');
  close.textContent = '×';
  let timeout;
  const dismiss = () => {
    clearTimeout(timeout);
    card.remove();
  };
  close.onclick = dismiss;
  copy.append(title, body);
  card.append(symbol, copy, close);
  region.append(card);
  if (type !== 'error') {
    const schedule = () => { timeout = setTimeout(dismiss, type === 'success' ? 5000 : 8000); };
    card.onpointerenter = card.onfocusin = () => clearTimeout(timeout);
    card.onpointerleave = card.onfocusout = () => {
      clearTimeout(timeout);
      if (!card.matches(':hover, :focus-within')) schedule();
    };
    schedule();
  }
  return dismiss;
}

let activeDialog;

export function confirmAction(message, action = 'Confirmar') {
  if (activeDialog) return Promise.resolve(false);
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    activeDialog = dialog;
    const previousFocus = document.activeElement;
    dialog.className = 'alberdi-dialog';
    dialog.setAttribute('aria-labelledby', 'alberdi-confirm-title');
    dialog.setAttribute('aria-describedby', 'alberdi-confirm-message');
    dialog.innerHTML = `
      <form method="dialog">
        <h2 id="alberdi-confirm-title"><span aria-hidden="true">!</span> Confirmar acción</h2>
        <p id="alberdi-confirm-message"></p>
        <div class="alberdi-dialog-actions">
          <button value="cancel" autofocus>Volver</button>
          <button value="confirm"></button>
        </div>
      </form>`;
    dialog.querySelector('p').textContent = message;
    dialog.querySelector('[value="confirm"]').textContent = action;
    const finish = accepted => {
      dialog.remove();
      activeDialog = null;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
      resolve(accepted);
    };
    dialog.addEventListener('submit', event => {
      event.preventDefault();
      finish(event.submitter?.value === 'confirm');
    });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      finish(false);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
