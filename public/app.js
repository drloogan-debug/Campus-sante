// Campus Santé — interface web (application monopage, sans dépendance externe)
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = $('#root');
const S = { cfg: null, me: null, H: {}, dirty: false, pdf: {} };
const LOGO = (s = 34, bg = '#fff', fg = '#0d5c6e') => `<svg width="${s}" height="${s}" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="9" fill="${bg}"/><path d="M14 7h6v7h7v6h-7v7h-6v-7H7v-6h7z" fill="${fg}"/><circle cx="25" cy="25" r="5" fill="#e8613c"/></svg>`;
const STEPS = ['Pré-test', 'Supports', 'Post-test', 'Évaluation', 'Attestation'];
const CRIT = [
  ['Le contenu', [['pert', 'Pertinence pour ma pratique professionnelle'], ['clar', 'Clarté des explications'], ['supp', 'Qualité des supports'], ['appl', 'Applicabilité dans mon service'], ['duree', 'Durée adaptée au contenu']]],
  ['La pédagogie', [['form', 'Qualité pédagogique (exemples, cas pratiques, progression)']]],
  ['La plateforme', [['ux', 'Facilité d’utilisation'], ['nav', 'Lisibilité et navigation'], ['acces', 'Accès aux supports (ordinateur, téléphone)']]]];
const CK = CRIT.flatMap(g => g[1]);
const OBST = ['Manque de temps', 'Matériel ou produits indisponibles', 'Organisation du service', 'Connaissances encore insuffisantes', 'Résistance de l’équipe ou des patients', 'Autre'];
const QT = { single: 'Choix unique', multiple: 'Choix multiple', tf: 'Vrai / Faux' };

/* ---------------- utilitaires */
async function api(method, url, body) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'campus', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch { }
  if (r.status === 401 && !url.startsWith('/api/login')) { S.me = null; go('#/connexion'); }
  if (!r.ok) throw new Error(d?.error || 'Une erreur est survenue.');
  return d;
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 4000); }
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtD = t => t ? new Date(typeof t === 'string' && t.length === 10 ? t + 'T12:00' : t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const pct = v => v == null || isNaN(v) ? '—' : Math.round(v) + ' %';
const gainTxt = v => v == null || isNaN(v) ? '—' : (v >= 0 ? '+' : '') + Math.round(v) + ' pts';
const avg = a => { a = a.filter(x => typeof x === 'number' && !isNaN(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const satOf = ev => ev ? avg(Object.values(ev.r || {})) : null;
const daysTo = d => Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const initials = n => (n || '?').split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const isStaff = () => ['admin', 'formateur'].includes(S.me?.role);
const field = (label, input, id) => `<label class="f" for="${id}">${label}</label>${input}`;
const opts = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
function labelStack() { for (const c of $$('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }
function meter(l, v, max, lo) { const w = v == null ? 0 : Math.min(100, v / max * 100); return `<div class="meter"><span>${esc(l)}</span><div><i class="${v != null && w < lo ? 'lo' : ''}" style="width:${w}%"></i></div><b>${v == null ? '—' : (max === 5 ? v.toFixed(1) : Math.round(v) + (max === 100 ? '%' : ''))}</b></div>`; }
function ring(p, label) { const r = 48, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, p)); return `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(label)}"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--line)" stroke-width="12"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--ok)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 60 60)"/><text x="60" y="67" text-anchor="middle" font-family="Outfit" font-weight="700" font-size="24" fill="currentColor">${Math.round(p)}%</text></svg>`; }

/* ---------------- gestion des évènements (délégation) */
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || !root.contains(b)) return; const f = S.H[b.dataset.act]; if (f) { e.preventDefault(); f(b, e); } });
document.addEventListener('submit', e => { const f = S.H['submit:' + e.target.dataset.form]; if (f) { e.preventDefault(); f(e.target, new FormData(e.target)); } });
document.addEventListener('change', e => S.H.change?.(e));
document.addEventListener('input', e => S.H.input?.(e));
window.addEventListener('beforeunload', e => { if (S.dirty || S.quiz) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('hashchange', () => {
  if ((S.dirty || S.quiz) && !confirm('Des modifications ou un test en cours seront perdus. Continuer ?')) { history.replaceState(null, '', S.lastHash); return; }
  S.dirty = false; S.quiz = null; clearInterval(S.timer); route();
});

/* ---------------- routeur */
async function boot() {
  try { [S.cfg, { user: S.me }] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/me')]); }
  catch { root.innerHTML = '<main class="wrap"><div class="card empty"><h2>Serveur injoignable</h2><p>Vérifiez votre connexion puis rechargez la page.</p></div></main>'; return; }
  document.title = S.cfg.orgName + ' — Formation continue';
  route();
}
async function route() {
  S.lastHash = location.hash; S.H = {}; window.scrollTo(0, 0);
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (S.cfg.needsSetup) return vSetup();
  if (parts[0] === 'reset') return vReset(parts[1]);
  if (!S.me) return parts[0] === 'inscription' && S.cfg.allowSignup ? vRegister() : vLogin();
  if (['connexion', 'inscription'].includes(parts[0])) return go('#/');
  try {
    if (!parts.length) return await vHome();
    if (parts[0] === 'module') return await vModule(+parts[1], parts[2]);
    if (parts[0] === 'suivi') return await vJourney();
    if (parts[0] === 'profil') return vProfile();
    if (parts[0] === 'admin' && isStaff()) {
      if (!parts[1]) return await vModules();
      if (parts[1] === 'module') return await vEditor(+parts[2]);
      if (parts[1] === 'rapports') return await vReports(parts[2] || 'ov', parts[3]);
      if (parts[1] === 'participant') return await vParticipant(+parts[2]);
      if (S.me.role === 'admin' && parts[1] === 'utilisateurs') return await vUsers();
      if (S.me.role === 'admin' && parts[1] === 'parametres') return await vSettings();
    }
    shell('', '<div class="card empty"><h2>Page introuvable</h2><a class="btn" href="#/">Retour à l’accueil</a></div>');
  } catch (e) { shell('', `<div class="card empty"><h2>Impossible d’afficher la page</h2><p>${esc(e.message)}</p></div>`); }
}
function shell(active, html) {
  const items = [['home', '#/', 'Accueil'], ['suivi', '#/suivi', 'Mon suivi']];
  if (isStaff()) items.push(['mods', '#/admin', 'Modules'], ['rep', '#/admin/rapports', 'Rapports']);
  if (S.me.role === 'admin') items.push(['users', '#/admin/utilisateurs', 'Utilisateurs'], ['set', '#/admin/parametres', 'Paramètres']);
  root.innerHTML = `<header><div class="wrap bar"><a class="brand" href="#/">${LOGO()}${esc(S.cfg.orgName)}</a>
  <nav aria-label="Navigation principale">${items.map(([k, h, l]) => `<a href="${h}" class="${active === k ? 'on' : ''}">${l}</a>`).join('')}</nav>
  <div class="who"><a class="avatar" href="#/profil" title="Mon profil">${esc(initials(S.me.name))}</a></div></div></header>
  <main id="main"><div class="wrap">${html}</div></main>`;
  labelStack();
}

/* ---------------- authentification */
function authPage(html) { root.innerHTML = `<main class="auth" id="main"><div class="authcard"><div class="authbrand">${LOGO(40)}${esc(S.cfg.orgName)}</div><div class="card">${html}</div></div></main>`; }
const profFields = (u = {}) => `${field('Profession', `<select id="a-prof" name="profession"><option value="">— Choisir —</option>${opts(S.cfg.professions, u.profession)}</select>`, 'a-prof')}
  ${field('Service ou structure', `<input type="text" id="a-serv" name="service" value="${esc(u.service || '')}" placeholder="Ex. : Pharmacie centrale, Maternité…">`, 'a-serv')}`;
async function afterAuth() { S.me = (await api('GET', '/api/me')).user; S.cfg = await api('GET', '/api/config'); go(isStaff() ? '#/admin' : '#/'); route(); }
function vLogin() {
  authPage(`<h1 style="font-size:28px">Connexion</h1><p class="mut">Plateforme de formation continue des professionnels de santé.</p>
  <form data-form="login">${field('Adresse e-mail', '<input type="email" id="l-email" name="email" autocomplete="username" required>', 'l-email')}
  ${field('Mot de passe', '<input type="password" id="l-pass" name="password" autocomplete="current-password" required>', 'l-pass')}
  <button class="btn" style="width:100%;margin-top:18px">Se connecter</button></form>
  <p class="small mut" style="margin-top:16px">Mot de passe oublié ? Votre administrateur peut vous envoyer un lien de réinitialisation.</p>
  ${S.cfg.allowSignup ? '<p style="margin:0">Pas encore de compte ? <a href="#/inscription">Créer un compte</a></p>' : ''}`);
  S.H['submit:login'] = async (f, d) => { try { await api('POST', '/api/login', Object.fromEntries(d)); await afterAuth(); } catch (e) { toast(e.message); } };
}
function vRegister() {
  authPage(`<h1 style="font-size:28px">Créer un compte</h1><form data-form="reg">${field('Nom et prénom', '<input type="text" id="r-name" name="name" autocomplete="name" required>', 'r-name')}
  ${field('Adresse e-mail', '<input type="email" id="r-email" name="email" autocomplete="email" required>', 'r-email')}${profFields()}
  ${field('Mot de passe (8 caractères minimum)', '<input type="password" id="r-pass" name="password" autocomplete="new-password" minlength="8" required>', 'r-pass')}
  ${field('Confirmer le mot de passe', '<input type="password" id="r-pass2" name="password2" autocomplete="new-password" required>', 'r-pass2')}
  <button class="btn" style="width:100%;margin-top:18px">Créer mon compte</button></form><p style="margin:16px 0 0">Déjà inscrit·e ? <a href="#/connexion">Se connecter</a></p>`);
  S.H['submit:reg'] = async (f, d) => { const b = Object.fromEntries(d); if (b.password !== b.password2) return toast('Les mots de passe ne correspondent pas.');
    try { await api('POST', '/api/register', b); await afterAuth(); } catch (e) { toast(e.message); } };
}
function vSetup() {
  authPage(`<h1 style="font-size:26px">Bienvenue</h1><p class="mut">Première utilisation : créez le compte administrateur de la plateforme.</p>
  <form data-form="setup">${field('Nom de votre structure', `<input type="text" id="s-org" name="orgName" value="${esc(S.cfg.orgName)}">`, 's-org')}
  ${field('Votre nom', '<input type="text" id="s-name" name="name" required>', 's-name')}${field('Adresse e-mail', '<input type="email" id="s-email" name="email" required>', 's-email')}${profFields()}
  ${field('Mot de passe (8 caractères minimum)', '<input type="password" id="s-pass" name="password" minlength="8" autocomplete="new-password" required>', 's-pass')}
  <button class="btn" style="width:100%;margin-top:18px">Créer la plateforme</button></form>`);
  S.H['submit:setup'] = async (f, d) => { try { await api('POST', '/api/setup', Object.fromEntries(d)); await afterAuth(); } catch (e) { toast(e.message); } };
}
function vReset(tok) {
  authPage(`<h1 style="font-size:26px">Nouveau mot de passe</h1><form data-form="reset">${field('Nouveau mot de passe (8 caractères minimum)', '<input type="password" id="n-pass" name="password" minlength="8" autocomplete="new-password" required>', 'n-pass')}
  ${field('Confirmer', '<input type="password" id="n-pass2" name="password2" autocomplete="new-password" required>', 'n-pass2')}<button class="btn" style="width:100%;margin-top:18px">Enregistrer</button></form>`);
  S.H['submit:reset'] = async (f, d) => { const b = Object.fromEntries(d); if (b.password !== b.password2) return toast('Les mots de passe ne correspondent pas.');
    try { await api('POST', '/api/reset', { token: tok, password: b.password }); toast('Mot de passe modifié.'); history.replaceState(null, '', '#/'); await afterAuth(); } catch (e) { toast(e.message); } };
}
function vProfile() {
  const u = S.me;
  shell('', `<h1>Mon profil</h1><div class="two"><form class="card" data-form="prof"><h2>Informations</h2>${field('Nom et prénom', `<input type="text" id="p-name" name="name" value="${esc(u.name)}" required>`, 'p-name')}
  <p class="small mut" style="margin:10px 0 0">E-mail : ${esc(u.email)} · Rôle : ${esc({ admin: 'Administrateur', formateur: 'Formateur', participant: 'Participant' }[u.role])}</p>${profFields(u)}
  <button class="btn" style="margin-top:18px">Enregistrer</button></form>
  <form class="card" data-form="pw"><h2>Mot de passe</h2>${field('Mot de passe actuel', '<input type="password" id="p-cur" name="current" autocomplete="current-password" required>', 'p-cur')}
  ${field('Nouveau mot de passe', '<input type="password" id="p-new" name="password" minlength="8" autocomplete="new-password" required>', 'p-new')}
  <button class="btn" style="margin-top:18px">Changer le mot de passe</button></form></div>
  <div class="sec"><button class="btn danger" data-act="logout">Se déconnecter</button></div>`);
  S.H['submit:prof'] = async (f, d) => { try { await api('PUT', '/api/me', Object.fromEntries(d)); S.me = (await api('GET', '/api/me')).user; toast('Profil enregistré.'); } catch (e) { toast(e.message); } };
  S.H['submit:pw'] = async (f, d) => { try { await api('POST', '/api/me/password', Object.fromEntries(d)); f.reset(); toast('Mot de passe modifié.'); } catch (e) { toast(e.message); } };
  S.H.logout = async () => { await api('POST', '/api/logout'); S.me = null; go('#/connexion'); };
}

/* ---------------- apprenant : accueil */
function trackHTML(st, hasPre, hasPost) { const d = [hasPre ? st.preDone : true, st.seenDone, hasPost ? st.tries > 0 : true, st.evalDone, st.done];
  const u = [true, st.preDone, st.preDone && st.seenDone, st.preDone && st.seenDone && st.postDone, st.done];
  return `<div class="track" aria-hidden="true">${d.map((x, i) => `<i class="${x && u[i] ? 'd' : u[i] ? 'c' : ''}"></i>`).join('')}</div>`; }
function dueTag(a, done) { if (!a) return ''; if (done) return '<span class="tag">Obligatoire</span>'; if (!a.due_date) return '<span class="tag warn">Obligatoire</span>';
  const n = daysTo(a.due_date); return n < 0 ? `<span class="tag bad">En retard (${fmtD(a.due_date)})</span>` : `<span class="tag warn">Avant le ${fmtD(a.due_date)}</span>`; }
async function vHome() {
  const list = await api('GET', '/api/catalog'), yr = new Date().getFullYear();
  const done = list.filter(m => m.state.done), hrs = done.filter(m => new Date(m.completed_at).getFullYear() === yr).reduce((s, m) => s + (+m.duration || 0), 0), goal = S.cfg.yearlyHours || 0;
  const todo = [];
  for (const m of list) {
    if (m.assignment && !m.state.done) { const n = m.assignment.due_date ? daysTo(m.assignment.due_date) : 999; todo.push({ m, k: n, cls: n < 0 ? 'late' : n <= 14 ? 'soon' : '', txt: m.assignment.due_date ? (n < 0 ? `En retard de ${-n} jour(s)` : `À terminer avant le ${fmtD(m.assignment.due_date)}`) : 'Formation obligatoire', btn: m.state.started ? 'Continuer' : 'Commencer' }); }
    else if (m.state.started && !m.state.done) todo.push({ m, k: 500, cls: '', txt: 'En cours', btn: 'Continuer' });
    if (m.followupDue) todo.push({ m, k: 400, cls: 'soon', txt: 'Évaluation à distance : avez-vous pu appliquer la formation ?', btn: 'Répondre', step: 4 });
  }
  todo.sort((a, b) => a.k - b.k);
  const themes = [...new Set(list.map(m => m.theme).filter(Boolean))].sort();
  shell('home', `<section class="hero"><div class="card" style="background:var(--hdr);color:#fff;border:0">
   <h1>Bonjour ${esc(S.me.name.split(' ')[0])}</h1><p style="color:#cfe6eb">Chaque formation suit le même protocole : un pré-test pour faire le point, les supports, un post-test pour mesurer vos progrès, votre avis, puis votre attestation.</p>
   ${todo[0] ? `<a class="btn light" href="#/module/${todo[0].m.id}${todo[0].step ? '/4' : ''}">${todo[0].btn} : ${esc(todo[0].m.title)}</a>` : list.length ? '<span class="tag ok">Vous êtes à jour</span>' : ''}</div>
   <div class="ring">${ring(goal ? hrs / goal * 100 : 0, 'Objectif annuel')}<div><b style="font:700 22px Outfit">${hrs} h / ${goal} h</b><br><span class="mut">objectif de formation ${yr}</span><br><span class="mut">${done.length} formation(s) terminée(s)</span></div></div></section>
   ${todo.length ? `<div class="card" style="margin-bottom:26px"><h2>À faire</h2>${todo.slice(0, 8).map(t => `<div class="todo"><span class="dot ${t.cls}"></span><div><b>${esc(t.m.title)}</b><br><span class="small ${t.cls === 'late' ? '' : 'mut'}" style="${t.cls === 'late' ? 'color:var(--bad)' : ''}">${esc(t.txt)}</span></div><a class="btn sm" href="#/module/${t.m.id}${t.step ? '/4' : ''}">${t.btn}</a></div>`).join('')}</div>` : ''}
   <div class="row sp"><h2 style="margin:0">Catalogue des formations</h2><span class="mut small">${list.length} formation(s)</span></div>
   <div class="filters"><input type="search" id="c-q" placeholder="Rechercher une formation" aria-label="Rechercher">
   <select id="c-th" aria-label="Thème"><option value="">Tous les thèmes</option>${opts(themes)}</select>
   <select id="c-st" aria-label="Statut">${opts([['', 'Toutes'], ['req', 'Obligatoires'], ['todo', 'Non commencées'], ['prog', 'En cours'], ['done', 'Terminées']])}</select></div>
   <div class="grid" id="cat"></div>`);
  const draw = () => {
    const qq = $('#c-q').value.toLowerCase(), th = $('#c-th').value, stf = $('#c-st').value;
    const f = list.filter(m => (!qq || (m.title + ' ' + m.description + ' ' + m.theme).toLowerCase().includes(qq)) && (!th || m.theme === th) &&
      (!stf || (stf === 'req' && m.assignment) || (stf === 'todo' && !m.state.started) || (stf === 'prog' && m.state.started && !m.state.done) || (stf === 'done' && m.state.done)));
    $('#cat').innerHTML = f.length ? f.map(m => `<article class="card mcard"><div class="row sp"><span class="tag">${esc(m.theme || 'Formation')}</span><span class="mut small">${esc(m.duration)} h</span></div>
     <h3 style="margin-top:12px">${esc(m.title)}</h3><p class="desc mut small">${esc((m.description || '').slice(0, 180))}${(m.description || '').length > 180 ? '…' : ''}</p>
     <div class="row">${dueTag(m.assignment, m.state.done)}</div>${trackHTML(m.state, m.nPre > 0, m.nPost > 0)}
     <div class="row sp"><span class="small">${m.state.done ? `<span class="tag ok">Terminée · ${pct(m.best)}</span>` : m.state.started ? '<span class="tag warn">En cours</span>' : '<span class="mut">Non commencée</span>'}</span>
     <a class="btn sm ${m.state.done ? 'ghost' : ''}" href="#/module/${m.id}">${m.state.done ? 'Revoir' : m.state.started ? 'Continuer' : 'Commencer'}</a></div></article>`).join('')
      : `<div class="card empty" style="grid-column:1/-1">${list.length ? 'Aucune formation ne correspond à votre recherche.' : 'Aucune formation disponible pour le moment.'}</div>`;
  };
  S.H.input = e => { if (e.target.id === 'c-q') draw(); }; S.H.change = e => { if (['c-th', 'c-st'].includes(e.target.id)) draw(); };
  draw();
}

/* ---------------- apprenant : parcours d'un module */
function flags(M) { const st = M.state, hasPre = M.pre.length > 0, hasPost = M.post.length > 0;
  return { u: [true, st.preDone, st.preDone && st.seenDone, st.preDone && st.seenDone && st.postDone, st.done], d: [hasPre ? st.preDone : true, st.seenDone, hasPost ? st.tries > 0 : true, st.evalDone, st.done].map((x, i) => x && [true, st.preDone, st.preDone && st.seenDone, st.preDone && st.seenDone && st.postDone, st.done][i]), hasPre, hasPost }; }
async function vModule(id, stepArg) {
  let M = await api('GET', '/api/modules/' + id);
  if (!M.progress) { await api('POST', `/api/modules/${id}/start`); M = await api('GET', '/api/modules/' + id); }
  const f0 = flags(M); let step = stepArg != null && f0.u[+stepArg] ? +stepArg : f0.d.findIndex((x, i) => !x && f0.u[i]); if (step < 0) step = 4;
  S.mod = { M, step, tab: 'path', sup: Math.max(0, M.supports.findIndex(s => !M.progress?.seen?.[s.id])), posts: null };
  drawModule();
}
function drawModule() {
  const { M, step, tab } = S.mod, f = flags(M), sub = ['Faire le point', 'Consulter', 'Mesurer', 'Donner son avis', 'Obtenir'];
  shell('home', `<a class="btn sm ghost" href="#/">← Accueil</a>
  <div class="row" style="margin-top:16px"><span class="tag">${esc(M.theme || 'Formation')}</span><span class="mut small">${esc(M.duration)} h · seuil de réussite ${M.pass} %${M.time_limit ? ` · post-test en ${M.time_limit} min` : ''}${M.max_attempts ? ` · ${M.max_attempts} tentative(s)` : ''}</span>${dueTag(M.assignment, M.state.done)}${M.status !== 'publie' ? '<span class="tag warn">Brouillon (aperçu)</span>' : ''}</div>
  <h1 style="margin-top:10px">${esc(M.title)}</h1>${M.objectives ? `<p class="mut"><b>Objectifs :</b> ${esc(M.objectives)}</p>` : ''}
  <div class="tabs"><button data-act="tab" data-v="path" class="${tab === 'path' ? 'on' : ''}">Parcours</button><button data-act="tab" data-v="forum" class="${tab === 'forum' ? 'on' : ''}">Questions & échanges</button></div>
  ${tab === 'forum' ? '<div id="forum"><p class="mut">Chargement…</p></div>' : `<div class="steps">${STEPS.map((l, i) => `<button data-act="step" data-i="${i}" class="${step === i ? 'on' : ''} ${f.d[i] ? 'd' : ''}" ${f.u[i] ? '' : 'disabled'}>${l}<small>${f.u[i] ? sub[i] : 'Verrouillé'}</small></button>`).join('')}</div>
  <div id="stepbody">${[stPre, stSupports, stPost, stEval, stCert][step](M, f)}</div>`}`);
  S.H.tab = b => { S.mod.tab = b.dataset.v; drawModule(); };
  S.H.step = b => { if (S.quiz && !confirm('Abandonner le test en cours ?')) return; S.quiz = null; clearInterval(S.timer); S.mod.step = +b.dataset.i; drawModule(); window.scrollTo(0, 0); };
  bindModule();
  if (tab === 'forum') loadForum();
  if (tab === 'path' && step === 1) showSupport();
}
const setM = M => { S.mod.M = M; };
// --- tests
function quizHTML() {
  const Q = S.quiz, n = Q.qs.length, answered = Q.qs.filter(x => (Q.ans[x.id] || []).length).length;
  return `${Q.limit ? `<div class="timer" id="timer" role="timer">⏱ <span id="tleft"></span></div>` : ''}
  <form data-form="quiz">${Q.qs.map((x, i) => `<fieldset class="q" data-qid="${esc(x.id)}"><legend><span class="qn">${i + 1}</span><span>${esc(x.q)}</span></legend>${x.type === 'multiple' ? '<p class="hint">Plusieurs réponses possibles</p>' : ''}
   ${x.o.map((o, j) => `<label class="opt"><input type="${x.type === 'multiple' ? 'checkbox' : 'radio'}" name="q-${esc(x.id)}" value="${j}" ${(Q.ans[x.id] || []).includes(j) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</fieldset>`).join('')}
  <div class="row"><button class="btn" id="subq" ${answered < n ? 'disabled' : ''}>Valider mes réponses</button><button type="button" class="btn ghost" data-act="cancelq">Annuler</button><span class="mut small" id="qcount">${answered} / ${n} répondue(s)</span></div></form>`;
}
function startQuiz(kind) {
  const M = S.mod.M, qs = [...M[kind]]; if (M.randomize) for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
  S.quiz = { kind, qs, ans: {}, t0: Date.now(), limit: kind === 'post' && M.time_limit ? M.time_limit * 60 : 0 };
  drawModule();
  if (S.quiz.limit) { const tick = () => { const left = S.quiz ? S.quiz.limit - Math.floor((Date.now() - S.quiz.t0) / 1000) : 0; const el = $('#tleft'); if (el) el.textContent = `${Math.floor(Math.max(0, left) / 60)} min ${pad(Math.max(0, left) % 60)} s restantes`;
    if (S.quiz && left <= 0) { clearInterval(S.timer); toast('Temps écoulé : vos réponses sont envoyées.'); submitQuiz(); } }; tick(); S.timer = setInterval(tick, 1000); }
}
async function submitQuiz() {
  const Q = S.quiz; if (!Q) return; clearInterval(S.timer); const M = S.mod.M;
  try { const r = await api('POST', `/api/modules/${M.id}/quiz/${Q.kind}`, { answers: Q.ans, duration: Math.round((Date.now() - Q.t0) / 1000) }); S.quiz = null; setM(r);
    if (Q.kind === 'post' && r.state.passed) toast('Bravo, post-test réussi !'); drawModule(); window.scrollTo(0, 0); }
  catch (e) { toast(e.message); }
}
function corrHTML(qs, corr, full) {
  return qs.map((x, i) => { const c = corr.find(k => k.id === x.id) || { given: [] }, show = full && c.a;
    return `<fieldset class="q"><legend><span class="qn">${i + 1}</span><span>${esc(x.q)} ${c.ok ? '<span class="tag ok">Juste</span>' : '<span class="tag bad">Faux</span>'}</span></legend>
    ${x.o.map((o, j) => { const g = c.given.includes(j), good = show && c.a.includes(j); const cls = good ? 'good' : g ? (show || !c.ok ? 'wrong' : 'good') : '';
      return `<div class="opt ${cls}"><span aria-hidden="true">${good ? '✓' : g ? (cls === 'good' ? '✓' : '✗') : '·'}</span><span>${esc(o)}${g ? ' <span class="mut small">(votre réponse)</span>' : ''}</span></div>`; }).join('')}
    ${show && c.x ? `<div class="expl">${esc(c.x)}</div>` : ''}</fieldset>`; }).join('');
}
function stPre(M, f) {
  if (!f.hasPre) return `<div class="card"><h2>Pas de pré-test pour ce module</h2><button class="btn" data-act="step" data-i="1">Consulter les supports →</button></div>`;
  if (S.quiz?.kind === 'pre') return `<h2>Pré-test</h2><p class="mut">Répondez sans chercher la réponse : ce test mesure votre point de départ et n'est pas éliminatoire.</p>${quizHTML()}`;
  const p = M.progress?.pre;
  if (p) return `<div class="score"><b>${pct(p.pct)}</b><div><h3 style="margin:0">Pré-test terminé</h3><span class="mut">${p.score} bonne(s) réponse(s) sur ${p.total} · ${fmtD(p.at)}</span></div><button class="btn" style="margin-left:auto" data-act="step" data-i="1">Consulter les supports →</button></div>
   ${M.corrections.pre ? `<h3>Correction du pré-test</h3>${corrHTML(M.pre, M.corrections.pre, true)}` : '<p class="mut">La correction du pré-test sera visible après le post-test.</p>'}`;
  return `<div class="card"><h2>Pré-test · ${M.pre.length} question(s)</h2><p class="mut">Quelques minutes pour faire le point sur vos connaissances. Votre score sera comparé à celui du post-test pour mesurer votre progression. Le pré-test ne se passe qu'une fois.</p><button class="btn" data-act="startq" data-k="pre">Commencer le pré-test</button></div>`;
}
function stPost(M, f) {
  if (!f.hasPost) return `<div class="card"><h2>Pas de post-test pour ce module</h2><button class="btn" data-act="step" data-i="3">Donner mon avis →</button></div>`;
  if (S.quiz?.kind === 'post') return `<h2>Post-test</h2><p class="mut">Seuil de réussite : ${M.pass} %.${M.time_limit ? ` Durée : ${M.time_limit} minutes, envoi automatique à la fin du temps.` : ''}</p>${quizHTML()}`;
  const st = M.state, at = M.progress?.post?.attempts || [];
  if (at.length) { const last = at.at(-1), gain = M.progress.pre ? st.best - M.progress.pre.pct : null, canRetry = !st.passed && st.left !== 0;
    return `<div class="score"><b>${pct(last.pct)}</b><div><h3 style="margin:0">${st.passed ? 'Post-test réussi' : 'Seuil non atteint'}</h3><span class="mut">Meilleur score ${pct(st.best)} · ${at.length} tentative(s)${st.left != null ? ` · ${st.left} restante(s)` : ''}${gain != null ? ` · progression ${gainTxt(gain)} depuis le pré-test` : ''}</span></div>
    <div class="row" style="margin-left:auto">${st.passed ? '<button class="btn" data-act="step" data-i="3">Donner mon avis →</button>' : ''}${canRetry ? '<button class="btn ghost" data-act="startq" data-k="post">Repasser le test</button>' : ''}</div></div>
    ${!st.passed && st.left === 0 ? '<div class="card" style="border-color:var(--bad);margin-bottom:16px">Vous avez utilisé toutes vos tentatives. Contactez votre formateur pour un accompagnement. Vous pouvez tout de même donner votre avis sur la formation.<div style="margin-top:10px"><button class="btn sm" data-act="step" data-i="3">Donner mon avis</button></div></div>' : ''}
    <h3>Correction</h3>${!M.corrections.full ? '<p class="mut small">Les bonnes réponses et les explications seront affichées une fois le test réussi. Revoyez les supports pour les questions fausses.</p>' : ''}${corrHTML(M.post, M.corrections.post || [], M.corrections.full)}`; }
  return `<div class="card"><h2>Post-test · ${M.post.length} question(s)</h2><p class="mut">Mesurez ce que vous avez retenu.${M.time_limit ? ` Vous aurez ${M.time_limit} minutes.` : ''}${M.max_attempts ? ` ${M.max_attempts} tentative(s) autorisée(s).` : ' Vous pourrez le repasser si besoin.'}</p><button class="btn" data-act="startq" data-k="post">Commencer le post-test</button></div>`;
}
// --- supports
function stSupports(M) {
  if (!M.supports.length) return `<div class="card empty">Aucun support pour ce module.</div>`;
  const seen = M.progress?.seen || {}, s = M.supports[S.mod.sup] || M.supports[0], all = M.supports.every(x => seen[x.id]);
  return `${M.description ? `<p>${esc(M.description)}</p>` : ''}<div class="player">
  <div class="chap" role="list">${M.supports.map((x, i) => `<button role="listitem" data-act="sup" data-i="${i}" class="${x.id === s.id ? 'on' : ''}"><span class="ck ${seen[x.id] ? 'd' : ''}">${seen[x.id] ? '✓' : i + 1}</span><span>${esc(x.title)}<br><span class="mut small">${{ pdf: 'Document', slides: 'Diaporama', video: 'Vidéo' }[x.kind]}</span></span></button>`).join('')}</div>
  <div><div class="viewer" id="viewer"><div class="vbar"><b class="small">${esc(s.title)}</b><div class="row">
   ${s.kind !== 'video' ? '<button class="btn sm ghost" data-act="prev" aria-label="Page précédente">←</button><span id="pg" class="small" style="min-width:70px;text-align:center">…</span><button class="btn sm ghost" data-act="next" aria-label="Page suivante">→</button>' : ''}
   <button class="btn sm ghost" data-act="fs">Plein écran</button>${s.kind === 'pdf' ? `<a class="btn sm ghost" href="/api/files/${s.id}" target="_blank" rel="noopener">Télécharger</a>` : ''}</div></div>
   <div class="stage" id="stage"><span class="mut">Chargement…</span></div></div>
   <div class="row" style="margin-top:14px">${seen[s.id] ? `<span class="tag ok">Consulté le ${fmtD(seen[s.id])}</span>` : `<button class="btn" data-act="seen" data-id="${s.id}">Marquer comme consulté</button>`}
   ${all ? '<button class="btn" data-act="step" data-i="2">Passer au post-test →</button>' : S.mod.sup < M.supports.length - 1 && seen[s.id] ? '<button class="btn ghost" data-act="sup" data-i="' + (S.mod.sup + 1) + '">Support suivant →</button>' : ''}
   <span class="mut small">Flèches ← → du clavier pour tourner les pages.</span></div></div></div>`;
}
async function showSupport() {
  const M = S.mod.M, s = M.supports[S.mod.sup]; if (!s) return; const stage = $('#stage'); S.view = { s, page: 1, n: 0 };
  if (s.kind === 'video') { stage.innerHTML = `<video controls preload="metadata" src="/api/files/${s.id}"></video>`; $('video', stage).addEventListener('ended', () => markSeen(s.id, true)); return; }
  if (s.kind === 'slides') { S.view.n = (s.slides || []).length; return drawPage(); }
  try { if (!S.pdf[s.id]) { const lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      S.pdf[s.id] = await lib.getDocument({ url: '/api/files/' + s.id, isEvalSupported: false, withCredentials: true }).promise; }
    if (S.view.s !== s) return; S.view.doc = S.pdf[s.id]; S.view.n = S.view.doc.numPages; drawPage(); }
  catch { stage.innerHTML = '<span class="mut">Impossible d’afficher ce document. Utilisez « Télécharger ».</span>'; }
}
let drawTok = 0;
async function drawPage() {
  const V = S.view, stage = $('#stage'); if (!V || !stage) return; const pg = $('#pg'); if (pg) pg.textContent = V.n ? `${V.page} / ${V.n}` : '0';
  if (V.s.kind === 'slides') { const sl = V.s.slides[V.page - 1]; stage.innerHTML = sl ? `<div class="slide"><h3>${esc(sl.t || 'Diapositive ' + V.page)}</h3><div class="sbody">${sl.p?.length ? `<ul>${sl.p.map(x => `<li class="l${Math.min(2, +x.l || 0)}">${esc(x.x)}</li>`).join('')}</ul>` : ''}${sl.i?.length ? `<div class="simgs">${sl.i.map(n => `<img src="/api/files/${V.s.id}/img/${encodeURIComponent(n)}" alt="">`).join('')}</div>` : ''}</div></div>` : '<span class="mut">Aucune diapositive.</span>'; }
  else { const tok = ++drawTok, page = await V.doc.getPage(V.page); if (tok !== drawTok) return;
    const w = Math.max(260, stage.clientWidth - 24), v1 = page.getViewport({ scale: 1 }), fs = document.fullscreenElement, sc = fs ? Math.min(w / v1.width, (stage.clientHeight - 24) / v1.height) : Math.min(w / v1.width, 2), dpr = window.devicePixelRatio || 1, vp = page.getViewport({ scale: sc * dpr });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; c.style.width = vp.width / dpr + 'px';
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; if (tok !== drawTok || !$('#stage')) return; $('#stage').replaceChildren(c); }
  if (V.n && V.page === V.n && !S.mod.M.progress?.seen?.[V.s.id]) markSeen(V.s.id, true);
}
function turn(d) { const V = S.view; if (!V?.n) return; V.page = Math.min(V.n, Math.max(1, V.page + d)); drawPage(); }
async function markSeen(sid, auto) { try { setM(await api('POST', `/api/modules/${S.mod.M.id}/seen`, { supportId: sid })); if (auto) toast('Support consulté en entier.');
  const keep = S.view; const html = stSupports(S.mod.M); $('#stepbody').innerHTML = html; drawModuleStepsOnly();
  if (keep && keep.s.kind !== 'video') { S.view = keep; drawPage(); } else showSupport(); } catch (e) { toast(e.message); } }
function drawModuleStepsOnly() { const f = flags(S.mod.M); $$('.steps button').forEach((b, i) => { b.disabled = !f.u[i]; b.classList.toggle('d', f.d[i]); b.querySelector('small').textContent = f.u[i] ? ['Faire le point', 'Consulter', 'Mesurer', 'Donner son avis', 'Obtenir'][i] : 'Verrouillé'; }); }
// --- évaluation
function stEval(M) {
  const e = M.progress?.eval;
  if (e && !S.mod.editEval) return `<div class="card"><h2>Merci pour votre avis</h2><p class="mut">Évaluation envoyée le ${fmtD(e.at)} · satisfaction moyenne ${satOf(e).toFixed(1)}/5. Elle aide les formateurs à améliorer le contenu et la plateforme.</p>
   <div class="row">${M.state.done ? '<button class="btn" data-act="step" data-i="4">Obtenir mon attestation →</button>' : '<span class="tag warn">Atteignez le seuil du post-test pour obtenir l’attestation</span>'}<button class="btn ghost" data-act="editev">Modifier mon avis</button></div></div>`;
  const r = e?.r || {};
  return `<form class="card" data-form="eval"><h2>Évaluation de la formation</h2><p class="mut">De 1 (pas du tout satisfait·e) à 5 (très satisfait·e). Vos réponses sont transmises aux formateurs.</p>
  ${CRIT.map(([g, cs]) => `<h3 style="margin-top:22px">${g}</h3>${cs.map(([k, l]) => `<div class="crit"><span id="lb-${k}">${l}</span><div class="rate" role="radiogroup" aria-labelledby="lb-${k}">${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="${k}" value="${v}" ${r[k] === v ? 'checked' : ''} aria-label="${v} sur 5"><span>${v}</span></label>`).join('')}</div></div>`).join('')}`).join('')}
  <h3 style="margin-top:22px" id="lb-nps">Recommanderiez-vous cette formation à un collègue ?</h3><p class="mut small">0 = pas du tout · 10 = sans hésiter</p>
  <div class="rate nps" role="radiogroup" aria-labelledby="lb-nps">${[...Array(11).keys()].map(v => `<label><input type="radio" name="nps" value="${v}" ${e?.nps === v ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
  ${field('Qu’allez-vous appliquer concrètement dans votre pratique ?', `<textarea id="ev-apply" name="apply">${esc(e?.apply || '')}</textarea>`, 'ev-apply')}
  ${field('Suggestions d’amélioration (contenu, pédagogie ou plateforme)', `<textarea id="ev-sugg" name="sugg">${esc(e?.sugg || '')}</textarea>`, 'ev-sugg')}
  <div class="row" style="margin-top:16px"><button class="btn">Envoyer mon évaluation</button><span class="mut small">Chaque critère doit être noté.</span></div></form>`;
}
// --- attestation et évaluation à distance
function stCert(M) {
  const p = M.progress; if (!M.state.done) return '<div class="card">Terminez toutes les étapes pour obtenir votre attestation.</div>';
  const due = p.completed_at + M.followup_days * 864e5, fu = p.followup;
  let follow = '';
  if (M.followup_days > 0) {
    if (fu) follow = `<div class="card sec"><h2>Évaluation à distance</h2><p class="mut">Merci ! Réponse envoyée le ${fmtD(fu.at)} : application ${esc(fu.applied)}.</p></div>`;
    else if (Date.now() >= due) follow = `<form class="card sec" data-form="follow"><h2>Évaluation à distance</h2><p class="mut">${M.followup_days} jours après la formation, avez-vous pu mettre en pratique ce que vous avez appris ?</p>
     <label class="f">Avez-vous appliqué la formation dans votre pratique ?</label><div class="row">${['oui', 'partiellement', 'non'].map(v => `<label class="opt" style="margin:0"><input type="radio" name="applied" value="${v}" required><span>${v[0].toUpperCase() + v.slice(1)}</span></label>`).join('')}</div>
     <label class="f" id="lb-imp">Effet perçu sur la qualité de vos soins (1 = aucun, 5 = très important)</label><div class="rate" role="radiogroup" aria-labelledby="lb-imp">${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="impact" value="${v}"><span>${v}</span></label>`).join('')}</div>
     <label class="f">Obstacles rencontrés</label>${OBST.map(o => `<label class="check"><input type="checkbox" name="obstacles" value="${esc(o)}">${esc(o)}</label>`).join('')}
     ${field('Qu’avez-vous changé dans votre pratique ?', '<textarea id="fu-ch" name="changes"></textarea>', 'fu-ch')}${field('Avez-vous besoin d’un complément de formation ?', '<textarea id="fu-nd" name="needs"></textarea>', 'fu-nd')}
     <button class="btn" style="margin-top:16px">Envoyer</button></form>`;
    else follow = `<div class="card sec mut">Une courte évaluation à distance vous sera proposée à partir du ${fmtD(due)} pour mesurer l'application de la formation dans votre pratique.</div>`;
  }
  return `<div class="cert">${LOGO(56, '#0d5c6e', '#fff')}<h2 style="margin-top:12px">Attestation de formation continue</h2><p>Nous attestons que</p><div class="nm">${esc(S.me.name)}</div><p class="mut" style="color:#566c72">${esc([S.me.profession, S.me.service].filter(Boolean).join(' · '))}</p><p>a suivi avec succès la formation</p>
  <h3 style="font-size:22px">« ${esc(M.title)} »</h3><div class="meta"><span><b>Durée</b><br>${esc(M.duration)} h</span>${M.post.length ? `<span><b>Post-test</b><br>${pct(M.state.best)}</span>` : ''}${p.pre && M.post.length ? `<span><b>Progression</b><br>${gainTxt(M.state.best - p.pre.pct)}</span>` : ''}<span><b>Date</b><br>${fmtD(p.completed_at)}</span></div>
  <p class="small" style="margin-top:18px;color:#566c72">Code de vérification : <b>${esc(p.cert_code)}</b></p></div>
  <div class="row" style="justify-content:center;margin-top:18px"><a class="btn" href="/api/modules/${M.id}/certificate.pdf">Télécharger l'attestation (PDF)</a><a class="btn ghost" href="/verifier/${esc(p.cert_code)}" target="_blank" rel="noopener">Page de vérification</a></div>${follow}`;
}
function bindModule() {
  const id = () => S.mod.M.id;
  S.H.startq = b => startQuiz(b.dataset.k);
  S.H.cancelq = () => { if (!confirm('Abandonner le test ? Vos réponses ne seront pas enregistrées.')) return; S.quiz = null; clearInterval(S.timer); drawModule(); };
  S.H['submit:quiz'] = () => submitQuiz();
  S.H.change = e => { const fs = e.target.closest('fieldset[data-qid]'); if (!fs || !S.quiz) return;
    S.quiz.ans[fs.dataset.qid] = $$('input:checked', fs).map(i => +i.value);
    const n = S.quiz.qs.filter(x => (S.quiz.ans[x.id] || []).length).length; $('#qcount').textContent = `${n} / ${S.quiz.qs.length} répondue(s)`; $('#subq').disabled = n < S.quiz.qs.length; };
  S.H.sup = b => { S.mod.sup = +b.dataset.i; $('#stepbody').innerHTML = stSupports(S.mod.M); showSupport(); };
  S.H.prev = () => turn(-1); S.H.next = () => turn(1);
  S.H.fs = () => { const v = $('#viewer'); (document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen?.())?.catch?.(() => { }); };
  S.H.seen = b => markSeen(+b.dataset.id);
  S.H.editev = () => { S.mod.editEval = true; drawModule(); };
  S.H['submit:eval'] = async (f, d) => { const r = {}; for (const [k] of CK) { if (!d.get(k)) return toast('Merci de noter chaque critère.'); r[k] = +d.get(k); }
    try { setM(await api('POST', `/api/modules/${id()}/eval`, { r, nps: d.get('nps') ?? null, apply: d.get('apply'), sugg: d.get('sugg') })); S.mod.editEval = false; toast('Merci, votre évaluation est enregistrée.'); S.mod.step = S.mod.M.state.done ? 4 : 3; drawModule(); } catch (e) { toast(e.message); } };
  S.H['submit:follow'] = async (f, d) => { try { setM(await api('POST', `/api/modules/${id()}/followup`, { applied: d.get('applied'), impact: d.get('impact'), obstacles: d.getAll('obstacles'), changes: d.get('changes'), needs: d.get('needs') })); toast('Merci pour ce retour.'); drawModule(); } catch (e) { toast(e.message); } };
}
document.addEventListener('keydown', e => { if (!S.view || !$('#stage') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; if (e.key === 'ArrowRight') turn(1); if (e.key === 'ArrowLeft') turn(-1); });
let lastW = 0; new ResizeObserver(() => { if (innerWidth !== lastW) { lastW = innerWidth; if (S.view?.doc && $('#stage')) drawPage(); } }).observe(document.body);
document.addEventListener('fullscreenchange', () => { if (S.view?.doc) setTimeout(drawPage, 100); });
// --- forum
async function loadForum() {
  const M = S.mod.M, posts = await api('GET', `/api/modules/${M.id}/posts`), th = posts.filter(p => !p.parent_id).reverse(), box = $('#forum'); if (!box) return;
  const who = p => `<b>${esc(p.name)}</b>${p.role !== 'participant' ? '<span class="staffb">Formateur</span>' : ''} <span class="mut small">· ${esc(p.profession || '')} · ${fmtD(p.created_at)}</span>`;
  const del = p => p.user_id === S.me.id || isStaff() ? ` <button class="btn sm ghost" data-act="delpost" data-id="${p.id}">Supprimer</button>` : '';
  box.innerHTML = `<form class="card" data-form="post"><h2>Poser une question</h2><p class="mut small">Vos questions et réponses sont visibles par tous les participants du module et par les formateurs.</p><textarea name="body" aria-label="Votre question" required></textarea><button class="btn" style="margin-top:10px">Publier</button></form>
  <div class="card sec">${th.length ? th.map(t => `<div class="post"><div class="row sp"><span>${who(t)}</span>${del(t)}</div><p style="margin:6px 0 0;white-space:pre-wrap">${esc(t.body)}</p>
   ${posts.filter(r => r.parent_id === t.id).map(r => `<div class="reply"><div class="row sp"><span>${who(r)}</span>${del(r)}</div><p style="margin:4px 0 0;white-space:pre-wrap">${esc(r.body)}</p></div>`).join('')}
   <form data-form="reply" data-parent="${t.id}" class="row" style="margin:10px 0 0 22px"><input type="text" name="body" placeholder="Répondre…" aria-label="Répondre" required style="flex:1 1 240px"><button class="btn sm">Répondre</button></form></div>`).join('') : '<p class="mut">Aucune question pour l’instant.</p>'}</div>`;
  S.H['submit:post'] = async (f, d) => { try { await api('POST', `/api/modules/${M.id}/posts`, { body: d.get('body') }); loadForum(); } catch (e) { toast(e.message); } };
  S.H['submit:reply'] = async (f, d) => { try { await api('POST', `/api/modules/${M.id}/posts`, { body: d.get('body'), parent_id: +f.dataset.parent }); loadForum(); } catch (e) { toast(e.message); } };
  S.H.delpost = async b => { if (!confirm('Supprimer ce message ?')) return; await api('DELETE', '/api/posts/' + b.dataset.id); loadForum(); };
}

/* ---------------- apprenant : mon suivi */
async function vJourney() {
  const list = await api('GET', '/api/catalog'), yr = new Date().getFullYear(), started = list.filter(m => m.state.started), done = list.filter(m => m.state.done);
  const hrs = done.filter(m => new Date(m.completed_at).getFullYear() === yr).reduce((s, m) => s + (+m.duration || 0), 0), goal = S.cfg.yearlyHours;
  const gains = started.filter(m => m.prePct != null && m.best != null).map(m => m.best - m.prePct), late = list.filter(m => m.assignment?.due_date && !m.state.done && daysTo(m.assignment.due_date) < 0);
  shell('suivi', `<div class="row sp"><div><h1>Mon suivi personnalisé</h1><p class="mut">Votre historique de formation continue, vos scores et votre progression.</p></div><a class="btn ghost" href="/api/me/transcript.pdf">Télécharger mon relevé (PDF)</a></div>
  <div class="kpis"><div class="kpi"><b>${hrs} h</b><span>validées en ${yr} (objectif ${goal} h)</span></div><div class="kpi"><b>${done.length}</b><span>formation(s) terminée(s)</span></div>
  <div class="kpi"><b>${pct(avg(started.map(m => m.best)))}</b><span>score moyen au post-test</span></div><div class="kpi"><b>${gainTxt(avg(gains))}</b><span>progression moyenne pré → post</span></div></div>
  ${goal ? `<div class="card" style="margin-bottom:18px">${meter('Objectif annuel de formation', Math.min(100, hrs / goal * 100), 100, 50)}<p class="small mut" style="margin:6px 0 0">${hrs >= goal ? 'Objectif atteint, bravo !' : `Encore ${goal - hrs} h pour atteindre votre objectif ${yr}.`}</p></div>` : ''}
  ${late.length ? `<div class="card" style="border-color:var(--bad);margin-bottom:18px"><h3>Formations obligatoires en retard</h3>${late.map(m => `<div class="list-item"><span class="grow">${esc(m.title)} — échéance ${fmtD(m.assignment.due_date)}</span><a class="btn sm" href="#/module/${m.id}">Reprendre</a></div>`).join('')}</div>` : ''}
  ${started.length ? `<div class="card"><table class="stack"><thead><tr><th>Formation</th><th class="n">Pré-test</th><th class="n">Post-test</th><th class="n">Progression</th><th>Statut</th><th></th></tr></thead><tbody>
  ${started.map(m => `<tr><td><b>${esc(m.title)}</b><br><span class="mut small">${esc(m.theme || '')} · ${esc(m.duration)} h</span></td><td class="n">${pct(m.prePct)}</td><td class="n">${pct(m.best)}</td><td class="n">${m.prePct != null && m.best != null ? gainTxt(m.best - m.prePct) : '—'}</td>
   <td>${m.state.done ? `<span class="tag ok">Terminée le ${fmtD(m.completed_at)}</span>` : '<span class="tag warn">En cours</span>'}</td>
   <td>${m.state.done ? `<a class="btn sm ghost" href="/api/modules/${m.id}/certificate.pdf">Attestation</a>` : `<a class="btn sm ghost" href="#/module/${m.id}">Continuer</a>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Vous n’avez pas encore commencé de formation. <a href="#/">Voir le catalogue</a></div>'}`);
}

/* ---------------- formateur : liste des modules */
async function vModules() {
  const list = await api('GET', '/api/admin/modules');
  shell('mods', `<div class="row sp"><div><h1>Modules de formation</h1><p class="mut">Créez un module, chargez vos supports PowerPoint, PDF ou vidéo, construisez les tests, puis publiez-le.</p></div><button class="btn" data-act="new">+ Nouveau module</button></div>
  ${list.length ? `<div class="grid" style="margin-top:12px">${list.map(m => `<article class="card mcard"><div class="row sp"><span class="tag ${m.status === 'publie' ? 'ok' : 'warn'}">${m.status === 'publie' ? 'Publié' : 'Brouillon'}</span><span class="mut small">${esc(m.theme || '')}</span></div>
   <h3 style="margin-top:12px">${esc(m.title)}</h3><p class="desc mut small">${m.supports.length} support(s) · ${m.pre.length} question(s) au pré-test · ${m.post.length} au post-test · ${esc(m.duration)} h<br>${m.nProgress} participant(s), ${m.nDone} ayant terminé${m.assignments.length ? ` · ${m.assignments.length} affectation(s)` : ''}</p>
   <div class="row"><a class="btn sm" href="#/admin/module/${m.id}">Modifier</a><a class="btn sm ghost" href="#/admin/rapports/md/${m.id}">Rapport</a><a class="btn sm ghost" href="#/module/${m.id}">Aperçu</a><button class="btn sm ghost" data-act="dup" data-id="${m.id}">Dupliquer</button><button class="btn sm danger" data-act="del" data-id="${m.id}">Supprimer</button></div></article>`).join('')}</div>`
    : '<div class="card empty"><h2>Aucun module</h2><p>Créez votre premier module de formation.</p><button class="btn" data-act="new">Créer un module</button></div>'}`);
  S.H.new = async () => { const m = await api('POST', '/api/admin/modules', { title: 'Nouveau module', duration: 2, pass: 70, followup_days: 30, open: true, pre: [], post: [] }); go('#/admin/module/' + m.id); };
  S.H.dup = async b => { const m = await api('POST', `/api/admin/modules/${b.dataset.id}/duplicate`); toast('Module dupliqué (brouillon).'); go('#/admin/module/' + m.id); };
  S.H.del = async b => { if (!confirm('Supprimer définitivement ce module, ses supports et les résultats des participants ?')) return; await api('DELETE', '/api/admin/modules/' + b.dataset.id); toast('Module supprimé.'); route(); };
}

/* ---------------- formateur : éditeur de module */
const newQ = (type = 'single') => ({ id: Math.random().toString(36).slice(2, 10), type, q: '', o: type === 'tf' ? ['Vrai', 'Faux'] : ['', '', ''], a: [], x: '' });
async function vEditor(id) {
  const [m, users] = await Promise.all([api('GET', '/api/admin/modules/' + id), api('GET', '/api/admin/users')]);
  S.E = m; S.users = users; S.etab = S.etab || 'info';
  const services = [...new Set(users.map(u => u.service).filter(Boolean))].sort();
  shell('mods', `<a class="btn sm ghost" href="#/admin">← Modules</a><div class="row sp" style="margin-top:14px"><h1 style="margin:0" id="e-h">${esc(m.title)}</h1><span class="tag ${m.status === 'publie' ? 'ok' : 'warn'}" id="e-st">${m.status === 'publie' ? 'Publié' : 'Brouillon'}</span></div>
  <div class="edtabs" style="margin-top:16px">${[['info', '1. Informations'], ['sup', '2. Supports'], ['tests', '3. Tests'], ['diff', '4. Diffusion']].map(([k, l]) => `<button data-act="etab" data-v="${k}" class="${S.etab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <section data-sec="info" class="card" ${S.etab === 'info' ? '' : 'hidden'}><h2>Informations</h2><div class="fgrid">
   ${field('Titre *', `<input type="text" id="e-title" data-f="title" value="${esc(m.title)}">`, 'e-title')}${field('Thème', `<input type="text" id="e-theme" data-f="theme" value="${esc(m.theme)}" placeholder="Pharmacovigilance, hygiène…" list="themes">`, 'e-theme')}
   ${field('Durée validée (heures)', `<input type="number" min="0" step="0.5" id="e-dur" data-f="duration" value="${esc(m.duration)}">`, 'e-dur')}</div>
   ${field('Description', `<textarea id="e-desc" data-f="description">${esc(m.description)}</textarea>`, 'e-desc')}${field('Objectifs pédagogiques', `<textarea id="e-obj" data-f="objectives">${esc(m.objectives)}</textarea>`, 'e-obj')}</section>
  <section data-sec="sup" class="card" ${S.etab === 'sup' ? '' : 'hidden'}><h2>Supports de formation</h2><p class="mut small">Ajoutez un ou plusieurs supports : ils forment les chapitres du module, dans l'ordre affiché. Les PowerPoint sont convertis en PDF sur le serveur pour conserver leur mise en page.</p>
   <div class="drop" id="drop"><p><b>Glissez vos fichiers ici</b> ou</p><label class="btn" for="e-file">Choisir des fichiers</label><input type="file" id="e-file" multiple hidden accept=".pdf,.pptx,.ppt,.odp,.mp4,.webm"><p class="mut small" style="margin:10px 0 0">PDF, PowerPoint (.pptx, .ppt), .odp, vidéo MP4 ou WebM</p><div id="upl"></div></div><div id="suplist" class="sec"></div></section>
  <section data-sec="tests" ${S.etab === 'tests' ? '' : 'hidden'}><div class="card"><h2>Réglages des tests</h2><div class="fgrid">
   ${field('Seuil de réussite au post-test (%)', `<input type="number" min="0" max="100" id="e-pass" data-f="pass" value="${esc(m.pass)}">`, 'e-pass')}
   ${field('Durée du post-test (minutes, 0 = illimitée)', `<input type="number" min="0" id="e-tl" data-f="time_limit" value="${esc(m.time_limit)}">`, 'e-tl')}
   ${field('Tentatives au post-test (0 = illimitées)', `<input type="number" min="0" id="e-ma" data-f="max_attempts" value="${esc(m.max_attempts)}">`, 'e-ma')}</div>
   <label class="check"><input type="checkbox" data-f="randomize" ${m.randomize ? 'checked' : ''}>Afficher les questions dans un ordre aléatoire</label></div>
   <div class="card sec" id="ed-pre"></div><div class="card sec" id="ed-post"></div></section>
  <section data-sec="diff" class="card" ${S.etab === 'diff' ? '' : 'hidden'}><h2>Diffusion</h2>
   ${field('Statut', `<select id="e-status" data-f="status">${opts([['brouillon', 'Brouillon (invisible pour les participants)'], ['publie', 'Publié']], m.status)}</select>`, 'e-status')}
   <label class="check"><input type="checkbox" data-f="open" ${m.open ? 'checked' : ''}>Visible dans le catalogue par tous les participants (sinon : uniquement par les personnes affectées)</label>
   ${field('Évaluation à distance de l’application (jours après la fin, 0 = désactivée)', `<input type="number" min="0" id="e-fu" data-f="followup_days" value="${esc(m.followup_days)}" style="max-width:200px">`, 'e-fu')}
   <h3 class="sec">Affectations obligatoires</h3><p class="mut small">Rendez le module obligatoire pour une profession, un service, une personne ou tout le monde, avec une échéance.</p><div id="asg"></div>
   <button class="btn sm ghost" data-act="addasg" style="margin-top:10px">+ Ajouter une affectation</button></section>
  <datalist id="themes"></datalist><datalist id="services">${opts(services)}</datalist>
  <div class="savebar"><div class="row"><button class="btn" data-act="save">Enregistrer</button>${m.status !== 'publie' ? '<button class="btn ghost" data-act="savepub">Enregistrer et publier</button>' : ''}<a class="btn ghost" href="#/module/${m.id}">Aperçu participant</a><span class="mut small" id="dirty"></span></div></div>`);
  drawSupports(); drawQs('pre'); drawQs('post'); drawAsg();
  const dirty = () => { S.dirty = true; $('#dirty').textContent = 'Modifications non enregistrées'; };
  S.H.etab = b => { S.etab = b.dataset.v; $$('.edtabs button').forEach(x => x.classList.toggle('on', x === b)); $$('[data-sec]').forEach(s => s.hidden = s.dataset.sec !== S.etab); };
  S.H.input = e => { const t = e.target;
    if (t.dataset.f) { S.E[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; if (t.dataset.f === 'title') $('#e-h').textContent = t.value; dirty(); }
    else if (t.dataset.q) { const [k, i, f, j] = t.dataset.q.split('|'); const qq = S.E[k][+i]; if (f === 'o') qq.o[+j] = t.value; else qq[f] = t.value; dirty(); }
    else if (t.dataset.st) { const s = S.E.supports.find(x => x.id === +t.dataset.st); if (s) s.title = t.value; dirty(); }
    else if (t.dataset.as) { const [i, f] = t.dataset.as.split('|'); S.E.assignments[+i][f] = t.value; dirty(); } };
  S.H.change = e => { const t = e.target;
    if (t.id === 'e-file') { upload([...t.files]); t.value = ''; return; }
    if (t.dataset.f) { S.H.input(e); return; }
    if (t.dataset.qa) { const [k, i] = t.dataset.qa.split('|'), qq = S.E[k][+i]; qq.a = $$(`[data-qa="${k}|${i}"]:checked`).map(x => +x.value); dirty(); return; }
    if (t.dataset.qt) { const [k, i] = t.dataset.qt.split('|'), qq = S.E[k][+i]; qq.type = t.value; if (t.value === 'tf') { qq.o = ['Vrai', 'Faux']; qq.a = qq.a.filter(x => x < 2).slice(0, 1); } else { if (qq.o.join() === 'Vrai,Faux') qq.o = ['', '', '']; if (t.value === 'single') qq.a = qq.a.slice(0, 1); } drawQs(k); dirty(); return; }
    if (t.dataset.as) { const [i, f] = t.dataset.as.split('|'); S.E.assignments[+i][f] = t.value; if (f === 'target_type') { S.E.assignments[+i].target_value = ''; drawAsg(); } dirty(); } };
  S.H.addq = b => { S.E[b.dataset.k].push(newQ(b.dataset.t)); drawQs(b.dataset.k); dirty(); };
  S.H.rmq = b => { S.E[b.dataset.k].splice(+b.dataset.i, 1); drawQs(b.dataset.k); dirty(); };
  S.H.mvq = b => { const a = S.E[b.dataset.k], i = +b.dataset.i, j = i + +b.dataset.d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; drawQs(b.dataset.k); dirty(); };
  S.H.addo = b => { const qq = S.E[b.dataset.k][+b.dataset.i]; if (qq.o.length < 8) qq.o.push(''); drawQs(b.dataset.k); dirty(); };
  S.H.rmo = b => { const qq = S.E[b.dataset.k][+b.dataset.i], j = +b.dataset.j; qq.o.splice(j, 1); qq.a = qq.a.filter(x => x !== j).map(x => x > j ? x - 1 : x); drawQs(b.dataset.k); dirty(); };
  S.H.copypre = () => { if (S.E.post.length && !confirm('Remplacer les questions du post-test par celles du pré-test ?')) return; S.E.post = S.E.pre.map(x => ({ ...JSON.parse(JSON.stringify(x)), id: Math.random().toString(36).slice(2, 10) })); drawQs('post'); dirty(); toast('Questions du pré-test reprises.'); };
  S.H.imp = b => { const k = b.dataset.k, box = $('#imp-' + k); box.hidden = !box.hidden; };
  S.H.doimp = b => { const k = b.dataset.k, qs = parseQuestions($('#impt-' + k).value); if (!qs.length) return toast('Aucune question reconnue : vérifiez le format.'); S.E[k].push(...qs); drawQs(k); dirty(); toast(qs.length + ' question(s) importée(s).'); };
  S.H.mvs = b => { const a = S.E.supports, i = +b.dataset.i, j = i + +b.dataset.d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; drawSupports(); dirty(); };
  S.H.rms = async b => { if (!confirm('Supprimer ce support ?')) return; const r = await api('DELETE', '/api/admin/supports/' + b.dataset.id); S.E.supports = mergeSupports(r.supports); drawSupports(); toast('Support supprimé.'); };
  S.H.addasg = () => { S.E.assignments.push({ target_type: 'all', target_value: '', due_date: '' }); drawAsg(); dirty(); };
  S.H.rmasg = b => { S.E.assignments.splice(+b.dataset.i, 1); drawAsg(); dirty(); };
  S.H.save = () => saveModule(false); S.H.savepub = () => saveModule(true);
  const drop = $('#drop'); ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => upload([...e.dataTransfer.files]));
}
function mergeSupports(fresh) { const titles = Object.fromEntries((S.E.supports || []).map(s => [s.id, s.title])), order = (S.E.supports || []).map(s => s.id);
  return fresh.map(s => ({ ...s, title: titles[s.id] ?? s.title })).sort((a, b) => { const ia = order.indexOf(a.id), ib = order.indexOf(b.id); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); }); }
function drawSupports() {
  const a = S.E.supports; $('#suplist').innerHTML = a.length ? a.map((s, i) => `<div class="list-item"><span class="tag">${i + 1}</span><div class="grow"><input type="text" data-st="${s.id}" value="${esc(s.title)}" aria-label="Titre du support"><span class="mut small">${esc(s.original_name || '')} · ${{ pdf: 'PDF', slides: 'Diaporama (' + (s.nSlides || 0) + ' diapositives, texte et images)', video: 'Vidéo' }[s.kind]}${s.size ? ' · ' + (s.size / 1048576).toFixed(1) + ' Mo' : ''}</span></div>
   <button class="btn sm ghost" data-act="mvs" data-i="${i}" data-d="-1" aria-label="Monter">↑</button><button class="btn sm ghost" data-act="mvs" data-i="${i}" data-d="1" aria-label="Descendre">↓</button><button class="btn sm danger" data-act="rms" data-id="${s.id}">Supprimer</button></div>`).join('') : '<p class="mut">Aucun support pour l’instant.</p>';
}
function upload(files) {
  const box = $('#upl'); const next = () => { const f = files.shift(); if (!f) return;
    const el = document.createElement('div'); el.className = 'small'; el.style.marginTop = '12px'; el.innerHTML = `${esc(f.name)} <span>0 %</span><div class="bar-p"><i></i></div>`; box.append(el);
    const fd = new FormData(); fd.append('file', f); const x = new XMLHttpRequest(); x.open('POST', `/api/admin/modules/${S.E.id}/supports`); x.setRequestHeader('X-Requested-With', 'campus');
    x.upload.onprogress = e => { if (e.lengthComputable) { const p = Math.round(e.loaded / e.total * 100); $('span', el).textContent = p < 100 ? p + ' %' : 'Traitement / conversion en cours…'; $('i', el).style.width = p + '%'; } };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { } if (x.status === 200) { S.E.supports = mergeSupports(d.supports); drawSupports(); el.remove(); toast(f.name + ' ajouté.'); } else { $('span', el).textContent = 'Échec : ' + (d.error || 'erreur'); } next(); };
    x.onerror = () => { $('span', el).textContent = 'Échec du téléversement'; next(); }; x.send(fd); };
  next();
}
function drawQs(k) {
  const qs = S.E[k], label = k === 'pre' ? 'Pré-test' : 'Post-test';
  $('#ed-' + k).innerHTML = `<div class="row sp"><h2 style="margin:0">${label} <span class="mut small">(${qs.length} question(s))</span></h2><div class="row">${k === 'post' ? '<button class="btn sm ghost" data-act="copypre">Reprendre les questions du pré-test</button>' : ''}<button class="btn sm ghost" data-act="imp" data-k="${k}">Importer du texte</button></div></div>
  <p class="mut small">${k === 'pre' ? 'Mesure le niveau de départ. ' : 'Mesure les acquis ; utiliser les mêmes questions qu’au pré-test permet de calculer précisément la progression. '}Cochez la ou les bonnes réponses.</p>
  <div id="imp-${k}" hidden class="qed"><p class="small"><b>Format :</b> une question par bloc, séparés par une ligne vide. Préfixez les bonnes réponses par <b>*</b>. Ligne facultative « Explication : … ».</p>
   <textarea id="impt-${k}" rows="8" placeholder="Quelle est la conduite à tenir…?&#10;*Bonne réponse&#10;Mauvaise réponse&#10;Explication : …"></textarea><button class="btn sm" data-act="doimp" data-k="${k}" style="margin-top:8px">Importer</button></div>
  ${qs.map((x, i) => `<div class="qed"><div class="row sp"><b>Question ${i + 1}</b><div class="row"><select data-qt="${k}|${i}" aria-label="Type de question" style="width:auto">${opts(Object.entries(QT), x.type)}</select>
   <button class="btn sm ghost" data-act="mvq" data-k="${k}" data-i="${i}" data-d="-1" aria-label="Monter">↑</button><button class="btn sm ghost" data-act="mvq" data-k="${k}" data-i="${i}" data-d="1" aria-label="Descendre">↓</button><button class="btn sm danger" data-act="rmq" data-k="${k}" data-i="${i}">Retirer</button></div></div>
   <input type="text" data-q="${k}|${i}|q" value="${esc(x.q)}" placeholder="Énoncé de la question" aria-label="Énoncé" style="margin-top:8px">
   ${x.o.map((o, j) => `<div class="oed"><input type="${x.type === 'multiple' ? 'checkbox' : 'radio'}" name="a-${k}-${i}" data-qa="${k}|${i}" value="${j}" ${x.a.includes(j) ? 'checked' : ''} aria-label="Bonne réponse : ${j + 1}">
    ${x.type === 'tf' ? `<span>${esc(o)}</span>` : `<input type="text" data-q="${k}|${i}|o|${j}" value="${esc(o)}" placeholder="Réponse ${j + 1}">${x.o.length > 2 ? `<button class="btn sm ghost" data-act="rmo" data-k="${k}" data-i="${i}" data-j="${j}" aria-label="Retirer la réponse">×</button>` : ''}`}</div>`).join('')}
   ${x.type !== 'tf' && x.o.length < 8 ? `<button class="btn sm ghost" data-act="addo" data-k="${k}" data-i="${i}" style="margin-top:8px">+ Réponse</button>` : ''}
   <input type="text" data-q="${k}|${i}|x" value="${esc(x.x)}" placeholder="Explication affichée dans la correction (recommandé)" style="margin-top:8px" aria-label="Explication"></div>`).join('')}
  <div class="row"><button class="btn sm ghost" data-act="addq" data-k="${k}" data-t="single">+ Choix unique</button><button class="btn sm ghost" data-act="addq" data-k="${k}" data-t="multiple">+ Choix multiple</button><button class="btn sm ghost" data-act="addq" data-k="${k}" data-t="tf">+ Vrai / Faux</button></div>`;
}
function parseQuestions(txt) {
  return txt.split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trim()).filter(Boolean)).filter(l => l.length >= 3).map(lines => {
    const x = lines.find(l => /^explication\s*:/i.test(l)), body = lines.filter(l => l !== x), q = body[0], os = body.slice(1);
    const o = os.map(l => l.replace(/^\*\s*/, '').replace(/^[-–•]\s*|^[a-hA-H][).]\s+/, '')), a = os.map((l, j) => l.startsWith('*') ? j : -1).filter(j => j >= 0);
    const tf = o.length === 2 && /^vrai$/i.test(o[0]) && /^faux$/i.test(o[1]);
    return { id: Math.random().toString(36).slice(2, 10), type: tf ? 'tf' : a.length > 1 ? 'multiple' : 'single', q, o: tf ? ['Vrai', 'Faux'] : o, a, x: x ? x.replace(/^explication\s*:\s*/i, '') : '' };
  }).filter(q => q.a.length);
}
function drawAsg() {
  const a = S.E.assignments;
  $('#asg').innerHTML = a.length ? a.map((x, i) => `<div class="list-item"><select data-as="${i}|target_type" aria-label="Public" style="flex:0 1 200px">${opts([['all', 'Tous les participants'], ['profession', 'Une profession'], ['service', 'Un service'], ['user', 'Une personne']], x.target_type)}</select>
   ${x.target_type === 'profession' ? `<select data-as="${i}|target_value" aria-label="Profession" style="flex:1 1 200px"><option value="">— Profession —</option>${opts(S.cfg.professions, x.target_value)}</select>`
      : x.target_type === 'service' ? `<input type="text" list="services" data-as="${i}|target_value" value="${esc(x.target_value)}" placeholder="Service" aria-label="Service" style="flex:1 1 200px">`
        : x.target_type === 'user' ? `<select data-as="${i}|target_value" aria-label="Personne" style="flex:1 1 200px"><option value="">— Personne —</option>${opts(S.users.filter(u => u.role === 'participant').map(u => [u.id, u.name + ' (' + (u.profession || u.email) + ')']), x.target_value)}</select>` : '<span class="grow"></span>'}
   <label class="small" style="display:flex;gap:8px;align-items:center;flex:0 1 230px">Échéance <input type="date" data-as="${i}|due_date" value="${esc(x.due_date || '')}"></label><button class="btn sm danger" data-act="rmasg" data-i="${i}">Retirer</button></div>`).join('') : '<p class="mut small">Aucune affectation : le module est facultatif.</p>';
}
async function saveModule(publish) {
  const E = S.E;
  for (const k of ['pre', 'post']) for (const [i, x] of E[k].entries()) {
    const bad = !x.q.trim() ? 'énoncé manquant' : x.o.filter(o => o.trim()).length < 2 ? 'au moins 2 réponses' : !x.a.length ? 'bonne réponse non cochée' : x.a.some(j => !x.o[j]?.trim()) ? 'la bonne réponse est vide' : '';
    if (bad) { S.H.etab($(`.edtabs button[data-v="tests"]`)); return toast(`${k === 'pre' ? 'Pré-test' : 'Post-test'}, question ${i + 1} : ${bad}.`); }
  }
  if (E.assignments.some(a => a.target_type !== 'all' && !a.target_value)) { S.H.etab($(`.edtabs button[data-v="diff"]`)); return toast('Complétez ou retirez les affectations incomplètes.'); }
  const clean = qs => qs.map(x => { const keep = x.o.map((o, j) => ({ o: o.trim(), j })).filter(y => y.o); return { ...x, o: keep.map(y => y.o), a: x.a.map(j => keep.findIndex(y => y.j === j)).filter(j => j >= 0) }; });
  try { const r = await api('PUT', '/api/admin/modules/' + E.id, { ...E, status: publish ? 'publie' : E.status, pre: clean(E.pre), post: clean(E.post), supportOrder: E.supports.map(s => s.id), supportTitles: E.supports.map(s => ({ id: s.id, title: s.title })) });
    S.dirty = false; toast(publish || r.status === 'publie' ? 'Module enregistré et publié.' : 'Brouillon enregistré.'); route(); } catch (e) { toast(e.message); }
}

/* ---------------- rapports */
function matches(a, u) { return a.target_type === 'all' || (a.target_type === 'profession' && a.target_value === u.profession) || (a.target_type === 'service' && a.target_value.toLowerCase() === (u.service || '').toLowerCase()) || (a.target_type === 'user' && +a.target_value === u.id); }
function dueFor(m, u) { let b = null; for (const a of m.assignments) if (matches(a, u) && (!b || (a.due_date && (!b.due_date || a.due_date < b.due_date)))) b = a; return b; }
async function vReports(tab, arg) {
  const R = S.rep = await api('GET', '/api/admin/reports'); S.rf = S.rf || { prof: '', serv: '' };
  const services = [...new Set(R.users.map(u => u.service).filter(Boolean))].sort();
  const yr = new Date().getFullYear(), modById = Object.fromEntries(R.modules.map(m => [m.id, m]));
  const users = R.users.filter(u => (!S.rf.prof || u.profession === S.rf.prof) && (!S.rf.serv || u.service === S.rf.serv)), uid = new Set(users.map(u => u.id));
  const P = R.progress.filter(p => uid.has(p.user_id) && modById[p.module_id]);
  const passed = p => p.post && p.post.best >= modById[p.module_id].pass;
  const gainOf = rows => avg(rows.filter(p => p.pre && p.post).map(p => p.post.best - p.pre.pct));
  const fus = P.map(p => p.followup).filter(Boolean), npsOf = evs => { const n = evs.filter(e => typeof e?.nps === 'number'); return n.length ? Math.round((n.filter(e => e.nps >= 9).length - n.filter(e => e.nps <= 6).length) / n.length * 100) : null; };
  const overdue = []; for (const m of R.modules) if (m.status === 'publie' && m.assignments.length) for (const u of users) { const a = dueFor(m, u); if (!a) continue; const p = P.find(x => x.user_id === u.id && x.module_id === m.id); if (p?.completed_at) continue; overdue.push({ m, u, a, p, late: a.due_date && a.due_date < today() }); }
  overdue.sort((x, y) => (x.a.due_date || '9999').localeCompare(y.a.due_date || '9999'));
  const done = P.filter(p => p.completed_at).length;
  let html = `<div class="row sp"><div><h1>Rapports</h1><p class="mut">Suivi des participants, des acquis, de la satisfaction et de l'application sur le terrain.</p></div><a class="btn ghost" href="/api/admin/export.csv">Exporter (CSV pour Excel)</a></div>
  <div class="filters"><select id="f-prof" aria-label="Profession"><option value="">Toutes les professions</option>${opts(S.cfg.professions, S.rf.prof)}</select><select id="f-serv" aria-label="Service"><option value="">Tous les services</option>${opts(services, S.rf.serv)}</select></div>
  <div class="kpis"><div class="kpi"><b>${users.length}</b><span>participants (${new Set(P.map(p => p.user_id)).size} actifs)</span></div><div class="kpi"><b>${P.length ? pct(done / P.length * 100) : '—'}</b><span>taux de complétion</span></div>
  <div class="kpi"><b>${gainTxt(gainOf(P))}</b><span>gain moyen pré → post</span></div><div class="kpi"><b>${(v => v == null ? '—' : v.toFixed(1) + '/5')(avg(P.map(p => satOf(p.eval))))}</b><span>satisfaction moyenne</span></div>
  <div class="kpi"><b>${fus.length ? pct(fus.filter(f => f.applied !== 'non').length / fus.length * 100) : '—'}</b><span>appliquent la formation (à distance)</span></div><div class="kpi"><b style="${overdue.some(o => o.late) ? 'color:var(--bad)' : ''}">${overdue.filter(o => o.late).length}</b><span>formations obligatoires en retard</span></div></div>
  <div class="tabs">${[['ov', 'Par module'], ['pp', 'Participants'], ['gr', 'Par groupe'], ['md', 'Détail d’un module'], ['ech', 'Échéances']].map(([v, l]) => `<button data-act="rtab" data-v="${v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (tab === 'ov') html += `<div class="card scroll"><table class="stack"><thead><tr><th>Module</th><th class="n">Inscrits</th><th class="n">Terminé</th><th class="n">Pré-test</th><th class="n">Post-test</th><th class="n">Gain</th><th class="n">Réussite</th><th class="n">Satisfaction</th><th class="n">NPS</th><th></th></tr></thead><tbody>
   ${R.modules.map(m => { const rs = P.filter(p => p.module_id === m.id), t = rs.filter(p => p.post); return `<tr><td><b>${esc(m.title)}</b>${m.status !== 'publie' ? ' <span class="tag warn">Brouillon</span>' : ''}</td><td class="n">${rs.length}</td><td class="n">${rs.filter(p => p.completed_at).length}</td><td class="n">${pct(avg(rs.map(p => p.pre?.pct)))}</td><td class="n">${pct(avg(rs.map(p => p.post?.best)))}</td><td class="n">${gainTxt(gainOf(rs))}</td><td class="n">${t.length ? pct(t.filter(passed).length / t.length * 100) : '—'}</td><td class="n">${(v => v == null ? '—' : v.toFixed(1))(avg(rs.map(p => satOf(p.eval))))}</td><td class="n">${(v => v == null ? '—' : v)(npsOf(rs.map(p => p.eval)))}</td><td><a class="btn sm ghost" href="#/admin/rapports/md/${m.id}">Détail</a></td></tr>`; }).join('')}</tbody></table></div>`;
  if (tab === 'pp') { html += `<div class="filters"><input type="search" id="f-q" placeholder="Rechercher un participant" aria-label="Rechercher"></div><div class="card scroll"><table class="stack" id="pptab"><thead><tr><th>Participant</th><th>Profession · service</th><th class="n">Commencés</th><th class="n">Terminés</th><th class="n">Heures ${yr}</th><th class="n">Post moy.</th><th class="n">Gain</th><th>Dernière activité</th><th></th></tr></thead><tbody>
   ${users.map(u => { const rs = P.filter(p => p.user_id === u.id), late = overdue.filter(o => o.u.id === u.id && o.late).length, h = rs.filter(p => p.completed_at && new Date(p.completed_at).getFullYear() === yr).reduce((s, p) => s + modById[p.module_id].duration, 0), last = Math.max(0, ...rs.map(p => p.updated_at || 0));
     return `<tr data-name="${esc((u.name + ' ' + u.email).toLowerCase())}"><td><b>${esc(u.name)}</b>${late ? ` <span class="tag bad">${late} en retard</span>` : ''}${rs.some(p => p.post && !passed(p)) ? ' <span class="tag warn">à accompagner</span>' : ''}</td><td>${esc([u.profession, u.service].filter(Boolean).join(' · ') || '—')}</td><td class="n">${rs.length}</td><td class="n">${rs.filter(p => p.completed_at).length}</td><td class="n">${h} h</td><td class="n">${pct(avg(rs.map(p => p.post?.best)))}</td><td class="n">${gainTxt(gainOf(rs))}</td><td>${last ? fmtD(last) : '—'}</td><td><a class="btn sm ghost" href="#/admin/participant/${u.id}">Fiche</a></td></tr>`; }).join('') || '<tr><td colspan="9" class="mut">Aucun participant.</td></tr>'}</tbody></table></div>`; }
  if (tab === 'gr') { const grp = key => { const g = {}; for (const u of users) (g[u[key] || 'Non renseigné'] ||= []).push(u); return Object.entries(g).sort((a, b) => b[1].length - a[1].length); };
    const tbl = (title, key) => `<div class="card scroll"><h2>${title}</h2><table class="stack"><thead><tr><th>${title.replace('Par ', '')}</th><th class="n">Participants</th><th class="n">Complétion</th><th class="n">Post moy.</th><th class="n">Gain</th><th class="n">Heures ${yr} / pers.</th><th class="n">Satisfaction</th></tr></thead><tbody>
     ${grp(key).map(([k, us]) => { const ids = new Set(us.map(u => u.id)), rs = P.filter(p => ids.has(p.user_id)), h = rs.filter(p => p.completed_at && new Date(p.completed_at).getFullYear() === yr).reduce((s, p) => s + modById[p.module_id].duration, 0);
       return `<tr><td><b>${esc(k)}</b></td><td class="n">${us.length}</td><td class="n">${rs.length ? pct(rs.filter(p => p.completed_at).length / rs.length * 100) : '—'}</td><td class="n">${pct(avg(rs.map(p => p.post?.best)))}</td><td class="n">${gainTxt(gainOf(rs))}</td><td class="n">${(h / us.length).toFixed(1)} h</td><td class="n">${(v => v == null ? '—' : v.toFixed(1))(avg(rs.map(p => satOf(p.eval))))}</td></tr>`; }).join('')}</tbody></table></div>`;
    html += tbl('Par profession', 'profession') + '<div class="sec"></div>' + tbl('Par service', 'service'); }
  if (tab === 'md') { const m = modById[+arg] || R.modules[0];
    if (!m) html += '<div class="card empty">Aucun module.</div>';
    else { const rs = P.filter(p => p.module_id === m.id), t = rs.filter(p => p.post), evs = rs.map(p => p.eval).filter(Boolean), fu = rs.map(p => p.followup).filter(Boolean);
      const qa = m.post.map((x, i) => { const w = t.filter(p => p.post.last?.length); return { i, q: x.q, ok: w.length ? w.filter(p => p.post.last.find(d => d.id === x.id)?.ok).length / w.length * 100 : null }; }).sort((a, b) => (a.ok ?? 101) - (b.ok ?? 101));
      html += `<label class="f" for="r-mod">Module</label><select id="r-mod" style="max-width:560px">${opts(R.modules.map(o => [o.id, o.title]), m.id)}</select>
      <div class="two sec"><div class="card"><h3>Acquis (${rs.length} inscrit(s), ${rs.filter(p => p.completed_at).length} terminé(s))</h3>${meter('Moyenne au pré-test', avg(rs.map(p => p.pre?.pct)), 100, 50)}${meter('Moyenne au post-test', avg(rs.map(p => p.post?.best)), 100, m.pass)}${meter('Taux de réussite', t.length ? t.filter(passed).length / t.length * 100 : null, 100, 70)}
       <p class="mut small" style="margin-top:8px">Tentatives moyennes : ${(v => v == null ? '—' : v.toFixed(1))(avg(t.map(p => p.post.tries)))} · seuil ${m.pass} %</p>
       <h3 style="margin-top:20px">Analyse des questions du post-test</h3><p class="mut small">Pourcentage de bonnes réponses (dernière tentative). Les questions les moins réussies signalent un point du support à renforcer.</p>${qa.length ? qa.map(x => meter(`Q${x.i + 1}. ${x.q}`, x.ok, 100, 60)).join('') : '<p class="mut">Pas de post-test.</p>'}</div>
      <div class="card"><h3>Satisfaction (${evs.length} avis)</h3>${CRIT.map(([g, cs]) => `<p class="mut small" style="margin:12px 0 2px"><b>${g}</b></p>${cs.map(([k, l]) => meter(l, avg(evs.map(e => e.r?.[k])), 5, 60)).join('')}`).join('')}
       <p style="margin-top:12px"><b>Score de recommandation (NPS) :</b> ${(v => v == null ? '—' : (v > 0 ? '+' : '') + v)(npsOf(evs))} <span class="mut small">(de −100 à +100)</span></p></div></div>
      <div class="two sec"><div class="card"><h3>Évaluation à distance (${fu.length} réponse(s))</h3>${fu.length ? `${['oui', 'partiellement', 'non'].map(v => meter('Application : ' + v, fu.filter(f => f.applied === v).length / fu.length * 100, 100, 0)).join('')}${meter('Effet perçu sur les soins', avg(fu.map(f => f.impact)), 5, 60)}
       <p class="mut small" style="margin:14px 0 2px"><b>Obstacles cités</b></p>${OBST.map(o => meter(o, fu.filter(f => f.obstacles?.includes(o)).length / fu.length * 100, 100, 0)).join('')}${fu.filter(f => f.changes).map(f => `<div class="quote">${esc(f.changes)}</div>`).join('')}${fu.filter(f => f.needs).length ? `<p class="mut small" style="margin:14px 0 2px"><b>Besoins de complément</b></p>${fu.filter(f => f.needs).map(f => `<div class="quote">${esc(f.needs)}</div>`).join('')}` : ''}` : `<p class="mut">${m.followup_days ? `Proposée ${m.followup_days} jours après la fin de la formation.` : 'Désactivée pour ce module.'}</p>`}</div>
      <div class="card"><h3>Ce que les participants vont appliquer</h3>${evs.filter(e => e.apply).map(e => `<div class="quote">${esc(e.apply)}</div>`).join('') || '<p class="mut">Aucun commentaire.</p>'}<h3 style="margin-top:20px">Suggestions d'amélioration</h3>${evs.filter(e => e.sugg).map(e => `<div class="quote">${esc(e.sugg)}</div>`).join('') || '<p class="mut">Aucune suggestion.</p>'}</div></div>
      <div class="card sec scroll"><h3>Participants du module</h3><table class="stack"><thead><tr><th>Participant</th><th class="n">Pré</th><th class="n">Post</th><th class="n">Tentatives</th><th class="n">Satisfaction</th><th>Statut</th></tr></thead><tbody>${rs.map(p => { const u = R.users.find(x => x.id === p.user_id); return `<tr><td><a href="#/admin/participant/${u.id}">${esc(u.name)}</a></td><td class="n">${pct(p.pre?.pct)}</td><td class="n">${pct(p.post?.best)}</td><td class="n">${p.post?.tries ?? '—'}</td><td class="n">${(v => v == null ? '—' : v.toFixed(1))(satOf(p.eval))}</td><td>${p.completed_at ? `<span class="tag ok">Terminé ${fmtD(p.completed_at)}</span>` : p.post && !passed(p) ? '<span class="tag bad">Seuil non atteint</span>' : '<span class="tag warn">En cours</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="mut">Aucun participant.</td></tr>'}</tbody></table></div>`; } }
  if (tab === 'ech') html += `<div class="card scroll"><p class="mut small">Formations obligatoires non terminées, par échéance.</p><table class="stack"><thead><tr><th>Participant</th><th>Formation</th><th>Échéance</th><th>Avancement</th><th></th></tr></thead><tbody>
   ${overdue.map(o => `<tr><td><b>${esc(o.u.name)}</b><br><span class="mut small">${esc(o.u.profession || '')}</span></td><td>${esc(o.m.title)}</td><td>${o.a.due_date ? (o.late ? `<span class="tag bad">${fmtD(o.a.due_date)} · en retard</span>` : fmtD(o.a.due_date)) : 'Sans échéance'}</td><td>${o.p ? (o.p.post ? 'Post-test ' + pct(o.p.post.best) : o.p.pre ? 'Pré-test fait' : 'Commencé') : '<span class="mut">Pas commencé</span>'}</td><td><a class="btn sm ghost" href="#/admin/participant/${o.u.id}">Fiche</a></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Aucune formation obligatoire en attente.</td></tr>'}</tbody></table></div>`;
  shell('rep', html);
  S.H.rtab = b => go('#/admin/rapports/' + b.dataset.v);
  S.H.change = e => { if (e.target.id === 'f-prof') { S.rf.prof = e.target.value; route(); } if (e.target.id === 'f-serv') { S.rf.serv = e.target.value; route(); } if (e.target.id === 'r-mod') go('#/admin/rapports/md/' + e.target.value); };
  S.H.input = e => { if (e.target.id === 'f-q') { const v = e.target.value.toLowerCase(); $$('#pptab tbody tr[data-name]').forEach(tr => tr.hidden = !tr.dataset.name.includes(v)); } };
}
async function vParticipant(id) {
  const R = S.rep = await api('GET', '/api/admin/reports'), u = R.users.find(x => x.id === id); if (!u) return shell('rep', '<div class="card empty">Participant introuvable.</div>');
  const rows = R.modules.map(m => ({ m, p: R.progress.find(p => p.user_id === id && p.module_id === m.id), a: dueFor(m, u) })).filter(r => r.p || (r.a && r.m.status === 'publie'));
  const yr = new Date().getFullYear(), h = rows.filter(r => r.p?.completed_at && new Date(r.p.completed_at).getFullYear() === yr).reduce((s, r) => s + r.m.duration, 0);
  shell('rep', `<a class="btn sm ghost" href="#/admin/rapports/pp">← Participants</a><div class="row sp" style="margin-top:14px"><div><h1 style="margin:0">${esc(u.name)}</h1><p class="mut">${esc([u.profession, u.service, u.email].filter(Boolean).join(' · '))} · inscrit·e le ${fmtD(u.created_at)} · dernière connexion ${fmtD(u.last_login)}</p></div><a class="btn ghost" href="/api/admin/users/${u.id}/transcript.pdf">Relevé de formation (PDF)</a></div>
  <div class="kpis"><div class="kpi"><b>${h} h / ${R.settings.yearlyHours} h</b><span>objectif ${yr}</span></div><div class="kpi"><b>${rows.filter(r => r.p?.completed_at).length}</b><span>formation(s) terminée(s)</span></div><div class="kpi"><b>${pct(avg(rows.map(r => r.p?.post?.best)))}</b><span>post-test moyen</span></div><div class="kpi"><b>${gainTxt(avg(rows.filter(r => r.p?.pre && r.p?.post).map(r => r.p.post.best - r.p.pre.pct)))}</b><span>progression moyenne</span></div></div>
  <div class="card scroll"><table class="stack"><thead><tr><th>Formation</th><th class="n">Pré</th><th class="n">Post</th><th class="n">Tentatives</th><th class="n">Gain</th><th class="n">Satisfaction</th><th>Statut</th><th></th></tr></thead><tbody>
  ${rows.map(({ m, p, a }) => `<tr><td><b>${esc(m.title)}</b>${a ? `<br><span class="small mut">Obligatoire${a.due_date ? ' · échéance ' + fmtD(a.due_date) : ''}</span>` : ''}</td><td class="n">${pct(p?.pre?.pct)}</td><td class="n">${pct(p?.post?.best)}</td><td class="n">${p?.post?.tries ?? '—'}</td><td class="n">${p?.pre && p?.post ? gainTxt(p.post.best - p.pre.pct) : '—'}</td><td class="n">${(v => v == null ? '—' : v.toFixed(1))(satOf(p?.eval))}</td>
   <td>${!p ? (a?.due_date && a.due_date < today() ? '<span class="tag bad">En retard, pas commencé</span>' : '<span class="mut">Pas commencé</span>') : p.completed_at ? `<span class="tag ok">Terminé ${fmtD(p.completed_at)}</span>` : p.post && p.post.best < m.pass ? '<span class="tag bad">Seuil non atteint</span>' : '<span class="tag warn">En cours</span>'}</td>
   <td>${p?.completed_at ? `<a class="btn sm ghost" href="/api/admin/users/${u.id}/certificate/${m.id}.pdf">Attestation</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">Aucune formation.</td></tr>'}</tbody></table></div>
  <div class="card sec"><h3>Commentaires et évaluations à distance</h3>${rows.filter(r => r.p?.eval?.apply || r.p?.eval?.sugg || r.p?.followup).map(({ m, p }) => `<p style="margin:14px 0 4px"><b>${esc(m.title)}</b></p>${p.eval?.apply ? `<div class="quote">Va appliquer : ${esc(p.eval.apply)}</div>` : ''}${p.eval?.sugg ? `<div class="quote">Suggère : ${esc(p.eval.sugg)}</div>` : ''}${p.followup ? `<div class="quote">À distance : application <b>${esc(p.followup.applied)}</b>${p.followup.obstacles?.length ? ' · obstacles : ' + esc(p.followup.obstacles.join(', ')) : ''}${p.followup.changes ? ' · ' + esc(p.followup.changes) : ''}</div>` : ''}`).join('') || '<p class="mut">Aucun commentaire.</p>'}</div>`);
}

/* ---------------- administration : utilisateurs et paramètres */
const ROLES = [['participant', 'Participant'], ['formateur', 'Formateur'], ['admin', 'Administrateur']];
async function vUsers() {
  const users = await api('GET', '/api/admin/users');
  shell('users', `<div class="row sp"><div><h1>Utilisateurs</h1><p class="mut">${users.length} compte(s). Les participants peuvent aussi s'inscrire eux-mêmes si l'option est activée dans les paramètres.</p></div></div>
  <div class="two"><form class="card" data-form="nu"><h2>Créer un compte</h2><div class="fgrid">${field('Nom et prénom', '<input type="text" id="u-name" name="name" required>', 'u-name')}${field('E-mail', '<input type="email" id="u-email" name="email" required>', 'u-email')}
   ${field('Rôle', `<select id="u-role" name="role">${opts(ROLES)}</select>`, 'u-role')}${field('Profession', `<select id="u-prof" name="profession"><option value=""></option>${opts(S.cfg.professions)}</select>`, 'u-prof')}</div>${field('Service', '<input type="text" id="u-serv" name="service">', 'u-serv')}
   <button class="btn" style="margin-top:16px">Créer</button><div id="nu-res"></div></form>
  <form class="card" data-form="imp"><h2>Importer une liste</h2><p class="small mut">Fichier CSV ou texte collé, une personne par ligne : <b>e-mail ; nom ; profession ; service ; rôle</b> (rôle facultatif). Un mot de passe provisoire est généré pour chacun.</p>
   <input type="file" id="u-file" accept=".csv,.txt" aria-label="Fichier CSV" style="margin-bottom:8px"><textarea name="csv" id="u-csv" rows="5" placeholder="awa.diallo@exemple.org;Awa Diallo;Infirmier·ère;Maternité"></textarea><button class="btn" style="margin-top:10px">Importer</button><div id="imp-res"></div></form></div>
  <div class="filters sec"><input type="search" id="u-q" placeholder="Rechercher" aria-label="Rechercher"><select id="u-rf" aria-label="Rôle"><option value="">Tous les rôles</option>${opts(ROLES)}</select></div>
  <div class="card scroll"><table class="stack" id="utab"><thead><tr><th>Nom</th><th>Rôle</th><th>Profession</th><th>Service</th><th>Actif</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
  ${users.map(u => `<tr data-k="${esc((u.name + ' ' + u.email + ' ' + u.service).toLowerCase())}" data-r="${u.role}"><td><b>${esc(u.name)}</b><br><span class="mut small">${esc(u.email)}</span></td>
   <td><select data-u="${u.id}|role" aria-label="Rôle">${opts(ROLES, u.role)}</select></td><td><select data-u="${u.id}|profession" aria-label="Profession"><option value=""></option>${opts(S.cfg.professions, u.profession)}</select></td>
   <td><input type="text" data-u="${u.id}|service" value="${esc(u.service)}" aria-label="Service"></td><td><input type="checkbox" data-u="${u.id}|active" ${u.active ? 'checked' : ''} aria-label="Compte actif" style="width:22px;height:22px"></td><td>${fmtD(u.last_login)}</td>
   <td><div class="row"><button class="btn sm ghost" data-act="reset" data-id="${u.id}">Lien de mot de passe</button>${u.id !== S.me.id ? `<button class="btn sm danger" data-act="deluser" data-id="${u.id}">Supprimer</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`);
  const secret = (title, txt) => `<div class="sec"><p class="small"><b>${title}</b></p><div class="secret">${esc(txt)}</div><button type="button" class="btn sm ghost" data-act="copy" data-t="${esc(txt)}">Copier</button></div>`;
  S.H.copy = async b => { try { await navigator.clipboard.writeText(b.dataset.t); toast('Copié.'); } catch { toast('Copie impossible : sélectionnez le texte.'); } };
  S.H['submit:nu'] = async (f, d) => { try { const b = Object.fromEntries(d), r = await api('POST', '/api/admin/users', b); f.reset(); $('#nu-res').innerHTML = secret('Compte créé. Transmettez ces identifiants à la personne (mot de passe à changer dans son profil) :', `${b.email} / ${r.password}`); } catch (e) { toast(e.message); } };
  S.H['submit:imp'] = async (f, d) => { try { const r = await api('POST', '/api/admin/users/import', { csv: d.get('csv') }), ok = r.filter(x => x.password);
    $('#imp-res').innerHTML = `<p class="small" style="margin-top:12px">${ok.length} compte(s) créé(s), ${r.length - ok.length} ignoré(s).</p>${r.filter(x => x.error).map(x => `<p class="small mut">Ligne ${x.line} (${esc(x.email || '')}) : ${esc(x.error)}</p>`).join('')}${ok.length ? secret('Identifiants provisoires :', ok.map(x => `${x.email} ; ${x.password}`).join('\n')) : ''}`; } catch (e) { toast(e.message); } };
  S.H.reset = async b => { try { const r = await api('POST', `/api/admin/users/${b.dataset.id}/reset`); const td = b.closest('td'); td.insertAdjacentHTML('beforeend', `<div class="secret small">${esc(r.link)}</div><p class="small mut">Lien valable 72 h, à transmettre à la personne.</p>`); b.remove(); } catch (e) { toast(e.message); } };
  S.H.deluser = async b => { if (!confirm('Supprimer ce compte et tous ses résultats ?')) return; try { await api('DELETE', '/api/admin/users/' + b.dataset.id); toast('Compte supprimé.'); route(); } catch (e) { toast(e.message); } };
  S.H.change = async e => { const t = e.target;
    if (t.id === 'u-file') { const f = t.files[0]; if (f) $('#u-csv').value = await f.text(); return; }
    if (t.id === 'u-rf') return filt();
    if (t.dataset.u) { const [id, k] = t.dataset.u.split('|'); try { await api('PUT', '/api/admin/users/' + id, { [k]: t.type === 'checkbox' ? t.checked : t.value }); toast('Enregistré.'); } catch (er) { toast(er.message); route(); } } };
  const filt = () => { const v = $('#u-q').value.toLowerCase(), r = $('#u-rf').value; $$('#utab tbody tr').forEach(tr => tr.hidden = !(tr.dataset.k.includes(v) && (!r || tr.dataset.r === r))); };
  S.H.input = e => { if (e.target.id === 'u-q') filt(); };
}
async function vSettings() {
  const s = await api('GET', '/api/admin/settings');
  shell('set', `<h1>Paramètres de la plateforme</h1><form class="card" data-form="set" style="max-width:720px">${field('Nom de la structure (affiché sur la plateforme et les attestations)', `<input type="text" id="s-o" name="orgName" value="${esc(s.orgName)}">`, 's-o')}
  <label class="check"><input type="checkbox" name="allowSignup" ${s.allowSignup ? 'checked' : ''}>Autoriser l'inscription libre des participants</label>
  ${field('Objectif annuel de formation par professionnel (heures)', `<input type="number" min="0" id="s-h" name="yearlyHours" value="${esc(s.yearlyHours)}" style="max-width:200px">`, 's-h')}
  ${field('Professions proposées (une par ligne)', `<textarea id="s-p" name="professions" rows="9">${esc(s.professions.join('\n'))}</textarea>`, 's-p')}
  <button class="btn" style="margin-top:16px">Enregistrer</button></form>`);
  S.H['submit:set'] = async (f, d) => { try { await api('PUT', '/api/admin/settings', { orgName: d.get('orgName'), allowSignup: d.get('allowSignup') === 'on', yearlyHours: d.get('yearlyHours'), professions: d.get('professions').split('\n') }); S.cfg = await api('GET', '/api/config'); toast('Paramètres enregistrés.'); route(); } catch (e) { toast(e.message); } };
}

boot();
