import './polyfills.js';

// The require() calls stay inside functions so each library only runs when a plugin asks for it.
const load = {
  cheerio: () => require('cheerio-without-node-native'),
  crypto: () => require('crypto-js'),
};
const modules = {
  cheerio: load.cheerio,
  'cheerio-without-node-native': load.cheerio,
  'react-native-cheerio': load.cheerio,
  'crypto-js': load.crypto,
};

globalThis.require = (name) => {
  if (Object.prototype.hasOwnProperty.call(modules, name)) return modules[name]();
  throw new Error(`Module '${name}' is not available`);
};

// Nuvio also exposes both libraries as globals.
for (const [name, get] of [['cheerio', load.cheerio], ['CryptoJS', load.crypto]]) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get,
    set(value) {
      Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    },
  });
}
