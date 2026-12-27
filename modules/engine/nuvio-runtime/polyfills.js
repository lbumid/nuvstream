// Globals that Nuvio plugins expect, on top of the native functions NuvioRuntime.kt registers:
// __sleep, __fetch, __fetchBody, __digestHex, __hmacHex, __aesHex, __pbkdf2Hex, __randomHex.
// Bundled by scripts/build-nuvio-runtime.mjs; run `npm run build:nuvio-runtime` after editing.
const g = globalThis;
g.global = g.window = g.self = g;

const noop = () => {};
g.console = { log: noop, info: noop, warn: noop, error: noop, debug: noop, trace: noop };

// ---- Timers ----
let timerId = 0;
const timers = new Set();
const sleep = (ms) => __sleep(Math.min(Math.max(Number(ms) || 0, 0), 60000));
g.setTimeout = (callback, ms, ...args) => {
  const id = ++timerId;
  timers.add(id);
  sleep(ms).then(() => {
    if (timers.delete(id)) callback(...args);
  });
  return id;
};
g.setInterval = (callback, ms, ...args) => {
  const id = ++timerId;
  timers.add(id);
  const tick = () =>
    sleep(Math.max(Number(ms) || 0, 1)).then(() => {
      if (!timers.has(id)) return;
      try {
        callback(...args);
      } finally {
        if (timers.has(id)) tick();
      }
    });
  tick();
  return id;
};
g.clearTimeout = g.clearInterval = (id) => void timers.delete(id);
g.setImmediate = (callback, ...args) => g.setTimeout(callback, 0, ...args);
g.clearImmediate = g.clearTimeout;
if (typeof g.queueMicrotask !== 'function') g.queueMicrotask = (f) => void Promise.resolve().then(f);

// ---- Bytes, base64 and text ----
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

g.btoa = (input) => {
  const s = String(input);
  let out = '';
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i);
    const b = s.charCodeAt(i + 1);
    const c = s.charCodeAt(i + 2);
    if (a > 255 || b > 255 || c > 255) throw new Error('InvalidCharacterError');
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < s.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < s.length ? B64[c & 63] : '=';
  }
  return out;
};

g.atob = (input) => {
  const s = String(input).replace(/\s+/g, '').replace(/=+$/, '');
  let out = '';
  let bits = 0;
  let size = 0;
  for (const ch of s) {
    const value = B64.indexOf(ch);
    if (value < 0) continue;
    bits = ((bits << 6) | value) & 0xffffff;
    size += 6;
    if (size >= 8) {
      size -= 8;
      out += String.fromCharCode((bits >> size) & 255);
    }
  }
  return out;
};

const toBytes = (data) => {
  if (data == null) return new Uint8Array(0);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return Uint8Array.from(data);
};
const binaryToBytes = (s) => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
const bytesToBinary = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4096) out += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return out;
};
const toHex = (data) => {
  let out = '';
  for (const b of toBytes(data)) out += (b < 16 ? '0' : '') + b.toString(16);
  return out;
};
const fromHex = (hex) => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
};

g.TextEncoder = class TextEncoder {
  encoding = 'utf-8';
  encode(input = '') {
    return binaryToBytes(unescape(encodeURIComponent(String(input))));
  }
};

g.TextDecoder = class TextDecoder {
  constructor(label = 'utf-8') {
    this.encoding = String(label).toLowerCase();
  }
  decode(data) {
    const bytes = toBytes(data);
    if (/^(latin1|iso-8859-1|windows-1252|ascii|us-ascii)$/.test(this.encoding)) return bytesToBinary(bytes);
    let out = '';
    let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    while (i < bytes.length) {
      const b = bytes[i++];
      if (b < 0x80) {
        out += String.fromCharCode(b);
        continue;
      }
      const extra = b >= 0xf0 && b < 0xf5 ? 3 : b >= 0xe0 && b < 0xf0 ? 2 : b >= 0xc2 && b < 0xe0 ? 1 : 0;
      let code = extra === 3 ? b & 7 : extra === 2 ? b & 15 : b & 31;
      let read = 0;
      while (read < extra && (bytes[i] & 0xc0) === 0x80) {
        code = (code << 6) | (bytes[i++] & 63);
        read++;
      }
      out += extra === 0 || read < extra || code > 0x10ffff ? '\ufffd' : String.fromCodePoint(code);
    }
    return out;
  }
};

// ---- URL ----
const decodeForm = (s) => {
  const text = s.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const encodeForm = (s) => encodeURIComponent(s).replace(/%20/g, '+');

g.URLSearchParams = class URLSearchParams {
  constructor(init) {
    this._entries = [];
    if (typeof init === 'string') {
      for (const part of init.replace(/^\?/, '').split('&')) {
        if (!part) continue;
        const eq = part.indexOf('=');
        this._entries.push([
          decodeForm(eq < 0 ? part : part.slice(0, eq)),
          eq < 0 ? '' : decodeForm(part.slice(eq + 1)),
        ]);
      }
    } else if (init && typeof init[Symbol.iterator] === 'function') {
      for (const [k, v] of init) this._entries.push([String(k), String(v)]);
    } else if (init) {
      for (const k of Object.keys(init)) this._entries.push([k, String(init[k])]);
    }
  }
  get(k) {
    const found = this._entries.find((e) => e[0] === k);
    return found ? found[1] : null;
  }
  getAll(k) {
    return this._entries.filter((e) => e[0] === k).map((e) => e[1]);
  }
  has(k) {
    return this._entries.some((e) => e[0] === k);
  }
  set(k, v) {
    const at = this._entries.findIndex((e) => e[0] === k);
    if (at < 0) return this.append(k, v);
    this._entries = this._entries.filter((e, i) => i === at || e[0] !== k);
    this._entries[at] = [k, String(v)];
  }
  append(k, v) {
    this._entries.push([String(k), String(v)]);
  }
  delete(k) {
    this._entries = this._entries.filter((e) => e[0] !== k);
  }
  sort() {
    this._entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  forEach(f) {
    this._entries.forEach(([k, v]) => f(v, k, this));
  }
  keys() {
    return this._entries.map((e) => e[0])[Symbol.iterator]();
  }
  values() {
    return this._entries.map((e) => e[1])[Symbol.iterator]();
  }
  entries() {
    return this._entries.map((e) => [...e])[Symbol.iterator]();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
  toString() {
    return this._entries.map(([k, v]) => `${encodeForm(k)}=${encodeForm(v)}`).join('&');
  }
};

const resolvePath = (path) => {
  const out = [];
  const parts = path.split('/').slice(1);
  parts.forEach((part, i) => {
    const last = i === parts.length - 1;
    if (part === '..') {
      out.pop();
      if (last) out.push('');
    } else if (part === '.') {
      if (last) out.push('');
    } else out.push(part);
  });
  return `/${out.join('/')}`;
};

g.URL = class URL {
  constructor(input, base) {
    let raw = String(input).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      if (base == null) throw new TypeError(`Invalid URL: ${raw}`);
      const b = new URL(String(base));
      if (raw.startsWith('//')) raw = b.protocol + raw;
      else if (raw.startsWith('/')) raw = b._authority + raw;
      else if (raw.startsWith('?')) raw = b._authority + b.pathname + raw;
      else if (raw.startsWith('#') || raw === '') raw = b._authority + b.pathname + b.search + raw;
      else raw = b._authority + b.pathname.replace(/[^/]*$/, '') + raw;
    }
    const m = raw.match(/^([a-z][a-z0-9+.-]*:)\/\/(?:([^/?#@]*)@)?([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i);
    if (!m || !m[3]) throw new TypeError(`Invalid URL: ${raw}`);
    this.protocol = m[1].toLowerCase();
    const [user = '', password = ''] = (m[2] || '').split(':');
    this.username = user;
    this.password = password;
    const [, hostname, port] = m[3].match(/^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/) || [null, m[3], ''];
    this.hostname = hostname.toLowerCase();
    const standard = { 'http:': '80', 'https:': '443' }[this.protocol];
    this.port = port && port !== standard ? port : '';
    this.pathname = resolvePath(m[4] || '/').replace(/ /g, '%20');
    this.hash = m[6] && m[6] !== '#' ? m[6] : '';
    this._search = m[5] && m[5] !== '?' ? m[5].replace(/ /g, '%20') : '';
    this._params = new URLSearchParams(this._search);
    this._initial = this._params.toString();
  }
  get host() {
    return this.hostname + (this.port ? `:${this.port}` : '');
  }
  get origin() {
    return `${this.protocol}//${this.host}`;
  }
  get _authority() {
    const login = this.username ? `${this.username}${this.password ? `:${this.password}` : ''}@` : '';
    return `${this.protocol}//${login}${this.host}`;
  }
  get searchParams() {
    return this._params;
  }
  // Keeps the original query text unless the plugin changed searchParams.
  get search() {
    const now = this._params.toString();
    if (now === this._initial) return this._search;
    return now ? `?${now}` : '';
  }
  set search(value) {
    const text = String(value).replace(/^\?/, '');
    this._search = text ? `?${text}` : '';
    this._params = new URLSearchParams(text);
    this._initial = this._params.toString();
  }
  get href() {
    return this._authority + this.pathname + this.search + this.hash;
  }
  toString() {
    return this.href;
  }
  toJSON() {
    return this.href;
  }
};

// ---- Abort ----
g.AbortSignal = class AbortSignal {
  aborted = false;
  reason = undefined;
  onabort = null;
  _listeners = [];
  addEventListener(type, f) {
    if (type === 'abort') this._listeners.push(f);
  }
  removeEventListener(type, f) {
    this._listeners = this._listeners.filter((l) => l !== f);
  }
  throwIfAborted() {
    if (this.aborted) throw this.reason;
  }
  _abort(reason) {
    if (this.aborted) return;
    this.aborted = true;
    if (reason === undefined) {
      reason = new Error('This operation was aborted');
      reason.name = 'AbortError';
    }
    this.reason = reason;
    const event = { type: 'abort', target: this };
    if (this.onabort) this.onabort(event);
    for (const f of [...this._listeners]) f.call(this, event);
  }
  static timeout(ms) {
    const signal = new AbortSignal();
    g.setTimeout(() => {
      const error = new Error('The operation timed out');
      error.name = 'TimeoutError';
      signal._abort(error);
    }, ms);
    return signal;
  }
};
g.AbortController = class AbortController {
  signal = new g.AbortSignal();
  abort(reason) {
    this.signal._abort(reason);
  }
};

// ---- fetch ----
g.Headers = class Headers {
  constructor(init) {
    this._map = {};
    if (!init) return;
    if (init instanceof Headers) Object.assign(this._map, init._map);
    else if (typeof init[Symbol.iterator] === 'function') for (const [k, v] of init) this.append(k, v);
    else for (const k of Object.keys(init)) this.append(k, init[k]);
  }
  append(k, v) {
    const old = this.get(k);
    this.set(k, old === null ? v : `${old}, ${v}`);
  }
  set(k, v) {
    this._map[String(k).toLowerCase()] = [String(k), String(v)];
  }
  get(k) {
    const found = this._map[String(k).toLowerCase()];
    return found ? found[1] : null;
  }
  has(k) {
    return this.get(k) !== null;
  }
  delete(k) {
    delete this._map[String(k).toLowerCase()];
  }
  forEach(f) {
    for (const [k, v] of this) f(v, k, this);
  }
  keys() {
    return Object.keys(this._map)[Symbol.iterator]();
  }
  values() {
    return Object.values(this._map).map((e) => e[1])[Symbol.iterator]();
  }
  entries() {
    return Object.keys(this._map).map((k) => [k, this._map[k][1]])[Symbol.iterator]();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
};

g.fetch = async (input, options = {}) => {
  const url = String(input && input.url ? input.url : input);
  const signal = options.signal;
  if (signal && signal.aborted) throw signal.reason;
  const headers = new Headers(options.headers);
  let body = options.body == null ? null : options.body;
  let binary = false;
  if (body instanceof URLSearchParams) {
    if (!headers.has('content-type')) {
      headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
    }
    body = body.toString();
  } else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    body = g.btoa(bytesToBinary(toBytes(body)));
    binary = true;
  } else if (body !== null) body = String(body);

  const sent = {};
  for (const [name, value] of Object.values(headers._map)) sent[name] = value;
  const request = __fetch(
    JSON.stringify({
      url,
      method: String(options.method || 'GET').toUpperCase(),
      headers: sent,
      body,
      binary,
      manualRedirect: options.redirect === 'manual',
    }),
  );
  const raw = await (signal
    ? Promise.race([request, new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))])
    : request);
  const r = JSON.parse(raw);
  const response = {
    ok: r.status >= 200 && r.status < 300,
    status: r.status,
    statusText: r.statusText,
    url: r.url,
    redirected: r.url !== url,
    headers: new Headers(r.headers),
    text: async () => r.body,
    json: async () => JSON.parse(r.body),
    arrayBuffer: async () => binaryToBytes(g.atob(__fetchBody(r.id))).buffer,
    clone: () => response,
  };
  return response;
};

// ---- Crypto ----
g.nuvstreamCrypto = {
  sha256: (s) => __digestHex('SHA-256', toHex(new TextEncoder().encode(s))),
  sha1: (s) => __digestHex('SHA-1', toHex(new TextEncoder().encode(s))),
  md5: (s) => __digestHex('MD5', toHex(new TextEncoder().encode(s))),
  hmacSha256: (key, s) =>
    __hmacHex('SHA-256', toHex(new TextEncoder().encode(key)), toHex(new TextEncoder().encode(s))),
};

const nameOf = (algorithm) => String((algorithm && algorithm.name) || algorithm).toUpperCase();
const buffer = (hex) => fromHex(hex).buffer;
const aes = (encrypt, algorithm, key, data) => {
  const name = nameOf(algorithm);
  if (!['AES-CBC', 'AES-GCM', 'AES-CTR'].includes(name)) throw new Error(`Unsupported algorithm: ${name}`);
  return buffer(
    __aesHex(
      encrypt,
      name,
      toHex(key._bytes),
      toHex(algorithm.iv || algorithm.counter),
      toHex(data),
      toHex(algorithm.additionalData),
      algorithm.tagLength || 128,
    ),
  );
};
const makeKey = (bytes, algorithm, extractable, usages) => ({
  type: 'secret',
  algorithm: typeof algorithm === 'string' ? { name: algorithm } : algorithm,
  extractable,
  usages,
  _bytes: bytes,
});

g.crypto = {
  getRandomValues(array) {
    toBytes(array).set(fromHex(__randomHex(array.byteLength)));
    return array;
  },
  randomUUID() {
    const b = fromHex(__randomHex(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    return toHex(b).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  },
  subtle: {
    digest: async (algorithm, data) => buffer(__digestHex(nameOf(algorithm), toHex(data))),
    async importKey(format, data, algorithm, extractable, usages) {
      if (format === 'raw') return makeKey(toBytes(data).slice(), algorithm, extractable, usages);
      if (format === 'jwk' && data.kty === 'oct') {
        const raw = g.atob(data.k.replace(/-/g, '+').replace(/_/g, '/'));
        return makeKey(binaryToBytes(raw), algorithm, extractable, usages);
      }
      throw new Error(`Unsupported key format: ${format}`);
    },
    async exportKey(format, key) {
      if (format !== 'raw') throw new Error(`Unsupported key format: ${format}`);
      return key._bytes.slice().buffer;
    },
    encrypt: async (algorithm, key, data) => aes(true, algorithm, key, data),
    decrypt: async (algorithm, key, data) => aes(false, algorithm, key, data),
    async sign(algorithm, key, data) {
      if (nameOf(algorithm) !== 'HMAC') throw new Error(`Unsupported algorithm: ${nameOf(algorithm)}`);
      return buffer(__hmacHex(nameOf(key.algorithm.hash), toHex(key._bytes), toHex(data)));
    },
    async verify(algorithm, key, signature, data) {
      return toHex(await g.crypto.subtle.sign(algorithm, key, data)) === toHex(signature);
    },
    async deriveBits(algorithm, key, bits) {
      if (nameOf(algorithm) !== 'PBKDF2') throw new Error(`Unsupported algorithm: ${nameOf(algorithm)}`);
      return buffer(
        __pbkdf2Hex(nameOf(algorithm.hash), toHex(key._bytes), toHex(algorithm.salt), algorithm.iterations, bits),
      );
    },
    async deriveKey(algorithm, key, derived, extractable, usages) {
      const bits = await g.crypto.subtle.deriveBits(algorithm, key, derived.length || 256);
      return makeKey(new Uint8Array(bits), derived, extractable, usages);
    },
  },
};
