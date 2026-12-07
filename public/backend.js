// Bridges the game to Firebase: auth, a small Firestore wrapper, and calls to the server API.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc as fdoc, collection as fcoll, query, where, orderBy, limit, onSnapshot, getDoc, getDocs, setDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const configured = !String(firebaseConfig.apiKey).includes('PASTE_ME');
let app, auth, fs;
if (configured) { app = initializeApp(firebaseConfig); auth = getAuth(app); fs = getFirestore(app); }

const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data() });
const wrapQuery = s => ({ docs: s.docs.map(wrapDoc), size: s.size, empty: s.empty });

function makeQuery(path, cons = []) {
  const build = () => query(fcoll(fs, path), ...cons);
  return {
    path,
    where: (f, op, v) => makeQuery(path, [...cons, where(f, op, v)]),
    orderBy: (f, d = 'asc') => makeQuery(path, [...cons, orderBy(f, d)]),
    limit: n => makeQuery(path, [...cons, limit(n)]),
    get: async () => wrapQuery(await getDocs(build())),
    onSnapshot: (next, err) => onSnapshot(build(), s => next(wrapQuery(s)), err),
  };
}
const db = {
  doc: path => ({
    path,
    get: async () => wrapDoc(await getDoc(fdoc(fs, path))),
    set: data => setDoc(fdoc(fs, path), data),
    onSnapshot: (next, err) => onSnapshot(fdoc(fs, path), s => next(wrapDoc(s)), err),
  }),
  collection: path => makeQuery(path),
};

const nameCache = {};
const backend = {
  configured,
  db,
  currentUser: () => auth && auth.currentUser,
  onAuth: cb => configured ? onAuthStateChanged(auth, cb) : cb(null),
  signInGuest: () => signInAnonymously(auth),
  signInGoogle: () => signInWithPopup(auth, new GoogleAuthProvider()),
  signOut: () => fbSignOut(auth),
  async myName() { const u = auth.currentUser; if (!u) return ''; const s = await getDoc(fdoc(fs, 'users/' + u.uid)); return s.exists() ? s.data().name : ''; },
  async setName(name) { const u = auth.currentUser; name = String(name).trim().slice(0, 40); await setDoc(fdoc(fs, 'users/' + u.uid), { name }); nameCache[u.uid] = name; },
  async profiles(ids) {
    const out = {};
    await Promise.all(ids.map(async id => {
      if (!(id in nameCache)) { try { const s = await getDoc(fdoc(fs, 'users/' + id)); nameCache[id] = s.exists() ? s.data().name : ''; } catch { nameCache[id] = ''; } }
      out[id] = { id, name: nameCache[id] };
    }));
    return out;
  },
  async api(body) {
    const token = await auth.currentUser.getIdToken();
    const r = await fetch('/api/game', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'The server didn’t respond. Try again.'); e.userMessage = j.error; throw e; }
    return j;
  },
};
window.backend = backend;
window.dispatchEvent(new Event('backend-ready'));
