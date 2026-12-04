function apiOrigin(mode, rawUrl, allowProduction, runningDev) {
  const production = mode === 'production';
  if (!['development', 'test', 'production'].includes(mode) ||
      (production && (runningDev || allowProduction !== 'true'))) {
    throw new Error('Configurá explícitamente el entorno de la app Alberdi');
  }
  const match = typeof rawUrl === 'string' && rawUrl.match(/^(https?):\/\/(\[[A-Fa-f0-9:]+\]|[A-Za-z0-9.-]+)(?::([0-9]{1,5}))?\/?$/);
  if (!match) throw new Error('Configurá EXPO_PUBLIC_ALBERDI_API_URL con un origen HTTP o HTTPS');
  const [, protocol, hostname, port] = match;
  const octets = hostname.split('.');
  const ipv4 = octets.length === 4 && octets.every(octet => /^(0|[1-9][0-9]{0,2})$/.test(octet) && Number(octet) <= 255);
  const privateHost = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ||
    (ipv4 && /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(hostname));
  if ((port && (Number(port) < 1 || Number(port) > 65535)) ||
      (production ? protocol !== 'https' : !privateHost)) {
    throw new Error('EXPO_PUBLIC_ALBERDI_API_URL es incompatible con el entorno de la app');
  }
  return rawUrl.replace(/\/$/, '');
}

module.exports = { apiOrigin };
