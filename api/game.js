// POST /api/game  { action, gid?, ... }  with  Authorization: Bearer <Firebase ID token>
const { run, OpError } = require('../lib/gameops.js');
const { makeStore, uidFromRequest } = require('../lib/firebase.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST.' }); }
  try {
    const uid = await uidFromRequest(req);
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const result = await run(makeStore(), uid, body);
    res.status(200).json(result);
  } catch (e) {
    if (e instanceof OpError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  }
};
