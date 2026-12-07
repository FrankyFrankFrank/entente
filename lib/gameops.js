// Server-side game operations. Database-agnostic: works with any `store` that implements
//   store.transaction(async tx => ...)   tx.get(path) -> data|null, tx.query(coll, filters) -> [{id,data}],
//                                        tx.set(path,data), tx.update(path,fields), tx.del(path)
//   store.newId(coll) -> string,  store.deleteRecursive(path),  store.query(coll, filters)
// All game-state changes go through here, so players can never edit the board or read others' orders.
const Engine = require('../public/engine.js');
const POWERS = Engine.POWERS;
const DAY = 864e5;

class OpError extends Error { constructor(status, message){ super(message); this.status = status; } }
const bad = (m) => { throw new OpError(400, m); };
const forbid = (m) => { throw new OpError(403, m); };

function emptySeats(){ const s = {}; POWERS.forEach(p => s[p] = null); return s; }
function checkPower(p){ if (!POWERS.includes(p)) bad('Unknown power.'); }

async function loadGame(tx, gid){
  if (typeof gid !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(gid)) bad('Unknown game.');
  const g = await tx.get(`games/${gid}`);
  if (!g) throw new OpError(404, 'This game no longer exists.');
  return g;
}

// Resolve the current phase. `byUid` null means a scheduled job (deadline passed).
async function resolveIn(tx, gid, { force = false, byUid = null } = {}){
  const g = await loadGame(tx, gid);
  if (g.status !== 'active') return { resolved: false, reason: 'not active' };
  if (force && byUid && g.createdBy !== byUid) forbid('Only the game’s creator can force a turn.');
  const pk = g.phaseKey;
  const readiness = await tx.query(`games/${gid}/readiness`, [['phaseKey', '==', pk]]);
  const orders = await tx.query(`games/${gid}/orders`, [['phaseKey', '==', pk]]);
  const ready = {}; readiness.forEach(({data}) => { if (data.ready && g.seats[data.power] === data.by) ready[data.power] = true; });
  const needed = Engine.powersToAct(g.state).filter(p => g.seats[p]);
  if (!force && needed.some(p => !ready[p])) return { resolved: false, reason: 'waiting', waiting: needed.filter(p => !ready[p]) };
  // only count orders written by the player currently holding that seat
  const docs = {}; orders.forEach(({data}) => { if (g.seats[data.power] && g.seats[data.power] === data.by) docs[data.power] = data; });
  const merged = {};
  if (g.state.type === 'adjustments'){ for (const p in docs) merged[p] = Array.isArray(docs[p].adj) ? docs[p].adj : []; }
  else for (const p in docs) for (const k in (docs[p].orders || {})) merged[k] = { ...docs[p].orders[k], power: p };
  const { state: ns, report } = Engine.advance(g.state, merged);
  const n = g.turn || 0;
  const finished = ns.type === 'finished';
  tx.set(`games/${gid}/history/${pk}`, clean({ phaseKey: pk, label: Engine.phaseLabel(g.state), n, state: g.state, orders: merged, report }));
  tx.update(`games/${gid}`, clean({ state: ns, phaseKey: finished ? pk + 'X' : Engine.phaseKey(ns), status: finished ? 'finished' : 'active',
    lastReport: report, lastLabel: Engine.phaseLabel(g.state), lastPhaseKey: pk, turn: n + 1, phaseStartedAt: Date.now() }));
  return { resolved: true, phaseKey: Engine.phaseKey(ns) };
}
// Firestore rejects `undefined`; strip it.
function clean(x){ return JSON.parse(JSON.stringify(x)); }

async function run(store, uid, body){
  if (!uid) throw new OpError(401, 'Sign in first.');
  const { action, gid } = body || {};
  switch (action){
    case 'create': {
      const name = String(body.name || '').trim().slice(0, 60) || 'Untitled game';
      const turnDays = [1, 2, 3, 7].includes(+body.turnDays) ? +body.turnDays : 2;
      const id = store.newId('games');
      await store.transaction(async tx => { tx.set(`games/${id}`, { name, createdBy: uid, createdAt: Date.now(), status: 'lobby', seats: emptySeats(), turnDays }); });
      return { id };
    }
    case 'take': return store.transaction(async tx => {
      checkPower(body.power); const g = await loadGame(tx, gid);
      if (g.status === 'finished') bad('This game is over.');
      if (g.seats[body.power]) bad('Someone already holds that seat.');
      tx.update(`games/${gid}`, { seats: { ...g.seats, [body.power]: uid } }); return { ok: true };
    });
    case 'leave': return store.transaction(async tx => {
      checkPower(body.power); const g = await loadGame(tx, gid);
      const holder = g.seats[body.power];
      if (holder !== uid && g.createdBy !== uid) forbid('You can only leave your own seat.');
      tx.update(`games/${gid}`, { seats: { ...g.seats, [body.power]: null } }); return { ok: true };
    });
    case 'start': return store.transaction(async tx => {
      const g = await loadGame(tx, gid);
      if (g.createdBy !== uid) forbid('Only the game’s creator can start it.');
      if (g.status !== 'lobby') bad('This game has already started.');
      if (Object.values(g.seats).filter(Boolean).length < 2) bad('At least 2 players need seats.');
      const st = Engine.initialState();
      tx.update(`games/${gid}`, { status: 'active', state: st, phaseKey: Engine.phaseKey(st), turn: 0, phaseStartedAt: Date.now(), lastReport: null });
      return { ok: true };
    });
    case 'draw': return store.transaction(async tx => {
      const g = await loadGame(tx, gid);
      if (g.createdBy !== uid) forbid('Only the game’s creator can declare a draw.');
      if (g.status !== 'active') bad('This game isn’t in progress.');
      tx.update(`games/${gid}`, { status: 'finished', draw: true }); return { ok: true };
    });
    case 'delete': {
      const g = await store.transaction(tx => loadGame(tx, gid));
      if (g.createdBy !== uid) forbid('Only the game’s creator can delete it.');
      await store.deleteRecursive(`games/${gid}`); return { ok: true };
    }
    case 'resolve': return store.transaction(tx => resolveIn(tx, gid, { force: !!body.force, byUid: uid }));
    default: bad('Unknown action.');
  }
}

// Scheduled job: force-resolve every game whose turn deadline has passed.
async function resolveOverdue(store, now = Date.now()){
  const active = await store.query('games', [['status', '==', 'active']]);
  const done = [];
  for (const { id, data } of active){
    if (!data.phaseStartedAt || now < data.phaseStartedAt + (data.turnDays || 2) * DAY) continue;
    try { const r = await store.transaction(tx => resolveIn(tx, id, { force: true, byUid: null })); if (r.resolved) done.push(id); }
    catch (e){ console.error('overdue resolve failed', id, e); }
  }
  return done;
}

module.exports = { run, resolveOverdue, OpError };
