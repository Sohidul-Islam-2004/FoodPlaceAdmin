// আসল API-র উপর একসাথে ব্যবহার, ডাটাবেস বিচ্ছিন্ন হওয়া ও সার্ভার restart-এর পরীক্ষা।
// শুধু নিজের কম্পিউটারের ফেলে-দেওয়ার-মতো MongoDB replica set-এ চলে:
//   MONGOD=/path/to/mongod node scripts/loadtest.js
// (নিজেই আলাদা mongod চালু করে; কোনো বাইরের ডাটাবেসে সংযোগ নেয় না)
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');

const APP = path.resolve(process.env.APP_DIR || path.join(__dirname, '..'));
const ROOT = path.join(__dirname, '..');
const MONGOD = process.env.MONGOD || 'mongod';
const DBPORT = 27666, PORT = 3999;
const URI = `mongodb://127.0.0.1:${DBPORT}/loadtest?replicaSet=rs0`;
const BASE = `http://127.0.0.1:${PORT}`;
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-load-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let mongod, server, conn, serverLog = '';
const results = [];
const report = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — ${detail}`); };

async function startMongo() {
  mongod = spawn(MONGOD, ['--dbpath', dbDir, '--port', String(DBPORT), '--bind_ip', '127.0.0.1', '--replSet', 'rs0', '--wiredTigerCacheSizeGB', '0.25', '--quiet'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      const c = await mongoose.createConnection(`mongodb://127.0.0.1:${DBPORT}/admin?directConnection=true`, { serverSelectionTimeoutMS: 500 }).asPromise();
      await c.db.admin().command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${DBPORT}` }] } }).catch(e => { if (e.codeName !== 'AlreadyInitialized') throw e; });
      for (let j = 0; j < 100 && !(await c.db.admin().command({ hello: 1 })).isWritablePrimary; j++) await sleep(200);
      await c.close();
      return;
    } catch { await sleep(300); }
  }
  throw new Error('mongod চালু হয়নি');
}
async function startServer() {
  server = spawn(process.execPath, ['src/server.js'], {
    cwd: APP,
    env: { PATH: process.env.PATH, PORT: String(PORT), MONGO_URI: URI, JWT_SECRET: 'loadtest-secret', ADMIN_USER: 'root', ADMIN_PASS: 'loadtest-root-password', MENU_DB_NAME: 'loadtest_menu' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', d => { serverLog += d; });
  server.stderr.on('data', d => { serverLog += d; });
  for (let i = 0; i < 100; i++) {
    if (serverLog.includes('MongoDB connected')) {
      const r = await fetch(BASE + '/health').catch(() => null);
      if (r && r.ok) return sleep(300);
    }
    await sleep(100);
  }
  throw new Error('সার্ভার চালু হয়নি:\n' + serverLog.slice(-2000));
}
const stop = (child, signal = 'SIGTERM') => new Promise(resolve => {
  if (!child || child.exitCode !== null || child.signalCode) return resolve(child && child.exitCode);
  child.once('exit', code => resolve(code));
  child.kill(signal);
});

async function call(url, method = 'GET', body, token, timeout = 60000) {
  const started = performance.now();
  try {
    const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    return { status: r.status, body: await r.json().catch(() => ({})), ms: performance.now() - started };
  } catch (error) {
    return { status: 0, body: { error: error.message }, ms: performance.now() - started };
  }
}
const must = async (...args) => {
  const r = await call(...args);
  if (r.status < 200 || r.status > 299) throw new Error(`${args[1] || 'GET'} ${args[0]} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

const MENU = [['ভাত', 30], ['ডাল', 20], ['মুরগি', 180], ['গরু', 220], ['মাছ', 150], ['বিরিয়ানি', 250], ['চা', 15], ['পরোটা', 12], ['কোক', 25], ['ফালুদা', 120]];
let n = 0;
const rid = () => `load-${Date.now().toString(36)}-${++n}`;
const pick = i => MENU[i % MENU.length];
const order = (i, extra = {}) => ({
  requestId: rid(), waiters: ['Load Waiter'], tableNo: String((i % 30) + 1),
  lines: [0, 1, 2].map(k => ({ name: pick(i + k)[0], price: pick(i + k)[1], qty: (k + i) % 3 + 1 })), ...extra
});
const expected = o => o.lines.reduce((s, l) => s + l.price * l.qty, 0);

async function seed() {
  const root = (await must('/super-admin/api/login', 'POST', { username: 'root', password: 'loadtest-root-password' })).token;
  await must('/super-admin/api/admins', 'POST', { name: 'Load Manager', username: 'loadmanager', password: 'loadtest-manager-password' }, root);
  const mgr = (await must('/manager/api/auth/login', 'POST', { username: 'loadmanager', password: 'loadtest-manager-password' })).token;
  const person = async (name, role, extra) => must('/manager/api/staff', 'POST', { name, role, salary: 12000, section: ['বাংলা রেস্টুরেন্ট'], ...extra }, mgr);
  const cashier = await person('Load Cashier', 'Cashier');
  await person('Load Waiter', 'Waiter', { show_in_pos: true });
  const pin = (await must('/manager/api/logins', 'GET', null, mgr)).find(l => l.staffId === cashier.staffId).pin;
  for (const [name, price] of MENU) await must('/manager/api/menu/items', 'POST', { name, category: 'খাবার', variants: [{ label: 'Full', price }] }, mgr);
  await must('/manager/api/cashier-edit-pin', 'PUT', { pin: '246810' }, mgr);
  const token = (await must('/cashier/api/auth/login', 'POST', { staffId: cashier.staffId, pin })).token;
  return { root, mgr, token };
}

const bills = () => conn.useDb('loadtest_menu').db.collection('bills');
const cpuSeconds = pid => { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return (+f[11] + +f[12]) / 100; };
const rssMB = pid => Math.round(+/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1] / 1024);
const opcount = async () => { const o = (await conn.db.admin().command({ serverStatus: 1 })).opcounters; return o.insert + o.query + o.update + o.delete + o.getmore + o.command; };
const pct = (list, p) => Math.round(list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] || 0);

async function workload(users, seconds, { token, mgr }, think) {
  const samples = [], created = [];
  const cpu0 = cpuSeconds(server.pid), db0 = cpuSeconds(mongod.pid), ops0 = await opcount(), start = Date.now();
  let peak = 0;
  const sampler = setInterval(() => { peak = Math.max(peak, rssMB(server.pid)); }, 250);
  await Promise.all(Array.from({ length: users }, async (_, u) => {
    for (let i = u; Date.now() - start < seconds * 1000; i += users) {
      const o = order(i);
      const r = await call('/cashier/api/bills', 'POST', o, token);
      samples.push(r);
      if (r.status === 200) created.push({ id: r.body._id, total: r.body.total, want: expected(o) });
      if (i % 4 === 0) samples.push(await call('/cashier/api/kot', 'GET', null, token));
      if (i % 25 === 0) samples.push(await call(`/cashier/api/bills?from=${new Date(start - 1000).toISOString()}&to=${new Date().toISOString()}`, 'GET', null, token));
      if (i % 50 === 0) samples.push(await call('/manager/api/daily/day/' + new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10), 'GET', null, mgr));
      if (think) await sleep(think * (0.5 + Math.random()));
    }
  }));
  clearInterval(sampler);
  const secs = (Date.now() - start) / 1000, ms = samples.map(s => s.ms);
  const stored = await bills().find({}, { projection: { total: 1, no: 1 } }).toArray();
  const byId = new Map(stored.map(b => [String(b._id), b]));
  return {
    users, seconds: Math.round(secs), requests: samples.length, ok: samples.filter(s => s.status === 200).length, failed: samples.filter(s => s.status !== 200).length,
    bills: created.length, lost: created.filter(c => !byId.has(c.id)).length, wrongTotals: created.filter(c => c.total !== c.want || byId.get(c.id)?.total !== c.want).length,
    duplicateNumbers: stored.length - new Set(stored.map(b => b.no)).size,
    p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99), max: Math.round(Math.max(...ms)),
    dbOpsPerSec: Math.round((await opcount() - ops0) / secs), appCpuPct: Math.round((cpuSeconds(server.pid) - cpu0) / secs * 100), dbCpuPct: Math.round((cpuSeconds(mongod.pid) - db0) / secs * 100), appPeakRssMB: peak
  };
}

async function main() {
  await startMongo();
  await startServer();
  conn = await mongoose.createConnection(URI).asPromise();
  const auth = await seed();
  const { token, mgr } = auth;
  const count = () => bills().countDocuments();

  // T1
  const orders = Array.from({ length: 10 }, (_, i) => order(i));
  const one = await Promise.all(orders.map(o => call('/cashier/api/bills', 'POST', o, token)));
  const rows = await bills().find().toArray();
  const wrong = one.filter((r, i) => r.body.total !== expected(orders[i])).length;
  report('T1 দশটি আলাদা বিল একসাথে', one.every(r => r.status === 200) && rows.length === 10 && new Set(rows.map(b => b.no)).size === 10 && !wrong,
    `সফল ${one.filter(r => r.status === 200).length}/10, সেভ ${rows.length}, আলাদা নম্বর ${new Set(rows.map(b => b.no)).size}, ভুল মোট ${wrong}`);

  // T2
  let before = await count();
  const same = order(3);
  const twins = await Promise.all(Array.from({ length: 20 }, () => call('/cashier/api/bills', 'POST', same, token)));
  twins.push(await call('/cashier/api/bills', 'POST', same, token));
  report('T2 একই অনুরোধ ২১ বার', (await count()) - before === 1 && new Set(twins.filter(r => r.status === 200).map(r => r.body._id)).size === 1 && twins.every(r => r.status === 200),
    `নতুন বিল ${(await count()) - before}, সফল উত্তর ${twins.filter(r => r.status === 200).length}/21`);

  // দাম কারচুপি
  before = await count();
  const cheat = order(2); cheat.lines[0].price = 1;
  const cheated = await call('/cashier/api/bills', 'POST', cheat, token);
  report('দাম বদলে পাঠানো বিল বাতিল', cheated.status === 409 && (await count()) === before, `status ${cheated.status}, নতুন বিল ${(await count()) - before}`);

  // কিচেন অর্ডার retry
  before = await count();
  const kot = { ...order(4), lines: order(4).lines.map(l => ({ ...l, kitchen: 'bangla' })) };
  const k = await Promise.all(Array.from({ length: 5 }, () => call('/cashier/api/kot', 'POST', kot, token)));
  const kb = await bills().findOne({ status: 'open' });
  report('একই কিচেন অর্ডার ৫ বার', (await count()) - before === 1 && kb?.kots.length === 1 && k.every(r => r.status === 200 && r.body.tickets.length === 1), `নতুন বিল ${(await count()) - before}, টিকেট ${kb?.kots.length}`);
  const lostThenSave = await call('/cashier/api/bills', 'POST', { ...kot, lines: kot.lines }, token);
  report('কিচেনের উত্তর হারিয়ে "সেভ"', lostThenSave.status === 200 && lostThenSave.body.status === 'paid' && (await count()) - before === 1, `status ${lostThenSave.status}, বিল ${(await count()) - before}`);

  // T3 (বিক্রিতে স্টক কমার ব্যবস্থা অ্যাপে নেই; মূল ভাণ্ডার ও ইনভেন্টরির একসাথে লেখা পরীক্ষা)
  const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  await must('/manager/api/mainstock/item', 'PUT', { name: 'Load Rice', unit: 'kg' }, mgr);
  const item = (await conn.db.collection('mainitems').findOne({ name: 'Load Rice' })).id;
  const buys = await Promise.all(Array.from({ length: 10 }, (_, i) => call('/manager/api/mainstock/purchase', 'PUT', { date: today, item, qty: i + 1, rate: 60 }, mgr)));
  const entries = await conn.db.collection('mainentries').find({ item, date: today }).toArray();
  report('T3a একই ক্রয় ১০ জন একসাথে', buys.every(r => r.status === 200) && entries.length === 1, `সফল ${buys.filter(r => r.status === 200).length}/10, ক্রয় রেকর্ড ${entries.length}`);
  await must('/manager/api/inventory/item', 'PUT', { section: 'tea', name: 'Load Sugar', unit: 'kg' }, mgr);
  const sid = (await must(`/manager/api/inventory?date=${today}&section=tea`, 'GET', null, mgr)).rows.find(r => r.name === 'Load Sugar').id;
  await must('/manager/api/inventory', 'PUT', { date: today, section: 'tea', id: sid, added: 10 }, mgr);
  let negative = 0;
  for (let round = 0; round < 10; round++) {
    await must('/manager/api/inventory', 'PUT', { date: today, section: 'tea', id: sid, added: 10, left: 1 }, mgr);
    await Promise.all([
      call('/manager/api/inventory', 'PUT', { date: today, section: 'tea', id: sid, left: 9 }, mgr),
      call('/manager/api/inventory', 'PUT', { date: today, section: 'tea', id: sid, added: 2 }, mgr)
    ]);
    const rec = await conn.db.collection('categorystocks').findOne({ item: sid, date: today });
    if (rec.left > rec.added) negative++;
  }
  report('T3b ইনভেন্টরি একসাথে বদল', negative === 0, `১০ রাউন্ডে ঋণাত্মক স্টক ${negative} বার`);

  // T4
  const target = (await bills().findOne({ status: 'paid' }));
  const authz = (await must(`/cashier/api/bills/${target._id}/edit-authorize`, 'POST', { managerPin: '246810' }, token)).editToken;
  const edit = q => ({ editToken: authz, rev: target.rev || 0, waiters: ['Load Waiter'], tableNo: '1', lines: [{ name: 'ভাত', price: 30, qty: q }] });
  const edits = await Promise.all([call(`/cashier/api/bills/${target._id}`, 'PUT', edit(20), token), call(`/cashier/api/bills/${target._id}`, 'PUT', edit(30), token)]);
  const after = await bills().findOne({ _id: target._id });
  report('T4a একই বিল দুজন সংশোধন', edits.map(r => r.status).sort().join() === '200,409' && after.edits.length === 1, `status ${edits.map(r => r.status)}, সংশোধন রেকর্ড ${after.edits.length}`);
  const day = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
  const sheet = await must('/manager/api/daily/day/' + day, 'GET', null, mgr);
  const saves = await Promise.all([1, 2].map(x => call('/manager/api/daily/day/' + day, 'PUT', { ...sheet.sheet, running: [{ label: 'বাজার', amount: x * 100 }], rev: sheet.rev }, mgr)));
  report('T4b একই হিসাব শিট দুজন সেভ', saves.map(r => r.status).sort().join() === '200,409', `status ${saves.map(r => r.status)}`);
  await must('/manager/api/daily/day/' + day, 'DELETE', null, mgr);
  report('মোছা শিটের কপি থাকে', (await conn.db.collection('sheethistories').countDocuments({ date: day, action: 'delete' })) === 1, 'sheethistories-এ delete কপি');

  // T5 (আলাদা payment রেকর্ড অ্যাপে নেই): হিসাবের সাথে বিল মেলানো, ডিলিট করা বিল বাদ
  const gone = await bills().findOne({ status: 'paid', _id: { $ne: target._id } });
  await must(`/cashier/api/bills/${gone._id}/hold`, 'PUT', { reason: 'ভুল' }, token);
  await must(`/cashier/api/bills/${gone._id}/void`, 'POST', { managerPin: '246810' }, token);
  const month = await must('/manager/api/daily/month?month=' + day.slice(0, 7), 'GET', null, mgr);
  const live = await bills().find({ status: 'paid', voidedAt: null }).toArray();
  const sum = live.reduce((s, b) => s + b.actualSell, 0);
  const sheetSum = month.reduce((s, d) => s + d.bangla, 0);
  report('T5 দৈনিক হিসাব = বিলের যোগফল (ডিলিট বাদে)', Math.abs(sum - sheetSum) < 0.01, `বিল ৳${sum}, হিসাব ৳${sheetSum}, ডিলিট করা বিল ৳${gone.actualSell}`);

  // T6: ডাটাবেস থেমে গেলে
  before = await count();
  const frozen = order(6);
  mongod.kill('SIGSTOP');
  const during = await call('/cashier/api/bills', 'POST', frozen, token, 8000);
  mongod.kill('SIGCONT');
  await sleep(4000);
  const again = await call('/cashier/api/bills', 'POST', frozen, token);
  report('T6a সেভের মাঝে ডাটাবেস সাড়া বন্ধ', during.status !== 200 && again.status === 200 && (await count()) - before === 1, `থামা অবস্থায় status ${during.status || 'timeout'}, retry ${again.status}, বিল ${(await count()) - before}`);
  before = await count();
  await stop(mongod, 'SIGKILL');
  await sleep(1500);
  const down = order(7);
  const offline = await call('/cashier/api/bills', 'POST', down, token, 20000);
  const ready = await call('/health/ready'), alive = await call('/health');
  await startMongo();
  let back;
  for (let i = 0; i < 30; i++) { back = await call('/cashier/api/bills', 'POST', down, token); if (back.status === 200) break; await sleep(1000); }
  report('T6b ডাটাবেস বন্ধ ও আবার চালু', offline.status >= 500 && ready.status === 503 && alive.status === 200 && back.status === 200 && (await count()) - before === 1,
    `বন্ধে ${offline.status}, ready ${ready.status}, live ${alive.status}, ফিরে ${back.status}, বিল ${(await count()) - before}`);

  // T7: সার্ভার restart (SIGTERM ও হঠাৎ SIGKILL)
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    before = await count();
    const batch = Array.from({ length: 40 }, (_, i) => order(i));
    const flying = batch.map((o, i) => sleep(i * 5).then(() => call('/cashier/api/bills', 'POST', o, token)));
    await sleep(100);
    const code = await stop(server, signal);
    const first = await Promise.all(flying);
    const committed = new Set((await bills().find({}, { projection: { _id: 1 } }).toArray()).map(b => String(b._id)));
    const falseSuccess = first.filter(r => r.status === 200 && !committed.has(r.body._id)).length;
    serverLog = '';
    await startServer();
    const retried = await Promise.all(batch.map(o => call('/cashier/api/bills', 'POST', o, token)));
    report(`T7 ${signal} চলার মাঝে`, falseSuccess === 0 && retried.every(r => r.status === 200) && (await count()) - before === 40 && (signal !== 'SIGTERM' || code === 0),
      `আগে সফল ${first.filter(r => r.status === 200).length}/40, মিথ্যা সফল ${falseSuccess}, retry সফল ${retried.filter(r => r.status === 200).length}/40, বিল ${(await count()) - before}${signal === 'SIGTERM' ? ', exit ' + code : ''}`);
  }

  // T8 ও ৫/১০ ব্যবহারকারী
  const load = [];
  for (const [users, think] of [[5, 1000], [10, 1000], [20, 1000], [20, 0]]) {
    await bills().deleteMany({});
    load.push({ think, ...(await workload(users, Number(process.env.SECONDS || 30), auth, think)) });
  }
  console.table(load);
  report('T8 চাপ পরীক্ষা: হারানো/দ্বিগুণ/ভুল মোট নেই', load.every(l => !l.lost && !l.duplicateNumbers && !l.wrongTotals && !l.failed), `মোট অনুরোধ ${load.reduce((a, l) => a + l.requests, 0)}, ব্যর্থ ${load.reduce((a, l) => a + l.failed, 0)}`);

  // সার্ভারের গোপন তথ্য ও স্বাস্থ্য পরীক্ষা
  const bad = await fetch(BASE + '/cashier/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  const badText = await bad.text();
  report('ভাঙা অনুরোধে stack trace নেই', bad.status === 400 && !/node_modules|\n\s+at /.test(badText), `status ${bad.status}`);
  const noAuth = await Promise.all([call('/cashier/api/bills'), call('/manager/api/staff'), call('/super-admin/api/storage')]);
  report('লগইন ছাড়া ঢোকা যায় না', noAuth.every(r => r.status === 401), `status ${noAuth.map(r => r.status)}`);
  const storage = await must('/super-admin/api/storage', 'GET', null, auth.root);
  report('storage রিপোর্ট', storage.percent >= 0 && storage.level === 'ok', `${storage.percent}%`);

  // ব্যাকআপ → আলাদা database-এ restore → মিলানো
  process.env.BACKUP_PASSPHRASE = 'loadtest-only-passphrase';
  process.env.MENU_DB_NAME = 'loadtest_menu';
  const { backup } = require(path.join(ROOT, 'scripts/backup'));
  const { restore, verify } = require(path.join(ROOT, 'scripts/restore'));
  const made = await backup(URI, path.join(dbDir, 'backups'));
  const counts = await restore(made.file, URI, '_restored');
  const sumOf = async name => (await conn.useDb(name).db.collection('bills').aggregate([{ $group: { _id: null, t: { $sum: '$total' }, n: { $sum: 1 } } }]).toArray())[0];
  const [a, b] = [await sumOf('loadtest_menu'), await sumOf('loadtest_menu_restored')];
  report('ব্যাকআপ restore হয় ও টাকা মেলে', a.n === b.n && a.t === b.t, `${Object.keys(counts).length} collection, বিল ${b.n}, মোট ৳${b.t}`);
  const refused = await restore(made.file, URI, '_restored').then(() => false, () => true);
  const damaged = Buffer.from(fs.readFileSync(made.file)); damaged[damaged.length - 40] ^= 1;
  fs.writeFileSync(made.file + '.bad', damaged);
  const rejected = await verify(made.file + '.bad').then(() => false, () => true);
  report('ভরা ডাটাবেসে restore ও নষ্ট ফাইল প্রত্যাখ্যান', refused && rejected, `ওভাররাইট আটকায় ${refused}, নষ্ট ফাইল ধরে ${rejected}`);

  const { reconcile } = require(path.join(ROOT, 'scripts/reconcile'));
  const rec = await reconcile(conn.useDb('loadtest'));
  const money = rec.issues.filter(i => ['SUBTOTAL', 'TOTAL', 'ACTUAL_SELL', 'DUPLICATE_NUMBER'].includes(i.kind));
  report('reconcile: টাকার অমিল নেই', money.length === 0, `বিল ${rec.totals.bills}, অমিল ${money.length}`);
  const { createIndexes } = require(path.join(ROOT, 'scripts/create-indexes'));
  await createIndexes(conn, true);
  const plan = await bills().find({ status: 'open', voidedAt: null }).explain('queryPlanner');
  report('index কিচেন query-তে ব্যবহার হয়', JSON.stringify(plan.queryPlanner.winningPlan).includes('open_bills'), 'winningPlan: open_bills');

  const s = await conn.useDb('loadtest_menu').db.collection('bills').stats?.().catch(() => null)
    || (await conn.useDb('loadtest_menu').db.command({ collStats: 'bills' }));
  console.log(`বিলের গড় আকার ${Math.round(s.avgObjSize)} bytes, index প্রতি বিল ${Math.round(s.totalIndexSize / s.count)} bytes (${s.count} বিল)`);
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (results.some(r => !r.ok)) process.exitCode = 1;
  console.log(`\n${process.exitCode ? 'অসম্পূর্ণ/ব্যর্থ: ' : ''}${results.filter(r => r.ok).length}/${results.length} পাস`);
  if (conn) await conn.close().catch(() => {});
  if (mongod) mongod.kill('SIGCONT');
  await stop(server); await stop(mongod);
  fs.rmSync(dbDir, { recursive: true, force: true });
});
