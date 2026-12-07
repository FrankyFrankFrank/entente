// Daily job (see vercel.json): resolves every turn whose deadline has passed. Missing orders hold.
const { resolveOverdue } = require('../lib/gameops.js');
const { makeStore } = require('../lib/firebase.js');

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });
  try { const resolved = await resolveOverdue(makeStore()); res.status(200).json({ resolved }); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Cron failed.' }); }
};
