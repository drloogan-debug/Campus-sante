'use strict';
// Campus Santé — plateforme de formation continue pour les professionnels de santé.
// Serveur autonome : comptes propres (e-mail + mot de passe), SQLite, fichiers sur disque.
const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const JSZip = require('jszip');

const PORT = +process.env.PORT || 3000;
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UP = path.join(DATA, 'uploads');
const SECURE = process.env.COOKIE_SECURE === '1';
fs.mkdirSync(UP, { recursive: true });

/* ------------------------------------------------------------------ base de données */
const db = new DatabaseSync(path.join(DATA, 'campus.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'participant', profession TEXT DEFAULT '', service TEXT DEFAULT '', active INTEGER DEFAULT 1,
  created_at INTEGER, last_login INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS resets(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS modules(id INTEGER PRIMARY KEY, title TEXT NOT NULL, theme TEXT DEFAULT '', description TEXT DEFAULT '',
  objectives TEXT DEFAULT '', duration REAL DEFAULT 1, pass INTEGER DEFAULT 70, randomize INTEGER DEFAULT 0, time_limit INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 0, followup_days INTEGER DEFAULT 30, open INTEGER DEFAULT 1, status TEXT DEFAULT 'brouillon',
  pre TEXT DEFAULT '[]', post TEXT DEFAULT '[]', created_by INTEGER, created_at INTEGER, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS supports(id INTEGER PRIMARY KEY, module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE, position INTEGER DEFAULT 0,
  title TEXT, kind TEXT, file TEXT, original TEXT, original_name TEXT, slides TEXT, size INTEGER);
CREATE TABLE IF NOT EXISTS assignments(id INTEGER PRIMARY KEY, module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE,
  target_type TEXT, target_value TEXT, due_date TEXT);
CREATE TABLE IF NOT EXISTS progress(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE,
  started_at INTEGER, pre TEXT, seen TEXT DEFAULT '{}', post TEXT, eval TEXT, followup TEXT, completed_at INTEGER, cert_code TEXT UNIQUE,
  updated_at INTEGER, PRIMARY KEY(user_id, module_id));
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, module_id INTEGER REFERENCES modules(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, parent_id INTEGER, body TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);`);
const q = (sql) => db.prepare(sql);
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const now = () => Date.now();
const DEFAULTS = { orgName: 'Campus Santé', allowSignup: true, yearlyHours: 20,
  professions: ['Médecin', 'Pharmacien·ne', 'Infirmier·ère', 'Sage-femme', 'Technicien·ne de laboratoire', 'Aide-soignant·e', 'Agent de santé communautaire', 'Autre'] };
function settings() { const s = { ...DEFAULTS }; for (const r of q('SELECT key,value FROM settings').all()) s[r.key] = J(r.value, s[r.key]); return s; }

/* ------------------------------------------------------------------ sécurité */
function hashPass(p) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(p, salt, 64); return salt.toString('hex') + ':' + h.toString('hex'); }
function checkPass(p, stored) { const [s, h] = String(stored).split(':'); if (!s || !h) return false;
  const c = crypto.scryptSync(p, Buffer.from(s, 'hex'), 64); return crypto.timingSafeEqual(c, Buffer.from(h, 'hex')); }
const token = (n = 32) => crypto.randomBytes(n).toString('base64url');
const certCode = () => Array.from(crypto.randomBytes(10), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '');
const strongPass = p => typeof p === 'string' && p.length >= 8;
const attempts = new Map();
function limited(key) { const t = now(), a = (attempts.get(key) || []).filter(x => t - x < 15 * 60e3); attempts.set(key, a); return a.length >= 10; }
function hit(key) { attempts.get(key)?.push(now()) ?? attempts.set(key, [now()]); }

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; media-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" });
  next();
});
app.use(express.json({ limit: '2mb' }));
function cookies(req) { const o = {}; for (const p of (req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } return o; }
function setSession(res, uid) { const t = token(); q('INSERT INTO sessions VALUES(?,?,?)').run(t, uid, now() + 30 * 864e5);
  res.cookie('cs_session', t, { httpOnly: true, sameSite: 'lax', secure: SECURE, maxAge: 30 * 864e5, path: '/' }); }
app.use((req, res, next) => {
  const t = cookies(req).cs_session;
  if (t) { const u = q(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1`).get(t, now()); if (u) { req.user = u; req.token = t; } }
  // Protection CSRF : toute requête d'écriture doit porter l'en-tête ajouté par l'application.
  if (req.path.startsWith('/api/') && !['GET', 'HEAD'].includes(req.method) && req.get('X-Requested-With') !== 'campus') return res.status(403).json({ error: 'Requête refusée.' });
  next();
});
const auth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Connexion requise.' });
const role = (...r) => (req, res, next) => req.user && r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Accès réservé.' });
const staff = role('admin', 'formateur');
const pubUser = u => u && ({ id: u.id, email: u.email, name: u.name, role: u.role, profession: u.profession, service: u.service, active: !!u.active, created_at: u.created_at, last_login: u.last_login });
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => { console.error(e); res.status(500).json({ error: 'Erreur serveur.' }); });

/* ------------------------------------------------------------------ comptes */
const userCount = () => q('SELECT COUNT(*) n FROM users').get().n;
app.get('/api/config', (req, res) => { const s = settings(); res.json({ orgName: s.orgName, allowSignup: !!s.allowSignup, professions: s.professions, yearlyHours: s.yearlyHours, needsSetup: userCount() === 0 }); });
app.get('/api/me', (req, res) => res.json({ user: pubUser(req.user) || null }));
function cleanProfile(b) { return { name: String(b.name || '').trim().slice(0, 120), profession: String(b.profession || '').trim().slice(0, 80), service: String(b.service || '').trim().slice(0, 120) }; }
app.post('/api/setup', (req, res) => {
  if (userCount() > 0) return res.status(403).json({ error: 'La plateforme est déjà initialisée.' });
  const b = req.body, p = cleanProfile(b), email = String(b.email || '').trim().toLowerCase();
  if (!p.name || !validEmail(email) || !strongPass(b.password)) return res.status(400).json({ error: 'Nom, e-mail valide et mot de passe de 8 caractères minimum requis.' });
  if (b.orgName) q('INSERT OR REPLACE INTO settings VALUES(?,?)').run('orgName', JSON.stringify(String(b.orgName).slice(0, 120)));
  const r = q('INSERT INTO users(email,name,pass,role,profession,service,created_at) VALUES(?,?,?,?,?,?,?)').run(email, p.name, hashPass(b.password), 'admin', p.profession, p.service, now());
  setSession(res, r.lastInsertRowid); res.json({ ok: true });
});
app.post('/api/register', (req, res) => {
  if (!settings().allowSignup) return res.status(403).json({ error: 'Les inscriptions sont fermées : contactez votre administrateur.' });
  const b = req.body, p = cleanProfile(b), email = String(b.email || '').trim().toLowerCase();
  if (limited('reg:' + req.ip)) return res.status(429).json({ error: 'Trop de tentatives, réessayez plus tard.' });
  hit('reg:' + req.ip);
  if (!p.name || !validEmail(email) || !strongPass(b.password)) return res.status(400).json({ error: 'Nom, e-mail valide et mot de passe de 8 caractères minimum requis.' });
  if (q('SELECT 1 FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'Un compte existe déjà avec cet e-mail.' });
  const r = q('INSERT INTO users(email,name,pass,role,profession,service,created_at,last_login) VALUES(?,?,?,?,?,?,?,?)').run(email, p.name, hashPass(b.password), 'participant', p.profession, p.service, now(), now());
  setSession(res, r.lastInsertRowid); res.json({ ok: true });
});
app.post('/api/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), key = 'login:' + req.ip + ':' + email;
  if (limited(key)) return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
  const u = q('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !checkPass(String(req.body.password || ''), u.pass)) { hit(key); return res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' }); }
  if (!u.active) return res.status(403).json({ error: 'Compte désactivé : contactez votre administrateur.' });
  q('UPDATE users SET last_login=? WHERE id=?').run(now(), u.id); setSession(res, u.id); res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { if (req.token) q('DELETE FROM sessions WHERE token=?').run(req.token); res.clearCookie('cs_session', { path: '/' }); res.json({ ok: true }); });
app.put('/api/me', auth, (req, res) => { const p = cleanProfile(req.body); if (!p.name) return res.status(400).json({ error: 'Le nom est requis.' });
  q('UPDATE users SET name=?,profession=?,service=? WHERE id=?').run(p.name, p.profession, p.service, req.user.id); res.json({ ok: true }); });
app.post('/api/me/password', auth, (req, res) => {
  if (!checkPass(String(req.body.current || ''), req.user.pass)) return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  if (!strongPass(req.body.password)) return res.status(400).json({ error: '8 caractères minimum.' });
  q('UPDATE users SET pass=? WHERE id=?').run(hashPass(req.body.password), req.user.id);
  q('DELETE FROM sessions WHERE user_id=? AND token<>?').run(req.user.id, req.token); res.json({ ok: true });
});
app.post('/api/reset', (req, res) => {
  const r = q('SELECT * FROM resets WHERE token=? AND expires>?').get(String(req.body.token || ''), now());
  if (!r) return res.status(400).json({ error: 'Lien invalide ou expiré : demandez-en un nouveau à votre administrateur.' });
  if (!strongPass(req.body.password)) return res.status(400).json({ error: '8 caractères minimum.' });
  q('UPDATE users SET pass=? WHERE id=?').run(hashPass(req.body.password), r.user_id);
  q('DELETE FROM resets WHERE user_id=?').run(r.user_id); q('DELETE FROM sessions WHERE user_id=?').run(r.user_id);
  setSession(res, r.user_id); res.json({ ok: true });
});

/* ------------------------------------------------------------------ logique de formation */
const modRow = id => q('SELECT * FROM modules WHERE id=?').get(id);
const supportsOf = mid => q('SELECT * FROM supports WHERE module_id=? ORDER BY position,id').all(mid);
const assignsOf = mid => q('SELECT target_type,target_value,due_date FROM assignments WHERE module_id=?').all(mid);
function progRow(uid, mid) { const p = q('SELECT * FROM progress WHERE user_id=? AND module_id=?').get(uid, mid);
  return p ? { ...p, pre: J(p.pre, null), seen: J(p.seen, {}), post: J(p.post, null), eval: J(p.eval, null), followup: J(p.followup, null) } : null; }
function saveProg(uid, mid, p) {
  q(`INSERT INTO progress(user_id,module_id,started_at,pre,seen,post,eval,followup,completed_at,cert_code,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id,module_id) DO UPDATE SET pre=excluded.pre,seen=excluded.seen,post=excluded.post,eval=excluded.eval,followup=excluded.followup,
     completed_at=excluded.completed_at,cert_code=excluded.cert_code,updated_at=excluded.updated_at`)
    .run(uid, mid, p.started_at || now(), JSON.stringify(p.pre ?? null), JSON.stringify(p.seen || {}), JSON.stringify(p.post ?? null),
      JSON.stringify(p.eval ?? null), JSON.stringify(p.followup ?? null), p.completed_at || null, p.cert_code || null, now());
}
function status(m, p, sups) {
  const pre = J(m.pre, []), post = J(m.post, []); p = p || {};
  const preDone = !pre.length || !!p.pre, seenDone = sups.every(s => p.seen?.[s.id]), tries = p.post?.attempts?.length || 0;
  const postDone = !post.length || tries > 0, best = p.post?.best ?? null, passed = !post.length || (best ?? 0) >= m.pass, evalDone = !!p.eval;
  const left = m.max_attempts ? Math.max(0, m.max_attempts - tries) : null;
  return { preDone, seenDone, postDone, passed, evalDone, tries, best, left, done: preDone && seenDone && postDone && passed && evalDone, started: !!p.started_at };
}
function assignmentFor(u, mid) {
  let best = null;
  for (const a of assignsOf(mid)) {
    const ok = a.target_type === 'all' || (a.target_type === 'profession' && a.target_value === u.profession) ||
      (a.target_type === 'service' && a.target_value.toLowerCase() === (u.service || '').toLowerCase()) || (a.target_type === 'user' && +a.target_value === u.id);
    if (ok && (!best || (a.due_date && (!best.due_date || a.due_date < best.due_date)))) best = a;
  }
  return best;
}
function visible(u, m) { if (['admin', 'formateur'].includes(u.role)) return true; return m.status === 'publie' && (!!m.open || !!assignmentFor(u, m.id)); }
function score(questions, answers) {
  const res = questions.map(qq => { const given = [...new Set((answers?.[qq.id] || []).map(Number))].sort(); const good = [...qq.a].sort();
    return { id: qq.id, given, ok: given.length === good.length && given.every((v, i) => v === good[i]) }; });
  const sc = res.filter(r => r.ok).length;
  return { score: sc, total: questions.length, pct: questions.length ? Math.round(sc / questions.length * 1000) / 10 : 0, detail: res };
}
const safeQ = qs => qs.map(({ id, type, q: text, o }) => ({ id, type, q: text, o }));
function participantModule(u, m) {
  const sups = supportsOf(m.id), p = progRow(u.id, m.id), st = status(m, p, sups), pre = J(m.pre, []), post = J(m.post, []);
  const showPost = st.passed && st.postDone || st.left === 0;
  const out = { id: m.id, title: m.title, theme: m.theme, description: m.description, objectives: m.objectives, duration: m.duration, pass: m.pass,
    randomize: !!m.randomize, time_limit: m.time_limit, max_attempts: m.max_attempts, followup_days: m.followup_days, status: m.status,
    pre: safeQ(pre), post: safeQ(post), supports: sups.map(s => ({ id: s.id, title: s.title, kind: s.kind, slides: s.kind === 'slides' ? J(s.slides, []) : null, original: !!s.original })),
    assignment: assignmentFor(u, m.id), state: st, progress: null, corrections: {} };
  if (p) {
    out.progress = { started_at: p.started_at, pre: p.pre && { score: p.pre.score, total: p.pre.total, pct: p.pre.pct, at: p.pre.at }, seen: p.seen,
      post: p.post && { best: p.post.best, attempts: p.post.attempts.map(a => ({ score: a.score, total: a.total, pct: a.pct, at: a.at, duration: a.duration })) },
      eval: p.eval, followup: p.followup, completed_at: p.completed_at, cert_code: p.cert_code };
    const last = p.post?.attempts?.at(-1);
    if (last) out.corrections.post = post.map(qq => { const d = last.detail.find(x => x.id === qq.id) || {}; return { id: qq.id, given: d.given || [], ok: !!d.ok, ...(showPost ? { a: qq.a, x: qq.x || '' } : {}) }; });
    if (p.pre && st.postDone) out.corrections.pre = pre.map(qq => { const d = p.pre.detail.find(x => x.id === qq.id) || {}; return { id: qq.id, given: d.given || [], ok: !!d.ok, a: qq.a, x: qq.x || '' }; });
    out.corrections.full = showPost;
  }
  return out;
}
function touchDone(m, p, sups) { const st = status(m, p, sups); if (st.done && !p.completed_at) { p.completed_at = now(); p.cert_code = certCode(); } return st; }

/* ------------------------------------------------------------------ participant */
app.get('/api/catalog', auth, (req, res) => {
  const u = req.user, list = q("SELECT * FROM modules ORDER BY created_at DESC").all().filter(m => m.status === 'publie' && visible({ ...u, role: 'participant' }, m));
  res.json(list.map(m => { const sups = supportsOf(m.id), p = progRow(u.id, m.id);
    return { id: m.id, title: m.title, theme: m.theme, description: m.description, duration: m.duration, assignment: assignmentFor(u, m.id),
      nSupports: sups.length, nPre: J(m.pre, []).length, nPost: J(m.post, []).length, state: status(m, p, sups),
      completed_at: p?.completed_at || null, best: p?.post?.best ?? null, prePct: p?.pre?.pct ?? null,
      followupDue: !!(p?.completed_at && m.followup_days > 0 && !p.followup && now() - p.completed_at >= m.followup_days * 864e5) }; }));
});
function loadForUser(req, res) { const m = modRow(+req.params.id); if (!m || !visible(req.user, m) || (m.status !== 'publie' && req.user.role === 'participant')) { res.status(404).json({ error: 'Module introuvable.' }); return null; } return m; }
app.get('/api/modules/:id', auth, (req, res) => { const m = loadForUser(req, res); if (m) res.json(participantModule(req.user, m)); });
app.post('/api/modules/:id/start', auth, (req, res) => { const m = loadForUser(req, res); if (!m) return; const p = progRow(req.user.id, m.id) || { started_at: now(), seen: {} }; saveProg(req.user.id, m.id, p); res.json({ ok: true }); });
app.post('/api/modules/:id/quiz/:kind', auth, (req, res) => {
  const m = loadForUser(req, res); if (!m) return; const kind = req.params.kind; if (!['pre', 'post'].includes(kind)) return res.status(400).end();
  const sups = supportsOf(m.id), p = progRow(req.user.id, m.id) || { started_at: now(), seen: {} }, st = status(m, p, sups), qs = J(m[kind], []);
  if (!qs.length) return res.status(400).json({ error: 'Pas de test.' });
  const duration = Math.max(0, Math.round(+req.body.duration || 0));
  const r = { ...score(qs, req.body.answers || {}), at: now(), duration };
  if (kind === 'pre') { if (p.pre) return res.status(409).json({ error: 'Le pré-test a déjà été passé.' }); p.pre = r; }
  else {
    if (!st.preDone || !st.seenDone) return res.status(409).json({ error: 'Terminez d’abord les étapes précédentes.' });
    if (st.left === 0) return res.status(409).json({ error: 'Nombre maximal de tentatives atteint.' });
    if (st.passed && st.postDone) return res.status(409).json({ error: 'Post-test déjà réussi.' });
    const at = p.post?.attempts || []; at.push(r); p.post = { attempts: at, best: Math.max(...at.map(a => a.pct)) };
  }
  touchDone(m, p, sups); saveProg(req.user.id, m.id, p); res.json(participantModule(req.user, m));
});
app.post('/api/modules/:id/seen', auth, (req, res) => {
  const m = loadForUser(req, res); if (!m) return; const sups = supportsOf(m.id), sid = +req.body.supportId;
  if (!sups.some(s => s.id === sid)) return res.status(400).end();
  const p = progRow(req.user.id, m.id) || { started_at: now(), seen: {} }; p.seen = { ...p.seen, [sid]: now() };
  touchDone(m, p, sups); saveProg(req.user.id, m.id, p); res.json(participantModule(req.user, m));
});
const EVAL_KEYS = ['pert', 'clar', 'supp', 'appl', 'duree', 'form', 'ux', 'nav', 'acces'];
app.post('/api/modules/:id/eval', auth, (req, res) => {
  const m = loadForUser(req, res); if (!m) return; const sups = supportsOf(m.id), p = progRow(req.user.id, m.id);
  if (!p || !status(m, p, sups).postDone) return res.status(409).json({ error: 'Évaluation disponible après le post-test.' });
  const b = req.body, r = {};
  for (const k of EVAL_KEYS) { const v = +b.r?.[k]; if (!(v >= 1 && v <= 5)) return res.status(400).json({ error: 'Merci de noter chaque critère.' }); r[k] = v; }
  const nps = b.nps === null || b.nps === undefined || b.nps === '' ? null : Math.min(10, Math.max(0, Math.round(+b.nps)));
  p.eval = { r, nps, apply: String(b.apply || '').slice(0, 2000), sugg: String(b.sugg || '').slice(0, 2000), at: now() };
  touchDone(m, p, sups); saveProg(req.user.id, m.id, p); res.json(participantModule(req.user, m));
});
const OBST = ['Manque de temps', 'Matériel ou produits indisponibles', 'Organisation du service', 'Connaissances encore insuffisantes', 'Résistance de l’équipe ou des patients', 'Autre'];
app.post('/api/modules/:id/followup', auth, (req, res) => {
  const m = loadForUser(req, res); if (!m) return; const p = progRow(req.user.id, m.id);
  if (!p?.completed_at) return res.status(409).json({ error: 'Formation non terminée.' });
  const b = req.body; if (!['oui', 'partiellement', 'non'].includes(b.applied)) return res.status(400).json({ error: 'Indiquez si vous avez appliqué la formation.' });
  p.followup = { applied: b.applied, changes: String(b.changes || '').slice(0, 2000), obstacles: (b.obstacles || []).filter(o => OBST.includes(o)), needs: String(b.needs || '').slice(0, 2000), impact: Math.min(5, Math.max(1, +b.impact || 3)), at: now() };
  saveProg(req.user.id, m.id, p); res.json(participantModule(req.user, m));
});
// Forum questions-réponses par module
app.get('/api/modules/:id/posts', auth, (req, res) => { const m = loadForUser(req, res); if (!m) return;
  res.json(q(`SELECT p.id,p.parent_id,p.body,p.created_at,p.user_id,u.name,u.role,u.profession FROM posts p JOIN users u ON u.id=p.user_id WHERE p.module_id=? ORDER BY p.created_at`).all(m.id)); });
app.post('/api/modules/:id/posts', auth, (req, res) => { const m = loadForUser(req, res); if (!m) return; const body = String(req.body.body || '').trim().slice(0, 3000);
  if (!body) return res.status(400).json({ error: 'Message vide.' });
  const parent = req.body.parent_id ? q('SELECT id FROM posts WHERE id=? AND module_id=? AND parent_id IS NULL').get(+req.body.parent_id, m.id)?.id : null;
  q('INSERT INTO posts(module_id,user_id,parent_id,body,created_at) VALUES(?,?,?,?,?)').run(m.id, req.user.id, parent || null, body, now()); res.json({ ok: true }); });
app.delete('/api/posts/:pid', auth, (req, res) => { const p = q('SELECT * FROM posts WHERE id=?').get(+req.params.pid); if (!p) return res.status(404).end();
  if (p.user_id !== req.user.id && !['admin', 'formateur'].includes(req.user.role)) return res.status(403).end();
  q('DELETE FROM posts WHERE id=? OR parent_id=?').run(p.id, p.id); res.json({ ok: true }); });

// Fichiers des supports (accès authentifié, lecture vidéo par plages)
app.get('/api/files/:sid', auth, (req, res) => {
  const s = q('SELECT * FROM supports WHERE id=?').get(+req.params.sid); if (!s) return res.status(404).end();
  const m = modRow(s.module_id); if (!m || !visible(req.user, m)) return res.status(404).end();
  const orig = req.query.original === '1' && s.original; const f = path.join(UP, path.basename(orig ? s.original : s.file));
  if (!fs.existsSync(f)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=3600');
  if (orig) return res.download(f, s.original_name);
  res.sendFile(f, { headers: { 'Content-Type': { pdf: 'application/pdf', video: s.file.endsWith('.webm') ? 'video/webm' : 'video/mp4' }[s.kind] || 'application/octet-stream' } });
});
app.get('/api/files/:sid/img/:name', auth, (req, res) => {
  const s = q('SELECT * FROM supports WHERE id=?').get(+req.params.sid); if (!s || s.kind !== 'slides') return res.status(404).end();
  const m = modRow(s.module_id); if (!m || !visible(req.user, m)) return res.status(404).end();
  const f = path.join(UP, 'slides-' + s.id, path.basename(req.params.name)); fs.existsSync(f) ? res.sendFile(f) : res.status(404).end();
});

/* ------------------------------------------------------------------ PDF : attestation et relevé */
function pdfHeader(doc, org) { doc.rect(0, 0, doc.page.width, 8).fill('#0d5c6e'); doc.fillColor('#0d5c6e').font('Helvetica-Bold').fontSize(13).text(org, 50, 28); doc.fillColor('#14262b'); }
const fr = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
function baseUrl(req) { return (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, ''); }
async function certificate(req, res, uid, mid) {
  const m = modRow(mid), u = q('SELECT * FROM users WHERE id=?').get(uid), p = progRow(uid, mid);
  if (!m || !u || !p?.completed_at) return res.status(404).json({ error: 'Attestation indisponible.' });
  const s = settings(), url = `${baseUrl(req)}/verifier/${p.cert_code}`, qr = await QRCode.toBuffer(url, { margin: 1, width: 240, color: { dark: '#0d5c6e' } });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50, info: { Title: 'Attestation – ' + m.title } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="attestation-${p.cert_code}.pdf"` }); doc.pipe(res);
  const W = doc.page.width, H = doc.page.height;
  doc.lineWidth(3).strokeColor('#0d5c6e').rect(24, 24, W - 48, H - 48).stroke().lineWidth(1).rect(32, 32, W - 64, H - 64).stroke();
  doc.fillColor('#0d5c6e').font('Helvetica-Bold').fontSize(14).text(s.orgName, 0, 62, { align: 'center' });
  doc.fontSize(30).text('ATTESTATION DE FORMATION CONTINUE', 0, 110, { align: 'center' });
  doc.fillColor('#14262b').font('Helvetica').fontSize(14).text('Nous attestons que', 0, 170, { align: 'center' });
  doc.font('Helvetica-Bold').fontSize(28).text(u.name, 0, 196, { align: 'center' });
  doc.font('Helvetica').fontSize(13).fillColor('#566c72').text([u.profession, u.service].filter(Boolean).join(' · '), 0, 234, { align: 'center' });
  doc.fillColor('#14262b').fontSize(14).text('a suivi avec succès la formation', 0, 266, { align: 'center' });
  doc.font('Helvetica-Bold').fontSize(20).text('« ' + m.title + ' »', 80, 292, { align: 'center', width: W - 160 });
  const y = 370, cols = [['Durée', m.duration + ' h'], ['Score au post-test', Math.round(p.post?.best ?? 100) + ' %'], ['Date d’obtention', fr(p.completed_at)]];
  cols.forEach(([a, b], i) => { const x = 110 + i * 170; doc.font('Helvetica').fontSize(11).fillColor('#566c72').text(a, x, y, { width: 160, align: 'center' }); doc.font('Helvetica-Bold').fontSize(15).fillColor('#14262b').text(b, x, y + 16, { width: 160, align: 'center' }); });
  doc.image(qr, W - 200, y - 20, { width: 110 });
  doc.font('Helvetica').fontSize(9).fillColor('#566c72').text('Vérifier l’authenticité :', W - 215, y + 94, { width: 140, align: 'center' }).text('Code ' + p.cert_code, { width: 140, align: 'center' });
  doc.fontSize(9).text(url, 50, H - 62, { width: W - 100, align: 'center' });
  doc.end();
}
app.get('/api/modules/:id/certificate.pdf', auth, wrap((req, res) => certificate(req, res, req.user.id, +req.params.id)));
app.get('/api/admin/users/:uid/certificate/:mid.pdf', staff, wrap((req, res) => certificate(req, res, +req.params.uid, +req.params.mid)));
function transcript(req, res, uid) {
  const u = q('SELECT * FROM users WHERE id=?').get(uid); if (!u) return res.status(404).end(); const s = settings();
  const rows = q('SELECT p.*,m.title,m.duration,m.pass FROM progress p JOIN modules m ON m.id=p.module_id WHERE p.user_id=? ORDER BY p.started_at').all(uid);
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: 'Relevé de formation – ' + u.name } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="releve-formation.pdf"' }); doc.pipe(res);
  pdfHeader(doc, s.orgName);
  doc.font('Helvetica-Bold').fontSize(22).text('Relevé individuel de formation continue', 50, 60);
  doc.font('Helvetica').fontSize(12).fillColor('#566c72').text(`${u.name} · ${[u.profession, u.service].filter(Boolean).join(' · ')} · édité le ${fr(now())}`);
  const done = rows.filter(r => r.completed_at), yr = new Date().getFullYear(), hy = done.filter(r => new Date(r.completed_at).getFullYear() === yr).reduce((a, r) => a + r.duration, 0);
  doc.moveDown().fillColor('#14262b').fontSize(12).text(`Formations terminées : ${done.length} · Heures validées en ${yr} : ${hy} h sur un objectif de ${s.yearlyHours} h`);
  doc.moveDown(1.2);
  const cx = [50, 270, 335, 400, 465], hd = ['Formation', 'Pré-test', 'Post-test', 'Durée', 'Terminée le'];
  const line = (vals, bold) => { const y = doc.y; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
    vals.forEach((v, i) => doc.text(String(v), cx[i], y, { width: i ? 62 : 210 })); doc.y = Math.max(doc.y, y + 14) + 6; doc.moveTo(50, doc.y - 3).lineTo(545, doc.y - 3).strokeColor('#d7e3e6').stroke(); };
  line(hd, true);
  for (const r of rows) { const pre = J(r.pre, null), post = J(r.post, null); if (doc.y > 760) doc.addPage();
    line([r.title, pre ? Math.round(pre.pct) + ' %' : '—', post ? Math.round(post.best) + ' %' : '—', r.duration + ' h', r.completed_at ? fr(r.completed_at) : 'En cours']); }
  if (!rows.length) doc.text('Aucune formation commencée.');
  doc.end();
}
app.get('/api/me/transcript.pdf', auth, (req, res) => transcript(req, res, req.user.id));
app.get('/api/admin/users/:uid/transcript.pdf', staff, (req, res) => transcript(req, res, +req.params.uid));
// Vérification publique d'une attestation (QR code)
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
app.get('/verifier/:code', (req, res) => {
  const r = q('SELECT p.completed_at,u.name,u.profession,m.title,m.duration FROM progress p JOIN users u ON u.id=p.user_id JOIN modules m ON m.id=p.module_id WHERE p.cert_code=?').get(String(req.params.code).toUpperCase());
  const s = settings();
  res.type('html').send(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vérification d'attestation</title><link rel="stylesheet" href="/app.css"></head>
  <body><main class="auth"><div class="card authcard"><h1>${escH(s.orgName)}</h1>${r ? `<p class="tag ok">Attestation authentique</p><h2>${escH(r.name)}</h2><p class="mut">${escH(r.profession)}</p><p>a suivi avec succès la formation <b>« ${escH(r.title)} »</b> (${escH(r.duration)} h), terminée le ${escH(fr(r.completed_at))}.</p>`
    : `<p class="tag bad">Code inconnu</p><p>Aucune attestation ne correspond à ce code. Vérifiez la saisie.</p>`}<p class="mut small">Code : ${escH(req.params.code)}</p></div></main></body></html>`);
});

/* ------------------------------------------------------------------ formateurs : modules */
const QTYPES = ['single', 'multiple', 'tf'];
function cleanQuestions(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 100).map(x => {
    const type = QTYPES.includes(x.type) ? x.type : 'single';
    const o = type === 'tf' ? ['Vrai', 'Faux'] : (x.o || []).map(s => String(s || '').trim().slice(0, 500)).filter(Boolean).slice(0, 8);
    let a = [...new Set((x.a || []).map(Number))].filter(i => i >= 0 && i < o.length); if (type !== 'multiple') a = a.slice(0, 1);
    return { id: String(x.id || token(6)).slice(0, 20), type, q: String(x.q || '').trim().slice(0, 1000), o, a, x: String(x.x || '').trim().slice(0, 1500) };
  }).filter(x => x.q && x.o.length >= 2 && x.a.length);
}
const fullModule = m => ({ ...m, pre: J(m.pre, []), post: J(m.post, []), open: !!m.open, randomize: !!m.randomize, supports: supportsOf(m.id).map(s => ({ id: s.id, title: s.title, kind: s.kind, original_name: s.original_name, size: s.size, nSlides: s.kind === 'slides' ? J(s.slides, []).length : null })), assignments: assignsOf(m.id) });
app.get('/api/admin/modules', staff, (req, res) => res.json(q('SELECT * FROM modules ORDER BY created_at DESC').all().map(m => ({ ...fullModule(m), nProgress: q('SELECT COUNT(*) n FROM progress WHERE module_id=?').get(m.id).n, nDone: q('SELECT COUNT(*) n FROM progress WHERE module_id=? AND completed_at IS NOT NULL').get(m.id).n }))));
app.get('/api/admin/modules/:id', staff, (req, res) => { const m = modRow(+req.params.id); m ? res.json(fullModule(m)) : res.status(404).end(); });
function writeModule(b, id, uid) {
  const v = { title: String(b.title || '').trim().slice(0, 200), theme: String(b.theme || '').trim().slice(0, 100), description: String(b.description || '').slice(0, 4000),
    objectives: String(b.objectives || '').slice(0, 4000), duration: Math.max(0, Math.min(200, +b.duration || 0)), pass: Math.max(0, Math.min(100, Math.round(+b.pass || 0))),
    randomize: b.randomize ? 1 : 0, time_limit: Math.max(0, Math.round(+b.time_limit || 0)), max_attempts: Math.max(0, Math.round(+b.max_attempts || 0)),
    followup_days: Math.max(0, Math.round(+b.followup_days || 0)), open: b.open ? 1 : 0, status: b.status === 'publie' ? 'publie' : 'brouillon',
    pre: JSON.stringify(cleanQuestions(b.pre)), post: JSON.stringify(cleanQuestions(b.post)) };
  if (!v.title) throw Object.assign(new Error('Le titre est obligatoire.'), { status: 400 });
  if (id) { q(`UPDATE modules SET title=?,theme=?,description=?,objectives=?,duration=?,pass=?,randomize=?,time_limit=?,max_attempts=?,followup_days=?,open=?,status=?,pre=?,post=?,updated_at=? WHERE id=?`)
    .run(v.title, v.theme, v.description, v.objectives, v.duration, v.pass, v.randomize, v.time_limit, v.max_attempts, v.followup_days, v.open, v.status, v.pre, v.post, now(), id); }
  else id = q(`INSERT INTO modules(title,theme,description,objectives,duration,pass,randomize,time_limit,max_attempts,followup_days,open,status,pre,post,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(v.title, v.theme, v.description, v.objectives, v.duration, v.pass, v.randomize, v.time_limit, v.max_attempts, v.followup_days, v.open, v.status, v.pre, v.post, uid, now(), now()).lastInsertRowid;
  if (Array.isArray(b.assignments)) {
    q('DELETE FROM assignments WHERE module_id=?').run(id);
    for (const a of b.assignments.slice(0, 200)) { if (!['all', 'profession', 'service', 'user'].includes(a.target_type)) continue;
      const due = /^\d{4}-\d{2}-\d{2}$/.test(a.due_date || '') ? a.due_date : null;
      q('INSERT INTO assignments(module_id,target_type,target_value,due_date) VALUES(?,?,?,?)').run(id, a.target_type, String(a.target_value || '').slice(0, 120), due); }
  }
  if (Array.isArray(b.supportOrder)) b.supportOrder.forEach((sid, i) => q('UPDATE supports SET position=? WHERE id=? AND module_id=?').run(i, +sid, id));
  if (Array.isArray(b.supportTitles)) for (const t of b.supportTitles) q('UPDATE supports SET title=? WHERE id=? AND module_id=?').run(String(t.title || '').slice(0, 200), +t.id, id);
  return Number(id);
}
app.post('/api/admin/modules', staff, (req, res) => { try { const id = writeModule(req.body, null, req.user.id); res.json(fullModule(modRow(id))); } catch (e) { res.status(e.status || 500).json({ error: e.message }); } });
app.put('/api/admin/modules/:id', staff, (req, res) => { if (!modRow(+req.params.id)) return res.status(404).end(); try { writeModule(req.body, +req.params.id); res.json(fullModule(modRow(+req.params.id))); } catch (e) { res.status(e.status || 500).json({ error: e.message }); } });
function removeSupportFiles(s) { for (const f of [s.file, s.original]) if (f) fs.rmSync(path.join(UP, path.basename(f)), { force: true }); fs.rmSync(path.join(UP, 'slides-' + s.id), { recursive: true, force: true }); }
app.delete('/api/admin/modules/:id', staff, (req, res) => { for (const s of supportsOf(+req.params.id)) removeSupportFiles(s); q('DELETE FROM modules WHERE id=?').run(+req.params.id); res.json({ ok: true }); });
app.post('/api/admin/modules/:id/duplicate', staff, (req, res) => { const m = modRow(+req.params.id); if (!m) return res.status(404).end();
  const id = writeModule({ ...fullModule(m), title: m.title + ' (copie)', status: 'brouillon', open: !!m.open, randomize: !!m.randomize, assignments: [] }, null, req.user.id); res.json(fullModule(modRow(id))); });

// Téléversement des supports : PDF, PowerPoint (converti en PDF par LibreOffice si disponible), vidéo
const upload = multer({ storage: multer.diskStorage({ destination: UP, filename: (r, f, cb) => cb(null, token(12) + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: (+process.env.MAX_UPLOAD_MB || 200) * 1024 * 1024 },
  fileFilter: (r, f, cb) => cb(null, ['.pdf', '.pptx', '.ppt', '.odp', '.mp4', '.webm'].includes(path.extname(f.originalname).toLowerCase())) });
function soffice(input) { return new Promise(ok => {
  const bin = process.env.SOFFICE || 'soffice', out = fs.mkdtempSync(path.join(DATA, 'conv-'));
  execFile(bin, ['--headless', '--norestore', '-env:UserInstallation=file://' + out + '/profile', '--convert-to', 'pdf', '--outdir', out, input], { timeout: 180e3 }, err => {
    const pdf = path.join(out, path.basename(input, path.extname(input)) + '.pdf');
    if (!err && fs.existsSync(pdf)) { const dest = token(12) + '.pdf'; fs.copyFileSync(pdf, path.join(UP, dest)); fs.rmSync(out, { recursive: true, force: true }); ok(dest); }
    else { fs.rmSync(out, { recursive: true, force: true }); ok(null); }
  });
}); }
async function pptxToSlides(file, sid) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file)), dir = path.join(UP, 'slides-' + sid); fs.mkdirSync(dir, { recursive: true });
  const names = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/)[1] - +b.match(/(\d+)\.xml/)[1]);
  const txt = x => x.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const slides = [];
  for (const n of names) {
    const xml = await zip.file(n).async('string'); let title = '';
    for (const sp of xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) || []) if (/<p:ph[^>]*type="(title|ctrTitle)"/.test(sp)) { title = (sp.match(/<a:t>([^<]*)<\/a:t>/g) || []).map(txt).join('').trim(); break; }
    const paras = []; let skip = !!title;
    for (const p of xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || []) { const t = (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map(txt).join('').trim(); if (!t) continue; if (skip && t === title) { skip = false; continue; } paras.push({ l: +(p.match(/<a:pPr[^>]*lvl="(\d)"/)?.[1] || 0), x: t }); }
    const imgs = [], rels = zip.file(n.replace('slides/', 'slides/_rels/') + '.rels');
    if (rels) { const map = {}; for (const r of (await rels.async('string')).match(/<Relationship [^>]+>/g) || []) { const id = r.match(/Id="([^"]+)"/)?.[1], t = r.match(/Target="([^"]+)"/)?.[1]; if (id && t) map[id] = t; }
      for (const id of [...xml.matchAll(/r:embed="([^"]+)"/g)].map(x => x[1])) { const t = map[id]; if (!t) continue; const p = path.posix.normalize('ppt/slides/' + t), ext = path.extname(p).toLowerCase();
        if (!['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext) || !zip.file(p) || imgs.length >= 3) continue; const name = path.basename(p);
        if (!fs.existsSync(path.join(dir, name))) fs.writeFileSync(path.join(dir, name), await zip.file(p).async('nodebuffer')); if (!imgs.includes(name)) imgs.push(name); } }
    slides.push({ t: title, p: paras, i: imgs });
  }
  return slides;
}
app.post('/api/admin/modules/:id/supports', staff, upload.single('file'), wrap(async (req, res) => {
  const m = modRow(+req.params.id); if (!m) return res.status(404).end();
  if (!req.file) return res.status(400).json({ error: 'Formats acceptés : PDF, PowerPoint (.pptx, .ppt), .odp, vidéo MP4 ou WebM.' });
  const f = req.file, ext = path.extname(f.filename), title = String(req.body.title || '').trim() || f.originalname.replace(/\.[^.]+$/, '');
  const pos = (q('SELECT MAX(position) p FROM supports WHERE module_id=?').get(m.id).p ?? -1) + 1;
  let kind, file = f.filename, original = null, slides = null;
  if (ext === '.pdf') kind = 'pdf';
  else if (['.mp4', '.webm'].includes(ext)) kind = 'video';
  else { original = f.filename; const pdf = await soffice(path.join(UP, f.filename));
    if (pdf) { kind = 'pdf'; file = pdf; } else if (ext === '.pptx') { kind = 'slides'; file = f.filename; }
    else { fs.rmSync(path.join(UP, f.filename), { force: true }); return res.status(400).json({ error: 'Conversion impossible : installez LibreOffice sur le serveur ou exportez le fichier en PDF.' }); } }
  const id = q('INSERT INTO supports(module_id,position,title,kind,file,original,original_name,size) VALUES(?,?,?,?,?,?,?,?)').run(m.id, pos, title.slice(0, 200), kind, file, original, f.originalname.slice(0, 200), f.size).lastInsertRowid;
  if (kind === 'slides') { try { slides = await pptxToSlides(path.join(UP, f.filename), id); } catch { slides = []; } q('UPDATE supports SET slides=? WHERE id=?').run(JSON.stringify(slides), id); }
  res.json(fullModule(modRow(m.id)));
}));
app.delete('/api/admin/supports/:sid', staff, (req, res) => { const s = q('SELECT * FROM supports WHERE id=?').get(+req.params.sid); if (!s) return res.status(404).end(); removeSupportFiles(s); q('DELETE FROM supports WHERE id=?').run(s.id); res.json(fullModule(modRow(s.module_id))); });

/* ------------------------------------------------------------------ rapports */
app.get('/api/admin/reports', staff, (req, res) => {
  const users = q("SELECT * FROM users WHERE role='participant' ORDER BY name").all().map(pubUser);
  const modules = q('SELECT * FROM modules ORDER BY created_at DESC').all().map(m => ({ id: m.id, title: m.title, theme: m.theme, duration: m.duration, pass: m.pass, status: m.status, open: !!m.open, followup_days: m.followup_days, post: J(m.post, []).map(x => ({ id: x.id, q: x.q, type: x.type, a: x.a, o: x.o })), nSupports: supportsOf(m.id).length, nPre: J(m.pre, []).length, assignments: assignsOf(m.id) }));
  const progress = q('SELECT * FROM progress').all().map(p => { const pre = J(p.pre, null), post = J(p.post, null);
    return { user_id: p.user_id, module_id: p.module_id, started_at: p.started_at, updated_at: p.updated_at, completed_at: p.completed_at, cert_code: p.cert_code,
      pre: pre && { pct: pre.pct, at: pre.at }, seen: J(p.seen, {}), post: post && { best: post.best, tries: post.attempts.length, last: post.attempts.at(-1)?.detail || [], lastAt: post.attempts.at(-1)?.at },
      eval: J(p.eval, null), followup: J(p.followup, null) }; });
  res.json({ users, modules, progress, settings: settings() });
});
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
app.get('/api/admin/export.csv', staff, (req, res) => {
  const rows = q(`SELECT u.name,u.email,u.profession,u.service,m.title,m.duration,m.pass,p.* FROM progress p JOIN users u ON u.id=p.user_id JOIN modules m ON m.id=p.module_id WHERE u.role='participant' ORDER BY u.name,m.title`).all();
  const head = ['Nom', 'E-mail', 'Profession', 'Service', 'Formation', 'Durée (h)', 'Pré-test %', 'Post-test %', 'Tentatives', 'Gain (pts)', 'Réussi', 'Satisfaction /5', 'Recommandation /10', 'Commencée le', 'Terminée le', 'Code attestation', 'Application à distance'];
  const L = [head.map(csvCell).join(';')];
  for (const r of rows) { const pre = J(r.pre, null), post = J(r.post, null), ev = J(r.eval, null), fu = J(r.followup, null), sat = ev ? Object.values(ev.r).reduce((a, b) => a + b, 0) / Object.values(ev.r).length : null;
    L.push([r.name, r.email, r.profession, r.service, r.title, r.duration, pre ? Math.round(pre.pct) : '', post ? Math.round(post.best) : '', post ? post.attempts.length : '', pre && post ? Math.round(post.best - pre.pct) : '',
      post ? (post.best >= r.pass ? 'Oui' : 'Non') : '', sat ? sat.toFixed(1).replace('.', ',') : '', ev?.nps ?? '', fr(r.started_at), r.completed_at ? fr(r.completed_at) : '', r.cert_code || '', fu?.applied || ''].map(csvCell).join(';')); }
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="rapport-formations.csv"' }).send('﻿' + L.join('\r\n'));
});

/* ------------------------------------------------------------------ administration */
const admin = role('admin');
app.get('/api/admin/users', staff, (req, res) => res.json(q('SELECT * FROM users ORDER BY role,name').all().map(pubUser)));
app.post('/api/admin/users', admin, (req, res) => {
  const b = req.body, p = cleanProfile(b), email = String(b.email || '').trim().toLowerCase(), r = ['admin', 'formateur', 'participant'].includes(b.role) ? b.role : 'participant';
  if (!p.name || !validEmail(email)) return res.status(400).json({ error: 'Nom et e-mail valide requis.' });
  if (q('SELECT 1 FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'E-mail déjà utilisé.' });
  const pw = b.password && strongPass(b.password) ? b.password : token(9);
  const id = q('INSERT INTO users(email,name,pass,role,profession,service,created_at) VALUES(?,?,?,?,?,?,?)').run(email, p.name, hashPass(pw), r, p.profession, p.service, now()).lastInsertRowid;
  res.json({ id: Number(id), password: pw });
});
app.put('/api/admin/users/:id', admin, (req, res) => {
  const u = q('SELECT * FROM users WHERE id=?').get(+req.params.id); if (!u) return res.status(404).end(); const b = req.body, p = cleanProfile({ ...u, ...b });
  const r = ['admin', 'formateur', 'participant'].includes(b.role) ? b.role : u.role, active = b.active === undefined ? u.active : (b.active ? 1 : 0);
  if (u.id === req.user.id && (r !== 'admin' || !active)) return res.status(400).json({ error: 'Vous ne pouvez pas retirer vos propres droits d’administrateur.' });
  q('UPDATE users SET name=?,profession=?,service=?,role=?,active=? WHERE id=?').run(p.name || u.name, p.profession, p.service, r, active, u.id);
  if (!active) q('DELETE FROM sessions WHERE user_id=?').run(u.id); res.json({ ok: true });
});
app.delete('/api/admin/users/:id', admin, (req, res) => { if (+req.params.id === req.user.id) return res.status(400).json({ error: 'Impossible de supprimer votre propre compte.' }); q('DELETE FROM users WHERE id=?').run(+req.params.id); res.json({ ok: true }); });
app.post('/api/admin/users/:id/reset', admin, (req, res) => { const u = q('SELECT id FROM users WHERE id=?').get(+req.params.id); if (!u) return res.status(404).end();
  const t = token(); q('INSERT INTO resets VALUES(?,?,?)').run(t, u.id, now() + 72 * 3600e3); res.json({ link: `${baseUrl(req)}/#/reset/${t}` }); });
app.post('/api/admin/users/import', admin, (req, res) => {
  const lines = String(req.body.csv || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim()); const out = [];
  const sep = (lines[0] || '').includes(';') ? ';' : ',';
  for (const [i, l] of lines.entries()) { const c = l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /mail/i.test(l)) continue; const [email, name, profession, service, r] = c, e = (email || '').toLowerCase();
    if (!validEmail(e) || !name) { out.push({ line: i + 1, email, error: 'Ligne invalide' }); continue; }
    if (q('SELECT 1 FROM users WHERE email=?').get(e)) { out.push({ line: i + 1, email: e, error: 'Déjà inscrit' }); continue; }
    const pw = token(9), rr = ['admin', 'formateur', 'participant'].includes((r || '').toLowerCase()) ? r.toLowerCase() : 'participant';
    q('INSERT INTO users(email,name,pass,role,profession,service,created_at) VALUES(?,?,?,?,?,?,?)').run(e, name.slice(0, 120), hashPass(pw), rr, (profession || '').slice(0, 80), (service || '').slice(0, 120), now());
    out.push({ line: i + 1, email: e, name, password: pw }); }
  res.json(out);
});
app.get('/api/admin/settings', admin, (req, res) => res.json(settings()));
app.put('/api/admin/settings', admin, (req, res) => { const b = req.body, s = {
  orgName: String(b.orgName || DEFAULTS.orgName).slice(0, 120), allowSignup: !!b.allowSignup, yearlyHours: Math.max(0, Math.min(500, +b.yearlyHours || 0)),
  professions: (Array.isArray(b.professions) ? b.professions : DEFAULTS.professions).map(x => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 40) };
  for (const [k, v] of Object.entries(s)) q('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k, JSON.stringify(v)); res.json(s); });

/* ------------------------------------------------------------------ fichiers statiques */
app.use('/vendor/pdfjs', express.static(path.join(__dirname, 'node_modules/pdfjs-dist/build'), { maxAge: '7d' }));
app.use('/fonts', express.static(path.join(__dirname, 'node_modules/@fontsource'), { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Introuvable.' }));
app.use((err, req, res, next) => { if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Fichier trop volumineux.' }); console.error(err); res.status(500).json({ error: 'Erreur serveur.' }); });
setInterval(() => { q('DELETE FROM sessions WHERE expires<?').run(now()); q('DELETE FROM resets WHERE expires<?').run(now()); }, 3600e3).unref();
app.listen(PORT, () => console.log(`Campus Santé en ligne sur http://localhost:${PORT}`));
