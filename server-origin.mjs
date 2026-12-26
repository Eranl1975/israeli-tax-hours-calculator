// Which browser requests the local parse server accepts.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** True only for http://localhost or http://127.0.0.1, on any port. */
export function isLocalOrigin(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname) && url.origin === origin;
  } catch {
    return false;
  }
}

/** True when the Host header names this machine (stops DNS rebinding). */
export function isLocalHost(host) {
  return isLocalOrigin(`http://${host}`) || isLocalOrigin(`http://${String(host).replace(/:80$/, '')}`);
}
