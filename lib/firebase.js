// Firebase Admin setup + a store adapter for gameops.js.
const admin = require('firebase-admin');

function init(){
  if (admin.apps.length) return admin.app();
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set. See README.');
  const creds = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  return admin.initializeApp({ credential: admin.credential.cert(creds) });
}

function makeStore(){
  init();
  const db = admin.firestore();
  const q = (base, coll, filters) => filters.reduce((acc, [f, op, v]) => acc.where(f, op, v), base.collection(coll));
  const rows = snap => snap.docs.map(d => ({ id: d.id, data: d.data() }));
  return {
    newId: coll => db.collection(coll).doc().id,
    transaction: fn => db.runTransaction(async t => {
      const writes = [];
      const tx = {
        get: async path => { const s = await t.get(db.doc(path)); return s.exists ? s.data() : null; },
        query: async (coll, filters) => rows(await t.get(q(db, coll, filters))),
        set: (path, data) => writes.push(() => t.set(db.doc(path), data)),
        update: (path, data) => writes.push(() => t.update(db.doc(path), data)),
        del: path => writes.push(() => t.delete(db.doc(path))),
      };
      const result = await fn(tx);
      writes.forEach(w => w()); // Firestore needs every read before the first write
      return result;
    }),
    query: async (coll, filters) => rows(await q(db, coll, filters).get()),
    deleteRecursive: path => db.recursiveDelete(db.doc(path)),
  };
}

async function uidFromRequest(req){
  init();
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return null;
  try { return (await admin.auth().verifyIdToken(m[1])).uid; } catch { return null; }
}

module.exports = { makeStore, uidFromRequest };
