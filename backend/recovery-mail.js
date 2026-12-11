const nodemailer = require('nodemailer');

const institutionalSender = 'desarrolloremisesalberdi@gmail.com';
const credentials = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'];

function createRecoveryMail({ env, smtp, fetchImpl = fetch }) {
  if (!credentials.every(name => env[name]?.trim())) {
    if (credentials.some(name => env[name]?.trim())) return { provider: 'gmail_incomplete' };
    return smtp ? {
      provider: 'smtp',
      send: (to, token) => smtp.sendMail(message(smtp.options.auth.user, to, token)),
    } : { provider: 'disabled' };
  }
  const mime = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  let cachedToken;
  let pendingToken;

  async function loadToken() {
    const response = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
      }),
    });
    if (!response.ok) throw failure('gmail_oauth', response.status);
    const data = await response.json();
    if (!data.access_token || !Number.isFinite(data.expires_in)) throw failure('gmail_oauth', response.status);
    cachedToken = { value: data.access_token, until: Date.now() + Math.max(0, data.expires_in - 60) * 1000 };
    return cachedToken.value;
  }

  async function send(to, token) {
    const access = cachedToken?.until > Date.now() ? cachedToken.value
      : await (pendingToken ??= loadToken().finally(() => { pendingToken = undefined; }));
    const { message: raw } = await mime.sendMail(message(institutionalSender, to, token));
    const response = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: raw.toString('base64url') }),
    });
    if (response.status === 401) cachedToken = undefined;
    if (!response.ok) throw failure('gmail_send', response.status);
  }

  return { provider: 'gmail_https', send };
}

function message(from, to, token) {
  return {
    from, to, subject: 'Código de recuperación de Radio Taxis Alberdi',
    text: 'Tu código de recuperación es ' + token + '. Vence en 10 minutos y se puede usar una sola vez. Si no lo solicitaste, ignorá este correo.',
    disableFileAccess: true, disableUrlAccess: true,
  };
}

function failure(stage, status) {
  return Object.assign(new Error('No se pudo enviar el correo de recuperación'), { mailStage: stage, httpStatus: status });
}

module.exports = { createRecoveryMail };
