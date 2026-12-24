// Talks to Firebase: the all-time leaderboard, and one room per race with up to eight players,
// each writing only their own data.
import { firebaseConfig } from './firebase-config.js';

export const TOP = 10;

// The all-time top ten: [{ id, name, d }], best first. Reading needs no account or library.
export async function topScores() {
  const reply = await fetch(`${firebaseConfig.databaseURL}/scores.json?orderBy="d"&limitToLast=${TOP}`);
  if (!reply.ok) throw new Error(`Leaderboard: ${reply.status}`);
  return Object.entries(await reply.json() || {}).map(([id, s]) => ({ id, name: s.name, d: s.d })).sort((a, b) => b.d - a.d);
}

// Everyone has one line on the board, tied to an unnamed account kept in this browser
let keeper;
export async function saveScore(name, d) {
  const [{ initializeApp }, auth, db] = await sdk();
  keeper ||= initializeApp(firebaseConfig, 'scores');
  let session;
  try { session = auth.initializeAuth(keeper, { persistence: auth.browserLocalPersistence }); } catch { session = auth.getAuth(keeper); }
  await session.authStateReady();
  const { uid } = session.currentUser ?? (await auth.signInAnonymously(session)).user;
  await db.set(db.ref(db.getDatabase(keeper), `scores/${uid}`), { name, d, at: db.serverTimestamp() });
  return uid;
}

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
export const PLACES = 8;
const sdk = () => Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-database.js'].map(file => import(SDK + file)));

// on: { players, race, pos, place } are called whenever that part of the room changes
export async function join(code, name, on) {
  const [{ initializeApp }, auth, db] = await sdk();
  const app = initializeApp(firebaseConfig);
  // An unnamed account per tab, so nobody has to sign up
  const session = auth.initializeAuth(app, { persistence: auth.browserSessionPersistence });
  await session.authStateReady();
  const { uid } = session.currentUser ?? (await auth.signInAnonymously(session)).user;
  const base = db.getDatabase(app), at = path => db.ref(base, `rooms/${code}/${path}`);

  let ahead = 0, place = null, me = { uid, name }, left = false;
  db.onValue(db.ref(base, '.info/serverTimeOffset'), s => { ahead = s.val() || 0; });

  async function sitDown() { // take the first free place
    const taken = (await db.get(at('players'))).val() || {};
    const mine = Object.keys(taken).find(k => taken[k].uid === uid);
    const order = [...Array(PLACES).keys()].map(String).filter(k => k === mine || !taken[k]);
    if (mine) order.sort((a, b) => (b === mine) - (a === mine));
    for (const k of order) {
      const ref = at(`players/${k}`);
      try {
        const { committed } = await db.runTransaction(ref, now => !now || now.uid === uid ? me : undefined, { applyLocally: false });
        if (!committed) continue;
      } catch { continue; }
      await db.onDisconnect(at(`pos/${k}`)).remove();
      await db.onDisconnect(ref).remove();
      return k;
    }
    return null;
  }

  // Runs at the start, and again whenever the connection comes back
  let ready, fail;
  const seated = new Promise((yes, no) => { ready = yes; fail = no; });
  db.onValue(db.ref(base, '.info/connected'), async s => {
    if (!s.val() || left) return;
    try {
      place = await sitDown();
      on.place(place);
      ready();
    } catch (err) { fail(err); }
  });
  await seated;
  if (place !== null) {
    db.onValue(at('players'), s => on.players(s.val() || {}));
    db.onValue(at('race'), s => on.race(s.val()));
    db.onValue(at('pos'), s => on.pos(s.val() || {}));
  }

  const update = change => {
    me = { ...me, ...change };
    for (const k in me) if (me[k] === null) delete me[k];
    return place === null ? null : db.set(at(`players/${place}`), me);
  };
  return {
    now: () => Date.now() + ahead,
    update,
    send: text => { if (place !== null) db.set(at(`pos/${place}`), text).catch(() => {}); },
    // Only one of several people pressing start at once wins; the rules refuse the others
    start: (n, seed, wait) => db.set(at('race'), { n, seed, at: Math.round(Date.now() + ahead + wait), by: place }),
    async leave() {
      left = true;
      if (place !== null) { await db.remove(at(`pos/${place}`)); await db.remove(at(`players/${place}`)); }
      db.goOffline(base);
    },
  };
}
