const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const script = fs.readFileSync(__dirname + '/session-bridge.html', 'utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];

async function check(token, response, expected, referrer = '', expectedOrigin = 'https://search.gatita.tech') {
  let sent;
  let authorization;
  const context = {
    URL,
    document: { referrer },
    localStorage: { getItem: () => token },
    fetch: async (_url, options) => {
      authorization = options.headers.Authorization;
      return { ok: true, json: async () => ({ user: response }) };
    },
    parent: { postMessage: (message, origin) => { sent = { message, origin }; } }
  };
  vm.runInNewContext(script, context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(authorization, token ? `Bearer ${token}` : undefined);
  assert.equal(sent.origin, expectedOrigin);
  assert.equal(sent.message.type, 'gatita-account');
  assert.equal(sent.message.user?.email, expected);
  assert.equal(JSON.stringify(sent).includes(token || 'impossible-token'), false);
}

const linksCode = fs.readFileSync(__dirname + '/session-links.js', 'utf8');
const linksContext = { window: {}, URL };
vm.runInNewContext(linksCode, linksContext);
const { safeAccountRedirect } = linksContext.window.GatitaSessionLinks;

assert.equal(
  safeAccountRedirect('https://news.gatita.tech/?article=around-224-people-missing-after-boat-incident-off-mauritania', 'https://gatita.tech'),
  'https://news.gatita.tech/?article=around-224-people-missing-after-boat-incident-off-mauritania'
);
assert.equal(safeAccountRedirect('https://search.gatita.tech/?q=test', 'https://gatita.tech'), 'https://search.gatita.tech/?q=test');
assert.equal(safeAccountRedirect('/index.html', 'https://gatita.tech'), '/index.html');
assert.equal(safeAccountRedirect('https://news.gatita.tech.evil.example/', 'https://gatita.tech'), '');
assert.equal(safeAccountRedirect('//evil.example/', 'https://gatita.tech'), '');

Promise.all([
  check('test-token', { id: '1', displayName: 'Test', email: 'test@example.com', privateField: 'secret' }, 'test@example.com'),
  check('news-token', { id: '2', displayName: 'Reader', email: 'reader@example.com' }, 'reader@example.com', 'https://news.gatita.tech/?article=test', 'https://news.gatita.tech'),
  check('evil-ref', { id: '3', displayName: 'Other', email: 'other@example.com' }, 'other@example.com', 'https://evil.example/', 'https://search.gatita.tech'),
  check('', null, undefined)
]).then(() => console.log('session bridge OK')).catch((error) => { console.error(error); process.exitCode = 1; });
