/* אזור הניהול של מקהלת פרחי שמיים — מחובר לנתונים האמיתיים בוורדפרס.
   השרת מוסיף את window.PS_MANAGE: מצב הכניסה, כתובת הנתונים ומפתח אבטחה (nonce). */
(() => {
  'use strict';
  const boot = window.PS_MANAGE || { state: 'login', rest: '/wp-json/ps/v1/' };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;

  const BRANCHES = { 'ramat-eshkol': ['רמת אשכול', 'ירושלים'], 'neve-yaakov': ['נווה יעקב', 'ירושלים'], 'ramah-a': ['רמה א׳', 'בית שמש'], 'ramah-d': ['רמה ד׳', 'בית שמש'] };
  const STATUSES = [['new', 'חדשה'], ['contacted', 'נוצר קשר'], ['audition', 'נקבע מבדק'], ['accepted', 'התקבל לחוג'], ['declined', 'לא התאים']];
  const statusLabel = Object.fromEntries(STATUSES);
  const TOPICS = { songs: 'שירים חדשים', classes: 'פתיחת רישום', shows: 'הופעות' };
  const SOURCES = { class: 'טופס החוגים', club: 'הרשמה לעדכונים', manual: 'נוסף מהניהול', import: 'מרשימה' };
  const KID_SOURCES = { form: 'טופס באתר', manual: 'נוסף ידנית', import: 'מרשימה' };

  const toastEl = $('.toast'); let toastT;
  const toast = (msg) => { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2800); };

  async function api(path, body, method) {
    const opts = { credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (boot.nonce) opts.headers['X-WP-Nonce'] = boot.nonce;
    if (body !== undefined) { opts.method = method || 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(boot.rest + path, opts);
    let json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    if (!res.ok || !json || json.ok === false) { const er = new Error((json && (json.code || json.message)) || 'error'); er.status = res.status; er.data = json; throw er; }
    return json;
  }

  /* ---------- מסך כניסה / אין הרשאה ---------- */
  const gate = $('[data-gate]'); const app = $('[data-app]');
  const gateText = $('[data-gate-text]'); const gateForm = $('[data-gate-form]'); const gateErr = $('[data-gate-err]');
  const logout = async () => {
    try { await api('logout', {}); } catch (e) { /* ממשיכים */ }
    document.cookie = 'ps_m=; Max-Age=0; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    location.reload();
  };
  if (boot.state !== 'ok') {
    gate.hidden = false;
    if (boot.state === 'denied') {
      gateText.textContent = `המשתמש ${boot.user ? boot.user.email : ''} אינו מוגדר כמנהל. אם זו טעות — פנו למי שבנה את האתר.`;
      $('[data-gate-logout]').hidden = false;
      $('[data-gate-logout]').addEventListener('click', logout);
    } else {
      gateText.textContent = boot.google
        ? 'כניסה בלחיצה עם חשבון Google, או בקישור למייל — בלי סיסמה. הכניסה פתוחה רק למנהלי המקהלה.'
        : 'כניסה בלי סיסמה: מזינים את המייל, ומקבלים קישור כניסה. הכניסה פתוחה רק למנהלי המקהלה.';
      gateForm.hidden = false;
      if (boot.google) {
        // כניסה עם Google — בחירת חשבון בלחיצה
        const gWrap = $('[data-gate-google]');
        const sc = document.createElement('script');
        sc.src = 'https://accounts.google.com/gsi/client?hl=he'; sc.async = true;
        sc.onload = () => {
          try {
            window.google.accounts.id.initialize({ client_id: boot.google, ux_mode: 'popup', auto_select: false, context: 'signin', itp_support: true,
              callback: async (resp) => {
                gateErr.textContent = '';
                try { await api('google', { credential: resp && resp.credential, to: 'manage' }); location.reload(); }
                catch (err) { gateErr.textContent = err.status === 429 ? 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.' : 'הכניסה עם Google לא הצליחה. אפשר לנסות שוב, או להיכנס בקישור למייל.'; }
              } });
            window.google.accounts.id.renderButton($('[data-gate-google-btn]'), { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width: 320, locale: 'he' });
            gWrap.hidden = false;
          } catch (e) { /* נשארת הכניסה במייל */ }
        };
        document.head.appendChild(sc);
      }
      const started = Date.now();
      gateForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = gateForm.elements.email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { gateErr.textContent = 'נא לכתוב כתובת מייל תקינה.'; gateForm.elements.email.focus(); return; }
        gateErr.textContent = '';
        const btn = $('button', gateForm); btn.disabled = true;
        try {
          await api('login', { email, lang: 'he', to: 'manage', t: Date.now() - started, website: gateForm.elements.website.value });
          gateForm.hidden = true;
          gateText.innerHTML = `שלחנו קישור כניסה אל <bdi>${esc(email)}</bdi>. הקישור תקף לחצי שעה. לא הגיע? כדאי להציץ בספאם.`;
        } catch (err) {
          gateErr.textContent = err.status === 429 ? 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.' : 'משהו השתבש. נסו שוב בעוד רגע.';
        } finally { btn.disabled = false; }
      });
      setTimeout(() => gateForm.elements.email.focus(), 50);
    }
    return;
  }
  gate.hidden = true; app.hidden = false;
  const u = boot.user || {};
  $('[data-user-name]').textContent = u.name || '';
  $('[data-user-email]').textContent = u.email || '';
  $('[data-avatar]').textContent = (u.name || u.email || '?').trim().charAt(0).toUpperCase();
  $('[data-logout]').addEventListener('click', logout);
  if (boot.wpadmin) { const w = $('[data-wpadmin]'); w.href = boot.wpadmin; w.hidden = false; }

  /* ---------- לשוניות ---------- */
  const tabs = $$('[role="tab"]');
  const select = (tab, focus) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
    try { history.replaceState(null, '', '#' + tab.dataset.tab); } catch (e) { /* */ }
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const keys = { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 };
      let n = null;
      if (e.key in keys) n = (i + keys[e.key] + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
      if (n != null) { e.preventDefault(); select(tabs[n], true); }
    });
  });
  const fromHash = tabs.find((t) => '#' + t.dataset.tab === location.hash);
  if (fromHash) select(fromHash);

  const fmtDate = (iso, withTime = true) => {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat('he-IL', withTime ? { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(iso)); } catch (e) { return iso; }
  };
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s\-()]/g, '');
  const csv = (rows) => '﻿' + rows.map((r) => r.map((v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const download = (name, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const today = () => new Date().toISOString().slice(0, 10);

  let D = { inquiries: [], subscribers: [], members: [], exclusive: [], mailings: [], songs: [] };
  const loadErr = $('[data-load-error]');
  async function load() {
    try {
      D = await api('admin/data');
      ['inquiries', 'subscribers', 'members', 'exclusive', 'mailings', 'songs'].forEach((k) => { if (!Array.isArray(D[k])) D[k] = []; });
      if (!D.reach) D.reach = { connected: false, ready: false };
      loadErr.hidden = true;
      $$('[data-notify]').forEach((el) => { el.textContent = D.notify || ''; });
      renderReach(); renderChannel(); renderBookings(); renderInquiries(); renderSubs(); renderMembers(); renderExcl(); renderMailings(); renderSongs(); refreshPreview();
    } catch (err) {
      loadErr.hidden = false;
      loadErr.textContent = err.status === 403 || err.status === 401 ? 'פג תוקף הכניסה. רעננו את הדף (ואם צריך — היכנסו שוב).' : 'לא הצלחנו לטעון את הנתונים. בדקו את החיבור ורעננו את הדף.';
    }
  }

  /* ---------- פניות ---------- */
  const q = $('#q'); const fBranch = $('#f-branch'); const fStatus = $('#f-status'); const fHideTest = $('#f-hide-test');
  Object.entries(BRANCHES).forEach(([id, [n, c]]) => fBranch.insertAdjacentHTML('beforeend', `<option value="${id}">${esc(n)} · ${esc(c)}</option>`));
  STATUSES.filter(([k]) => k !== 'accepted').forEach(([k, v]) => fStatus.insertAdjacentHTML('beforeend', `<option value="${k}">${esc(v)}</option>`));
  const rowsEl = $('[data-rows]');
  let current = [];
  function renderInquiries() {
    const all = D.inquiries.filter((x) => x.status !== 'accepted'); // מי שהתקבל — בלשונית ״ילדי החוגים״
    const counts = { new: 0, contacted: 0, audition: 0, accepted: 0 };
    D.inquiries.forEach((x) => { if (!x.test && x.status in counts) counts[x.status]++; });
    Object.entries(counts).forEach(([k, v]) => { $(`[data-stat="${k}"]`).textContent = v; });
    $('[data-new-count]').textContent = counts.new || '';
    const term = norm(q.value);
    current = all.filter((x) => (!fBranch.value || x.branch === fBranch.value) && (!fStatus.value || x.status === fStatus.value)
      && (!fHideTest.checked || !x.test)
      && (!term || [x.parent, x.child, x.phone, x.email].some((v) => norm(v).includes(term))));
    $$('[data-status-card]').forEach((c) => c.setAttribute('aria-pressed', String(fStatus.value === c.dataset.statusCard)));
    $('[data-result-line]').textContent = `מוצגות ${current.length} פניות מתוך ${all.length}`;
    $('[data-empty]').hidden = current.length > 0;
    $('[data-trash-tests]').hidden = !all.some((x) => x.test);
    rowsEl.innerHTML = current.map((x) => {
      const [bn, bc] = BRANCHES[x.branch] || [x.branch, ''];
      const tel = String(x.phone || '').replace(/[^\d+]/g, '');
      return `<tr class="${x.status === 'new' ? 'is-new' : ''}" data-id="${x.id}">
        <td data-label="תאריך">${esc(fmtDate(x.date))}${x.mailed || (x.source && x.source !== 'form') ? '' : '<div class="mail-flag">המייל לא נשלח</div>'}</td>
        <td data-label="הורה"><div class="cell-main">${esc(x.parent || '—')}${x.status === 'new' ? '<span class="tag-new">חדש</span>' : ''}${x.test ? '<span class="tag-test">בדיקה</span>' : ''}${x.lang === 'en' ? '<span class="tag-en">EN</span>' : ''}${x.source === 'manual' || x.source === 'import' ? `<span class="tag-src">${KID_SOURCES[x.source]}</span>` : ''}</div>
          <div class="cell-sub">${tel ? `<a href="tel:${esc(tel)}" dir="ltr">${icon('phone')}${esc(x.phone)}</a>` : ''}${x.email ? `<a href="mailto:${esc(x.email)}" dir="ltr">${icon('mail')}${esc(x.email)}</a>` : ''}</div></td>
        <td data-label="ילד"><div class="cell-main">${x.child ? `${esc(x.child)}${x.age ? ', ' + esc(x.age) : ''}` : x.age ? `בן ${esc(x.age)}` : '—'}</div>${x.cheder || x.grade ? `<div class="cell-sub"><span>${esc([x.cheder, x.grade ? 'כיתה ' + x.grade : ''].filter(Boolean).join(' · '))}</span></div>` : ''}
          ${x.notes ? `<p class="parent-note">״${esc(x.notes)}״</p>` : ''}</td>
        <td data-label="חוג"><div class="cell-main">${esc(bn)}</div><div class="cell-sub"><span>${esc(bc)}</span></div></td>
        <td data-label="סטטוס"><label class="sr" for="st-${x.id}">סטטוס הפנייה של ${esc(x.parent)}</label>
          <select class="status-sel" id="st-${x.id}" data-status-for="${x.id}" data-s="${x.status}">${STATUSES.map(([k, v]) => `<option value="${k}"${k === x.status ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>${reachFlag(x)}</td>
        <td data-label="הערה פנימית"><label class="sr" for="nt-${x.id}">הערה פנימית על ${esc(x.parent)}</label>
          <textarea class="note-in" id="nt-${x.id}" rows="1" data-note-for="${x.id}" placeholder="למשל: מבדק ביום ג׳">${esc(x.note)}</textarea></td>
        <td class="cell-act"><div class="acts"><button type="button" class="row-edit" data-edit-inq="${x.id}" aria-label="עריכת הפרטים של ${esc(x.child || x.parent)}" title="עריכת פרטים">${icon('edit')}</button><button type="button" class="row-del" data-del-inq="${x.id}" aria-label="העברת הפנייה של ${esc(x.child || x.parent)} לפח" title="העברה לפח">${icon('trash')}</button></div></td>
      </tr>`;
    }).join('');
    renderKids();
  }
  const findInq = (id) => D.inquiries.find((x) => String(x.id) === String(id));
  $('#panel').addEventListener('change', async (e) => { // פניות וגם ילדי החוגים
    const sel = e.target.closest('[data-status-for]');
    if (sel) {
      const x = findInq(sel.dataset.statusFor); const prev = x.status;
      x.status = sel.value; sel.dataset.s = sel.value;
      try {
        const r = await api('admin/inquiry/' + x.id, { status: sel.value });
        if (r && r.item) Object.assign(x, r.item);
        const inList = D.reach && D.reach.ready && x.status === 'accepted' && x.reach === 'in';
        const moved = x.status === 'accepted' && prev !== 'accepted' ? ` · עבר לילדי החוגים (${(BRANCHES[x.branch] || [''])[0]})` : prev === 'accepted' && x.status !== 'accepted' ? ' · חזר לפניות' : '';
        toast(`הסטטוס עודכן: ${statusLabel[sel.value]}${moved}${inList ? ' · ההורה נכנס לרשימת התפוצה של החוג' : ''}`); renderInquiries();
      }
      catch (err) { x.status = prev; sel.value = prev; sel.dataset.s = prev; toast('השמירה לא הצליחה. נסו שוב.'); }
      return;
    }
    const note = e.target.closest('[data-note-for]');
    if (note) {
      const x = findInq(note.dataset.noteFor);
      note.classList.add('is-saving');
      try { await api('admin/inquiry/' + x.id, { note: note.value }); x.note = note.value; note.classList.remove('is-saving'); note.classList.add('is-saved'); setTimeout(() => note.classList.remove('is-saved'), 1500); toast('ההערה נשמרה'); }
      catch (err) { note.classList.remove('is-saving'); toast('ההערה לא נשמרה. נסו שוב.'); }
    }
  });
  $('#panel').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit-inq]');
    if (ed) { const x = findInq(ed.dataset.editInq); if (x) openKid(x); return; }
    const b = e.target.closest('[data-del-inq]'); if (!b) return;
    const x = findInq(b.dataset.delInq);
    if (!confirm(`להעביר לפח את ${[x.child, x.parent].filter(Boolean).join(' / ')}?\nאפשר לשחזר מהפח בוורדפרס.`)) return;
    try { await api('admin/inquiry/' + x.id, { delete: true }); D.inquiries = D.inquiries.filter((y) => y !== x); renderInquiries(); toast('הפנייה הועברה לפח'); }
    catch (err) { toast('המחיקה לא הצליחה. נסו שוב.'); }
  });
  $('[data-trash-tests]').addEventListener('click', async () => {
    const tests = D.inquiries.filter((x) => x.test);
    if (!tests.length || !confirm(`להעביר לפח את כל ${tests.length} פניות הבדיקה?`)) return;
    for (const x of tests) { try { await api('admin/inquiry/' + x.id, { delete: true }); D.inquiries = D.inquiries.filter((y) => y !== x); } catch (err) { /* ממשיכים */ } }
    renderInquiries(); toast('פניות הבדיקה הועברו לפח');
  });
  [q, fBranch, fStatus, fHideTest].forEach((el) => el.addEventListener(el.type === 'search' ? 'input' : 'change', renderInquiries));
  $$('[data-status-card]').forEach((c) => c.addEventListener('click', () => { fStatus.value = fStatus.value === c.dataset.statusCard ? '' : c.dataset.statusCard; renderInquiries(); }));
  $('[data-go-kids]').addEventListener('click', () => select($('#tab-kids'), true));
  $('[data-export]').addEventListener('click', () => {
    const head = ['תאריך', 'שם ההורה', 'טלפון', 'מייל', 'שם הילד', 'גיל', 'תלמוד תורה', 'כיתה', 'חוג', 'סטטוס', 'הערה פנימית', 'הערות', 'מקור', 'בדיקה'];
    download(`פניות-לחוגים-${today()}.csv`, csv([head, ...current.map((x) => [fmtDate(x.date), x.parent, x.phone, x.email, x.child, x.age || '', x.cheder, x.grade, (BRANCHES[x.branch] || [x.branch]).join(' · '), statusLabel[x.status], x.note, x.notes, KID_SOURCES[x.source] || '', x.test ? 'כן' : ''])]));
  });

  /* ---------- עדכונים במייל ---------- */
  const qSubs = $('#q-subs'); const fVerified = $('#f-verified');
  let topicFilter = ''; let subsCurrent = [];
  function renderSubs() {
    const all = D.subscribers;
    Object.keys(TOPICS).forEach((k) => { $(`[data-topic-count="${k}"]`).textContent = all.filter((s) => s.verified && s.topics.includes(k)).length; });
    $$('[data-topic-card]').forEach((c) => c.setAttribute('aria-pressed', String(topicFilter === c.dataset.topicCard)));
    const term = norm(qSubs.value);
    subsCurrent = all.filter((s) => (!topicFilter || s.topics.includes(topicFilter)) && (!fVerified.checked || s.verified) && (!term || norm(s.name).includes(term) || norm(s.email).includes(term)));
    const ok = all.filter((s) => s.verified).length;
    $('[data-subs-line]').textContent = `מוצגים ${subsCurrent.length} מתוך ${all.length} · ${ok} אישרו את הכתובת`;
    $('[data-subs-empty]').hidden = all.length > 0;
    $('[data-subs]').innerHTML = subsCurrent.map((s) => `<tr data-id="${s.id}">
      <td data-label="נרשם">${esc(fmtDate(s.date))}</td>
      <td data-label="שם ומייל"><div class="cell-main">${esc(s.name || '—')}${s.test ? '<span class="tag-test">בדיקה</span>' : ''}${s.lang === 'en' ? '<span class="tag-en">EN</span>' : ''}</div><div class="cell-sub"><a href="mailto:${esc(s.email)}" dir="ltr">${icon('mail')}${esc(s.email)}</a></div></td>
      <td data-label="נושאים"><div class="chips-row">${s.topics.map((t) => `<span class="mini-chip">${esc(TOPICS[t] || t)}</span>`).join('')}</div></td>
      <td data-label="מקור">${esc(SOURCES[s.source] || s.source)}</td>
      <td data-label="מצב">${s.verified ? `<span class="state ok">${s.source === 'manual' || s.source === 'import' ? 'מאושר' : 'אישר במייל'}</span>` : '<span class="state wait">ממתין לאישור</span>'}</td>
      <td class="cell-act"><button type="button" class="row-del" data-del-sub="${s.id}" aria-label="הסרת ${esc(s.email)} מהעדכונים" title="הסרה מהעדכונים">${icon('trash')}</button></td>
    </tr>`).join('');
  }
  [qSubs, fVerified].forEach((el) => el.addEventListener(el.type === 'search' ? 'input' : 'change', renderSubs));
  $$('[data-topic-card]').forEach((c) => c.addEventListener('click', () => { topicFilter = topicFilter === c.dataset.topicCard ? '' : c.dataset.topicCard; renderSubs(); }));
  $('[data-subs]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-sub]'); if (!b) return;
    const s = D.subscribers.find((x) => String(x.id) === b.dataset.delSub);
    if (!confirm(`להסיר את ${s.email} מהעדכונים? (למשל, אם ביקש להפסיק לקבל)`)) return;
    try { await api('admin/subscriber/' + s.id, { delete: true }); D.subscribers = D.subscribers.filter((x) => x !== s); renderSubs(); toast('הכתובת הוסרה מהעדכונים'); }
    catch (err) { toast('ההסרה לא הצליחה. נסו שוב.'); }
  });
  $('[data-copy-emails]').addEventListener('click', async () => {
    const list = subsCurrent.filter((s) => s.verified && !s.test).map((s) => s.email);
    if (!list.length) { toast('אין כתובות מאושרות בתצוגה הנוכחית'); return; }
    try { await navigator.clipboard.writeText(list.join(', ')); toast(`הועתקו ${list.length} כתובות — הדביקו בשדה ״עותק מוסתר״`); }
    catch (err) { prompt('העתיקו את הכתובות:', list.join(', ')); }
  });
  $('[data-export-subs]').addEventListener('click', () => {
    download(`עדכונים-במייל-${today()}.csv`, csv([['נרשם', 'שם', 'מייל', 'נושאים', 'מקור', 'אישר במייל'], ...subsCurrent.map((s) => [fmtDate(s.date), s.name, s.email, s.topics.map((t) => TOPICS[t] || t).join(', '), SOURCES[s.source] || s.source, s.verified ? 'כן' : 'לא'])]));
  });

  /* ---------- רשומים לאתר ---------- */
  function renderMembers() {
    const all = D.members;
    $('[data-members-line]').textContent = `${all.length} משתמשים · ${all.filter((m) => m.manager).length} מנהלים`;
    $('[data-members]').innerHTML = all.map((m) => `<tr>
      <td data-label="שם ומייל"><div class="cell-main">${esc(m.name)}</div><div class="cell-sub"><a href="mailto:${esc(m.email)}" dir="ltr">${icon('mail')}${esc(m.email)}</a></div></td>
      <td data-label="נרשם">${esc(fmtDate(m.joined, false))}</td>
      <td data-label="כניסה אחרונה">${m.last ? esc(fmtDate(m.last.replace(' ', 'T'))) : '—'}</td>
      <td data-label="תפקיד"><span class="role${m.manager ? ' is-manager' : ''}">${m.manager ? 'מנהל' : m.wp ? 'וורדפרס' : 'רשום'}</span></td>
      <td class="cell-act">${m.manager || m.wp ? '' : `<button type="button" class="row-del" data-del-member="${m.id}" aria-label="מחיקת המשתמש ${esc(m.email)}" title="מחיקת המשתמש">${icon('trash')}</button>`}</td>
    </tr>`).join('');
  }
  $('[data-members]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-member]'); if (!b) return;
    const m = D.members.find((x) => String(x.id) === b.dataset.delMember);
    if (!confirm(`למחוק את המשתמש ${m.email}? הוא יוכל להירשם שוב בעתיד.`)) return;
    try { await api('admin/member/' + m.id, { delete: true }); D.members = D.members.filter((x) => x !== m); renderMembers(); toast('המשתמש נמחק'); }
    catch (err) { toast('המחיקה לא הצליחה.'); }
  });

  /* ---------- מאחורי הקלעים ---------- */
  const ef = $('[data-excl-form]'); const eMsg = $('[data-excl-msg]');
  let editing = null;
  const ytId = (v) => { const s = String(v || '').trim(); if (/^[\w-]{11}$/.test(s)) return s; const m = /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(s); return m ? m[1] : ''; };
  function renderExcl() {
    const all = D.exclusive;
    $('[data-excl-empty]').hidden = all.length > 0;
    $('[data-excl-list]').innerHTML = all.map((x) => `<li class="card excl-item${x.status === 'draft' ? ' is-draft' : ''}">
      <div class="thumb"${x.video ? ` style="background-image:url('https://i.ytimg.com/vi/${esc(x.video)}/mqdefault.jpg')"` : ''}>${x.video ? icon('play') : icon('star')}</div>
      <div class="body">
        <span class="pill${x.status === 'draft' ? ' pill-draft' : ' pill-mint'}">${x.status === 'draft' ? 'טיוטה — לא מוצג' : 'מוצג לרשומים'}</span>
        <h2>${esc(x.title)}</h2>
        ${x.text ? `<p class="text">${esc(x.text)}</p>` : ''}
        <p class="meta">${esc(fmtDate(x.date, false))}${x.video ? ' · סרטון' : ''}${x.title_en ? ' · יש גם באנגלית' : ''}</p>
        <div class="card-actions">
          <button type="button" class="btn btn-light" data-excl-edit="${x.id}">${icon('edit')}עריכה</button>
          <button type="button" class="btn btn-light" data-excl-toggle="${x.id}">${x.status === 'draft' ? 'פרסום' : 'הסתרה'}</button>
          <button type="button" class="btn btn-danger-light" data-excl-del="${x.id}">${icon('trash')}מחיקה</button>
        </div>
      </div></li>`).join('');
  }
  const formData = () => ({
    title: ef.elements.title.value.trim(), text: ef.elements.text.value.trim(), video: ef.elements.video.value.trim(),
    vertical: ef.elements.vertical.checked, status: ef.elements.draft.checked ? 'draft' : 'publish',
    title_en: ef.elements.title_en.value.trim(), text_en: ef.elements.text_en.value.trim(),
  });
  const resetForm = () => {
    ef.reset(); editing = null; eMsg.textContent = ''; eMsg.classList.remove('is-error');
    $('[data-excl-form-title]').textContent = 'הוספת תוכן'; $('[data-excl-submit]').textContent = 'פרסום באתר'; $('[data-excl-cancel]').hidden = true;
    $$('[aria-invalid]', ef).forEach((el) => el.removeAttribute('aria-invalid'));
  };
  ef.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData();
    $$('[aria-invalid]', ef).forEach((el) => el.removeAttribute('aria-invalid'));
    eMsg.classList.add('is-error');
    if (!d.title) { eMsg.textContent = 'חסרה כותרת.'; ef.elements.title.setAttribute('aria-invalid', 'true'); ef.elements.title.focus(); return; }
    if (d.video && !ytId(d.video)) { eMsg.textContent = 'הקישור לסרטון לא מזוהה. הדביקו קישור מיוטיוב (רגיל, קצר או שורטס).'; ef.elements.video.setAttribute('aria-invalid', 'true'); ef.elements.video.focus(); return; }
    eMsg.classList.remove('is-error'); eMsg.textContent = 'שומר…';
    const btn = $('button[type="submit"]', ef); btn.disabled = true;
    try {
      const res = await api('admin/exclusive' + (editing ? '/' + editing : ''), d);
      if (editing) D.exclusive = D.exclusive.map((x) => (x.id === res.item.id ? res.item : x));
      else D.exclusive.unshift(res.item);
      const was = editing; resetForm(); renderExcl();
      toast(was ? 'השינויים נשמרו' : (d.status === 'draft' ? 'נשמר כטיוטה' : 'פורסם באתר לכל הרשומים'));
    } catch (err) {
      eMsg.classList.add('is-error'); eMsg.textContent = 'השמירה לא הצליחה. בדקו את הפרטים ונסו שוב.';
    } finally { btn.disabled = false; }
  });
  $('[data-excl-cancel]').addEventListener('click', resetForm);
  $('[data-excl-list]').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-excl-edit]');
    const tg = e.target.closest('[data-excl-toggle]');
    const dl = e.target.closest('[data-excl-del]');
    const t = ed || tg || dl; if (!t) return;
    const id = Number(t.dataset.exclEdit || t.dataset.exclToggle || t.dataset.exclDel);
    const x = D.exclusive.find((y) => y.id === id); if (!x) return;
    if (ed) {
      editing = x.id;
      ef.elements.title.value = x.title; ef.elements.text.value = x.text; ef.elements.video.value = x.video ? `https://youtu.be/${x.video}` : '';
      ef.elements.vertical.checked = !!x.vertical; ef.elements.draft.checked = x.status === 'draft';
      ef.elements.title_en.value = x.title_en || ''; ef.elements.text_en.value = x.text_en || '';
      $('[data-excl-form-title]').textContent = 'עריכת תוכן'; $('[data-excl-submit]').textContent = 'שמירת השינויים'; $('[data-excl-cancel]').hidden = false;
      ef.scrollIntoView({ behavior: 'smooth', block: 'start' }); ef.elements.title.focus({ preventScroll: true });
      return;
    }
    if (tg) {
      try {
        const res = await api('admin/exclusive/' + x.id, { title: x.title, text: x.text, video: x.video, vertical: x.vertical, title_en: x.title_en, text_en: x.text_en, status: x.status === 'draft' ? 'publish' : 'draft' });
        D.exclusive = D.exclusive.map((y) => (y.id === x.id ? res.item : y)); renderExcl();
        toast(res.item.status === 'draft' ? 'הוסתר מהאתר' : 'פורסם באתר');
      } catch (err) { toast('השמירה לא הצליחה.'); }
      return;
    }
    if (dl) {
      if (!confirm(`למחוק את ״${x.title}״? אי אפשר לשחזר.`)) return;
      try { await api('admin/exclusive/' + x.id, { delete: true }); D.exclusive = D.exclusive.filter((y) => y !== x); if (editing === x.id) resetForm(); renderExcl(); toast('נמחק'); }
      catch (err) { toast('המחיקה לא הצליחה.'); }
    }
  });

  /* ---------- קבצים מצורפים למייל: תמונה, קובץ שמע או PDF — כמה ביחד ---------- */
  const ATT_KIND = { image: 'תמונה', pdf: 'מסמך PDF', audio: 'קובץ שמע' };
  const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  function attachBox(input, line, onChange) {
    let list = [];
    const render = (busy = '') => {
      line.hidden = !list.length && !busy;
      line.innerHTML = list.map((x, i) => `<span class="att"><span>${esc(ATT_KIND[x.kind] || 'קובץ')}: <b>${esc(x.name)}</b></span> <button type="button" class="link-btn" data-att-remove="${i}">הסרה</button></span>`).join('') + (busy ? `<span class="att is-busy">${esc(busy)}</span>` : '');
    };
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []); input.value = '';
      for (const file of files) {
        if (list.length >= 6) { toast('אפשר לצרף עד 6 קבצים'); break; }
        const audio = /\.(mp3|m4a|wav|ogg)$/i.test(file.name) || /^audio\//.test(file.type);
        const max = audio ? 20 : 6;
        if (file.size > max * 1024 * 1024) { toast(`${file.name}: הקובץ גדול מדי (עד ${max}MB)`); continue; }
        render(`מעלה את ${file.name}…`);
        try {
          const up = await api('admin/upload', { name: file.name, data: await readFile(file) });
          list.push({ url: up.url, kind: up.kind, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) });
        } catch (err) {
          toast(err.status === 415 ? `${file.name}: אפשר לצרף רק תמונה (JPG / PNG), PDF או קובץ שמע (MP3 / M4A / WAV / OGG)` : err.status === 413 ? `${file.name}: הקובץ גדול מדי` : `${file.name}: ההעלאה לא הצליחה. נסו שוב.`);
        }
        render(); onChange();
      }
    });
    line.addEventListener('click', (e) => { const b = e.target.closest('[data-att-remove]'); if (!b) return; list.splice(Number(b.dataset.attRemove), 1); render(); onChange(); });
    return { get: () => list.map(({ url, kind, name }) => ({ url, kind, name })), reset: () => { list = []; render(); } };
  }

  /* ---------- שליחת דיוור ---------- */
  const TPL = {
    songs: { topic: 'songs', fields: [['video', 'קישור לשיר (הקליפ) — מדביקים, והשם והתמונה נשלפים לבד', true, 'url', 'https://youtu.be/…'], ['title', 'שם השיר', true], ['text', 'כמה מילים על השיר (רשות)', false, 'textarea'], ['credits', 'קרדיטים (רשות)', false, 'text', 'למשל: לחן ועיבוד…']] },
    shows: { topic: 'shows', fields: [['title', 'שם ההופעה', true], ['date', 'תאריך', true, 'date'], ['time', 'שעה (רשות)', false, 'time'], ['place', 'מקום', true], ['text', 'פרטים נוספים (רשות)', false, 'textarea'], ['link', 'קישור לכרטיסים או להרשמה (רשות)', false, 'url', 'https://'], ['button', 'טקסט הכפתור (רשות)', false, 'text', 'לפרטים ולהרשמה']] },
    classes: { topic: 'classes', fields: [['title', 'שם החוג', true, 'text', 'למשל: חוג מקהלה בגבעת שאול'], ['place', 'מקום', true], ['ages', 'גילאים', true, 'text', '7–13'], ['times', 'ימים ושעות (רשות)', false], ['text', 'פרטים נוספים (רשות)', false, 'textarea'], ['link', 'קישור להרשמה (רשות — אחרת: טופס החוגים באתר)', false, 'url', 'https://'], ['button', 'טקסט הכפתור (רשות)', false, 'text', 'לפרטים ולהשארת פרטים']] },
    general: { topic: '', fields: [['subject', 'נושא המייל', true], ['title', 'כותרת בתוך המייל (רשות)', false], ['text', 'התוכן — שורה ריקה מתחילה פסקה חדשה', true, 'textarea'], ['link', 'קישור (רשות)', false, 'url', 'https://'], ['button', 'טקסט הכפתור (רשות)', false, 'text', 'לפרטים']] },
  };
  const TPL_LABEL = { songs: 'שיר חדש', shows: 'הופעה', classes: 'חוג חדש', general: 'עדכון כללי', class: 'הורי חוג' };
  const mf = $('[data-mail-form]'); const mBox = $('[data-tpl-fields]'); const mMsg = $('[data-mail-msg]');
  const frame = $('[data-mail-frame]'); const sendBtn = $('[data-mail-send]');
  let mCount = 0; let mSubject = ''; let mReach = false;
  const tplNow = () => mf.elements.tpl.value;
  const drafts = {}; // מה שכבר הוקלד בכל תבנית נשמר כשעוברים ביניהן
  function buildMailFields() {
    const t = TPL[tplNow()];
    mBox.innerHTML = t.fields.map(([name, label, req, type, ph]) => `<label class="${type === 'textarea' || name === 'video' || name === 'link' ? 'wide' : ''}">${esc(label)}${type === 'textarea'
      ? `<textarea name="${name}" rows="${name === 'text' && tplNow() === 'general' ? 6 : 3}"${req ? ' required' : ''}></textarea>`
      : `<input name="${name}" type="${type || 'text'}"${type === 'url' ? ' dir="ltr"' : ''}${ph ? ` placeholder="${esc(ph)}"` : ''}${req ? ' required' : ''}>`}</label>`).join('');
    const d = drafts[tplNow()] || {};
    $$('input, textarea', mBox).forEach((el) => { if (d[el.name]) el.value = d[el.name]; });
    if (tplNow() === 'songs') {
      const v = mBox.querySelector('[name="video"]');
      v.closest('label').insertAdjacentHTML('afterend', '<p class="video-info wide" data-video-info aria-live="polite" hidden></p>');
      v.addEventListener('input', () => { clearTimeout(vidT); vidT = setTimeout(fetchVideoInfo, 450); });
      lastVid = '';
      if (v.value) fetchVideoInfo();
    }
    mMsg.textContent = ''; mMsg.classList.remove('is-error');
    refreshPreview();
  }
  // שיר חדש: מהקישור נשלפים שם השיר ותמונה (השם נכנס רק אם השדה ריק או מולא קודם אוטומטית)
  let vidT; let lastVid = ''; let autoTitle = '';
  async function fetchVideoInfo() {
    const v = mBox.querySelector('[name="video"]'); const info = mBox.querySelector('[data-video-info]');
    if (!v || !info) return;
    const id = ytId(v.value);
    if (!id) { info.hidden = !v.value.trim(); info.className = 'video-info wide is-error'; info.textContent = v.value.trim() ? 'הקישור לא מזוהה — מדביקים קישור מלא לקליפ.' : ''; lastVid = ''; return; }
    if (id === lastVid) return;
    lastVid = id;
    info.hidden = false; info.className = 'video-info wide'; info.textContent = 'שולף את פרטי השיר…';
    try {
      const r = await api('admin/video-info', { url: v.value.trim() });
      if (lastVid !== id) return;
      const title = mBox.querySelector('[name="title"]');
      if (!title.value.trim() || title.value.trim() === autoTitle) { title.value = r.title; title.setAttribute('aria-invalid', 'false'); }
      autoTitle = r.title;
      info.innerHTML = `<img src="${esc(r.thumb)}" alt="" width="96" height="54"><span><b>נמצא: ${esc(r.title)}</b><small>השם והתמונה נכנסו למייל. אפשר לשנות את השם, ולהוסיף כמה מילים אם רוצים.</small></span>`;
      refreshPreview();
    } catch (err) {
      if (lastVid !== id) return;
      info.className = 'video-info wide is-error';
      info.textContent = 'לא הצלחנו לשלוף את פרטי השיר. אפשר למלא את השם ידנית — המייל יישלח כרגיל.';
    }
  }
  const mailFields = () => {
    const f = {}; $$('input, textarea', mBox).forEach((el) => { f[el.name] = el.value.trim(); });
    f.files = mAtt.get(); f.link2 = mf.elements.link2.value.trim(); f.link2_label = mf.elements.link2_label.value.trim();
    return f;
  };
  let pvT; let pvSeq = 0;
  function refreshPreview() {
    clearTimeout(pvT);
    pvT = setTimeout(async () => {
      const seq = ++pvSeq;
      try {
        const r = await api('admin/mailing/preview', { tpl: tplNow(), fields: mailFields() });
        if (seq !== pvSeq) return;
        mCount = r.count; mSubject = r.subject; mReach = !!r.reach;
        $('[data-preview-note]').textContent = mReach ? 'המייל יוצא דרך תוכנית השיווק לכל הרשומים יחד, בלי מגבלה של 100 ביום. בתחתית כל מייל יש קישור להסרה מהרשימה.' : 'השם בפתיחה הוא שלכם, לדוגמה. כל רשום מקבל מייל עם השם שלו (ומי שלא השאיר שם — ״שלום,״), וקישור הסרה אישי.';
        frame.srcdoc = r.html;
        $('[data-preview-subject]').textContent = r.subject;
        const topic = TPL[tplNow()].topic;
        $('[data-mail-to]').textContent = mCount
          ? `יישלח אל ${mCount} ${mCount === 1 ? 'רשום שאישר' : 'רשומים שאישרו'} את הכתובת${topic ? ` ובחרו ב״${TOPICS[topic]}״` : ''}.`
          : `אין עדיין רשומים מאושרים${topic ? ` לנושא ״${TOPICS[topic]}״` : ''}. אפשר לשלוח בדיקה אליכם.`;
        $('[data-send-label]').textContent = mCount ? `שליחה ל־${mCount} ${mCount === 1 ? 'רשום' : 'רשומים'}` : 'אין למי לשלוח';
        sendBtn.disabled = !mCount;
      } catch (err) { /* התצוגה תתעדכן בפעם הבאה */ }
    }, 350);
  }
  frame.addEventListener('load', () => {
    try { frame.style.height = (frame.contentDocument.documentElement.scrollHeight + 4) + 'px'; } catch (e) { /* */ }
  });
  mf.addEventListener('change', (e) => {
    if (e.target.name === 'tpl') { drafts[mf.dataset.last || 'songs'] = mailFields(); mf.dataset.last = tplNow(); buildMailFields(); }
  });
  mf.addEventListener('input', (e) => { if (e.target.closest('[data-tpl-fields]') || e.target.name === 'link2' || e.target.name === 'link2_label') refreshPreview(); });
  // קבצים מצורפים וקישור נוסף
  const mAtt = attachBox($('[data-mail-file]'), $('[data-file-line]'), () => refreshPreview());
  const checkMail = () => {
    const bad = $$('[required]', mBox).filter((el) => !el.value.trim());
    [...$$('input[type="url"]', mBox), mf.elements.link2].forEach((el) => { if (el.value.trim() && !/^https?:\/\/\S+$/i.test(el.value.trim())) bad.push(el); });
    if (tplNow() === 'songs') { const v = mBox.querySelector('[name="video"]'); if (v.value.trim() && !ytId(v.value)) bad.push(v); }
    [...$$('input, textarea', mBox), mf.elements.link2].forEach((el) => (bad.includes(el) ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid')));
    if (bad.length) { mMsg.classList.add('is-error'); mMsg.textContent = 'יש למלא את השדות המסומנים (ובקישור — כתובת מלאה).'; bad[0].focus(); return false; }
    mMsg.classList.remove('is-error'); mMsg.textContent = ''; return true;
  };
  $('[data-mail-test]').addEventListener('click', async (e) => {
    if (!checkMail()) return;
    const btn = e.currentTarget; btn.disabled = true;
    try { const r = await api('admin/mailing/test', { tpl: tplNow(), fields: mailFields() }); toast(`מייל בדיקה נשלח אל ${r.to}`); mMsg.textContent = `מייל בדיקה נשלח אל ${r.to}. בדקו איך הוא נראה אצלכם לפני השליחה לכולם.`; }
    catch (err) { mMsg.classList.add('is-error'); mMsg.textContent = 'שליחת הבדיקה לא הצליחה. נסו שוב בעוד רגע.'; }
    finally { btn.disabled = false; }
  });
  const progress = $('[data-mail-progress]');
  const showProgress = (m) => {
    progress.hidden = false;
    const done = Math.min(m.pos, m.total);
    $('[data-bar]').style.width = (m.total ? Math.round((done / m.total) * 100) : 0) + '%';
    $('[data-progress-text]').textContent = m.via === 'reach'
      ? (m.status === 'done' ? `נשלח דרך תוכנית השיווק ל־${m.ok} רשומים. המיילים יוצאים תוך כמה דקות.`
        : m.status === 'paused' ? `השליחה דרך תוכנית השיווק נעצרה${/^reach_send/.test(m.error || '') ? ' (אולי הגעתם למכסה החודשית)' : ''}. אפשר לנסות שוב מהרשימה למטה.`
          : `מכין את רשימת הנמענים בתוכנית השיווק… ${done} מתוך ${m.total}. זה לוקח עד דקה או שתיים — לא לסגור את הדף.`)
      : m.status === 'done' ? `נשלח ל־${m.ok} מתוך ${m.total}${m.fail ? ` (${m.fail} לא נשלחו)` : ''}.`
        : m.status === 'paused' ? `שרת המייל עצר את השליחה אחרי ${m.ok} מיילים (כנראה מגבלה יומית). אפשר להמשיך מאוחר יותר מהרשימה למטה.`
          : `שולח… ${done} מתוך ${m.total}. אפשר להמשיך לעבוד, רק לא לסגור את הדף.`;
  };
  async function runMailing(m) {
    showProgress(m);
    let guard = 0;
    while (m.status === 'sending' && guard++ < 2000) {
      try { const r = await api(`admin/mailing/${m.id}/batch`, {}); m = r.mailing; if (r.busy || r.wait) await new Promise((res) => setTimeout(res, 3000)); }
      catch (err) { await new Promise((res) => setTimeout(res, 4000)); if (guard > 5 && err.status >= 400 && err.status < 500) break; }
      showProgress(m);
      D.mailings = [m, ...D.mailings.filter((x) => x.id !== m.id)]; renderMailings();
    }
    if (m.status === 'done') toast(`הדיוור נשלח ל־${m.ok} רשומים`);
    return m;
  }
  mf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!checkMail() || !mCount) return;
    if (!confirm(`לשלוח את ״${mSubject}״ ל־${mCount} ${mCount === 1 ? 'רשום' : 'רשומים'}?\nמומלץ לשלוח קודם בדיקה אליכם.`)) return;
    sendBtn.disabled = true;
    try {
      const r = await api('admin/mailing/send', { tpl: tplNow(), fields: mailFields() });
      D.mailings = [r.mailing, ...D.mailings]; renderMailings();
      const m = await runMailing(r.mailing);
      if (m.status === 'done') { drafts[tplNow()] = {}; mAtt.reset(); mf.elements.link2.value = ''; mf.elements.link2_label.value = ''; buildMailFields(); }
    } catch (err) {
      mMsg.classList.add('is-error'); mMsg.textContent = err.message === 'no_recipients' ? 'אין למי לשלוח.' : 'השליחה לא התחילה. נסו שוב.';
    } finally { sendBtn.disabled = !mCount; }
  });
  const STATUS_LABEL = { sending: 'בשליחה', paused: 'נעצר', done: 'נשלח' };
  function renderMailings() {
    const all = D.mailings || [];
    $('[data-mailings-empty]').hidden = all.length > 0;
    $('[data-mailings]').innerHTML = all.map((m) => `<tr>
      <td data-label="תאריך">${esc(fmtDate(m.date))}</td>
      <td data-label="נושא"><div class="cell-main">${esc(m.subject)}</div>${m.by ? `<div class="cell-sub"><span>נשלח ע״י ${esc(m.by)}</span></div>` : ''}</td>
      <td data-label="סוג">${esc(m.branch === 'all' ? 'הורי כל החוגים' : (TPL_LABEL[m.tpl] || '') + (m.branch && BRANCHES[m.branch] ? ' ' + BRANCHES[m.branch][0] : ''))}</td>
      <td data-label="נשלח">${m.ok} מתוך ${m.total}${m.fail ? ` <span class="mail-flag">(${m.fail} נכשלו)</span>` : ''}</td>
      <td data-label="מצב"><span class="state ${m.status === 'done' ? 'ok' : 'wait'}">${esc(STATUS_LABEL[m.status] || m.status)}</span>${m.status !== 'done' ? ` <button type="button" class="link-btn" data-resume="${m.id}">המשך שליחה</button>` : ''}</td>
    </tr>`).join('');
  }
  $('[data-mailings]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-resume]'); if (!b) return;
    const m = D.mailings.find((x) => String(x.id) === b.dataset.resume); if (!m) return;
    b.disabled = true;
    await runMailing({ ...m, status: 'sending' });
  });
  $('[data-go-mailing]').addEventListener('click', () => select($('#tab-mailing'), true));
  buildMailFields();

  /* ---------- שירים חדשים לאתר ---------- */
  const SONG_CATS = { clip: 'קליפ', medley: 'מחרוזת · מופע', live: 'מהבמה', makhalolam: 'מקהלולם', short: 'קטע קצר' };
  const sf = $('[data-song-form]'); const sMsg = $('[data-song-msg]'); const sInfo = $('[data-song-info]');
  let sLast = ''; let sAuto = ''; let sT;
  async function songVideoInfo() {
    const id = ytId(sf.elements.video.value);
    if (!id) { sInfo.hidden = !sf.elements.video.value.trim(); sInfo.className = 'video-info wide is-error'; sInfo.textContent = 'הקישור לא מזוהה — מדביקים קישור מלא לקליפ.'; sLast = ''; return; }
    if (id === sLast) return;
    sLast = id; sInfo.hidden = false; sInfo.className = 'video-info wide'; sInfo.textContent = 'שולף את פרטי השיר…';
    try {
      const r = await api('admin/video-info', { url: sf.elements.video.value.trim() });
      if (sLast !== id) return;
      const tEl = sf.elements.title;
      if (!tEl.value.trim() || tEl.value.trim() === sAuto) tEl.value = r.title;
      sAuto = r.title;
      if (r.vertical) sf.elements.cat.value = 'short';
      sInfo.innerHTML = `<img src="${esc(r.thumb)}" alt="" width="96" height="54"><span><b>נמצא: ${esc(r.title)}</b><small>השם והתמונה ייכנסו לאתר. אפשר לשנות את השם.</small></span>`;
    } catch (err) {
      if (sLast !== id) return;
      sInfo.className = 'video-info wide is-error'; sInfo.textContent = 'לא הצלחנו לשלוף את פרטי השיר. אפשר למלא את השם ידנית.';
    }
  }
  sf.elements.video.addEventListener('input', () => { clearTimeout(sT); sT = setTimeout(songVideoInfo, 450); });
  function renderSongs() {
    const all = D.songs || [];
    $('[data-song-empty]').hidden = all.length > 0;
    $('[data-song-list]').innerHTML = all.map((x, i) => `<li class="card excl-item">
      <div class="thumb" style="background-image:url('https://i.ytimg.com/vi/${esc(x.id)}/mqdefault.jpg')">${icon('play')}</div>
      <div class="body">
        <span class="pill pill-mint">${i === 0 ? 'השיר החדש באתר' : 'באתר'}</span>
        <h2>${esc(x.title)}</h2>
        <p class="meta">${esc(SONG_CATS[x.cat] || '')} · נוסף ${esc(fmtDate(x.date, false))}</p>
        <div class="card-actions">
          <a class="btn btn-light" href="/#play=${esc(x.id)}" target="_blank" rel="noopener">${icon('play')}צפייה באתר</a>
          <button type="button" class="btn btn-danger-light" data-song-del="${x.post}">${icon('trash')}הסרה מהאתר</button>
        </div>
      </div></li>`).join('');
  }
  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = sf.elements.video; const tEl = sf.elements.title;
    [v, tEl].forEach((el) => el.removeAttribute('aria-invalid'));
    sMsg.classList.add('is-error');
    if (!ytId(v.value)) { sMsg.textContent = 'צריך קישור לקליפ.'; v.setAttribute('aria-invalid', 'true'); v.focus(); return; }
    if (!tEl.value.trim()) { sMsg.textContent = 'חסר שם לשיר.'; tEl.setAttribute('aria-invalid', 'true'); tEl.focus(); return; }
    sMsg.classList.remove('is-error'); sMsg.textContent = 'מפרסם…';
    const btn = $('button[type="submit"]', sf); btn.disabled = true;
    const d = { video: v.value.trim(), title: tEl.value.trim(), cat: sf.elements.cat.value, text: sf.elements.text.value.trim(), title_en: sf.elements.title_en.value.trim(), text_en: sf.elements.text_en.value.trim() };
    try {
      const r = await api('admin/song', d);
      D.songs = [r.song, ...(D.songs || [])]; renderSongs();
      const notify = sf.elements.notify.checked;
      sf.reset(); sf.elements.notify.checked = true; sInfo.hidden = true; sLast = ''; sAuto = '';
      sMsg.textContent = 'השיר פורסם באתר. הוא יופיע לכולם תוך כמה דקות.';
      toast('השיר פורסם באתר');
      if (notify) {
        // מכינים מייל ״שיר חדש״ לרשימת התפוצה — עם אותו קישור ושם. השליחה עצמה רק אחרי שבודקים
        drafts.songs = { video: d.video, title: d.title, text: d.text };
        const radio = mf.querySelector('input[name="tpl"][value="songs"]');
        if (radio) radio.checked = true;
        mf.dataset.last = 'songs';
        buildMailFields();
        select($('#tab-mailing'), true);
        mMsg.classList.remove('is-error');
        mMsg.textContent = 'המייל על השיר מוכן. בדקו את התצוגה, שלחו בדיקה אליכם — ואז ״שליחה״.';
      }
    } catch (err) {
      sMsg.classList.add('is-error');
      sMsg.textContent = err.message === 'exists' ? 'השיר הזה כבר באתר.' : 'הפרסום לא הצליח. נסו שוב.';
    } finally { btn.disabled = false; }
  });
  $('[data-song-list]').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-song-del]'); if (!b) return;
    const x = (D.songs || []).find((s) => String(s.post) === b.dataset.songDel); if (!x) return;
    if (!confirm(`להסיר את ״${x.title}״ מהאתר?`)) return;
    try { await api('admin/song/' + x.post, { delete: true }); D.songs = D.songs.filter((s) => s !== x); renderSongs(); toast('השיר הוסר מהאתר'); }
    catch (err) { toast('ההסרה לא הצליחה.'); }
  });

  /* ---------- קריאת קובץ אקסל (xlsx) או CSV בדפדפן — בלי ספריות חיצוניות ---------- */
  async function unzipEntries(buf) {
    const dv = new DataView(buf); const u8 = new Uint8Array(buf); const dec = new TextDecoder();
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('zip');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const nlen = dv.getUint16(p + 28, true); const elen = dv.getUint16(p + 30, true); const clen = dv.getUint16(p + 32, true);
      files[dec.decode(u8.subarray(p + 46, p + 46 + nlen))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    return async (name) => {
      const f = files[name]; if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
      const data = u8.subarray(start, start + f.size);
      if (f.method === 0) return dec.decode(data);
      if (f.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('zip');
      return dec.decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    };
  }
  const colIdx = (ref) => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  async function readXlsx(buf) {
    const get = await unzipEntries(buf);
    const xml = async (name) => { const t = await get(name); return t == null ? null : new DOMParser().parseFromString(t, 'application/xml'); };
    const tags = (el, n) => Array.from(el.getElementsByTagNameNS('*', n));
    const ss = [];
    const sst = await xml('xl/sharedStrings.xml');
    if (sst) tags(sst, 'si').forEach((si) => ss.push(tags(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')));
    const wb = await xml('xl/workbook.xml'); const rels = await xml('xl/_rels/workbook.xml.rels');
    const target = {};
    if (rels) tags(rels, 'Relationship').forEach((r) => { target[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    let list = wb ? tags(wb, 'sheet').map((x) => ({ name: x.getAttribute('name') || '', path: target[x.getAttributeNS(RNS, 'id') || x.getAttribute('r:id')] || '' })) : [];
    if (!list.length) list = [{ name: '', path: 'worksheets/sheet1.xml' }];
    const sheets = [];
    for (const sh of list) {
      if (!sh.path) continue;
      const path = sh.path.startsWith('/') ? sh.path.slice(1) : sh.path.startsWith('xl/') ? sh.path : 'xl/' + sh.path;
      const doc = await xml(path); if (!doc) continue;
      const rows = [];
      tags(doc, 'row').forEach((r, ri) => {
        const rn = parseInt(r.getAttribute('r'), 10); const idx = (rn > 0 ? rn : ri + 1) - 1;
        if (idx > 20000) return;
        const out = [];
        tags(r, 'c').forEach((c, ci) => {
          let k = colIdx(c.getAttribute('r')); if (k < 0) k = ci; if (k > 200) return;
          const t = c.getAttribute('t'); const v = tags(c, 'v')[0];
          let val = '';
          if (t === 's') val = v ? ss[+v.textContent] || '' : '';
          else if (t === 'inlineStr') val = tags(c, 't').map((x) => x.textContent).join('');
          else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
          else val = v ? v.textContent : '';
          out[k] = String(val).trim();
        });
        rows[idx] = Array.from(out, (x) => x || '');
      });
      sheets.push({ name: sh.name, rows: Array.from(rows, (r) => r || []) });
    }
    if (!sheets.length) throw new Error('empty');
    return sheets;
  }
  function readCsv(buf) {
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('windows-1255').decode(buf); } // אקסל בעברית שומר CSV בקידוד הישן
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const cnt = (ch) => first.split(ch).length - 1;
    const sep = cnt('\t') > cnt(',') && cnt('\t') >= cnt(';') ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((v) => v.trim()));
  }
  async function readTable(file) {
    if (file.size > 8 * 1024 * 1024) throw new Error('big');
    const buf = await file.arrayBuffer();
    const h = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (h[0] === 0x50 && h[1] === 0x4b) return readXlsx(buf);
    if (h[0] === 0xd0 && h[1] === 0xcf) throw new Error('xls');
    return [{ name: '', rows: readCsv(buf) }];
  }
  const fileError = (ex) => ex.message === 'xls' ? 'זה קובץ אקסל בפורמט הישן (‎.xls). פתחו אותו באקסל ← ״שמירה בשם״ ← ״חוברת עבודה של Excel (‎.xlsx)״, ובחרו אותו שוב.'
    : ex.message === 'big' ? 'הקובץ גדול מדי (עד 8MB).' : ex.message === 'empty' ? 'לא מצאנו שורות בקובץ.' : 'לא הצלחנו לקרוא את הקובץ. שמרו אותו מחדש כ־xlsx או CSV ונסו שוב.';

  /* ---------- חלונות ---------- */
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  const EMAIL1 = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const INVISIBLE = /[\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
  const isPhone = (v) => /^[\d\s\-+().\/]+$/.test(v) && v.replace(/\D/g, '').length >= 9;
  const lostZero = (d) => (d.length === 9 && d[0] !== '0') || (d.length === 8 && '23489'.includes(d[0])); // אקסל מוחק את האפס שבהתחלה
  const digits10 = (v) => { let p = String(v || '').replace(/\D/g, ''); if (p.startsWith('972') && p.length >= 11) p = '0' + p.slice(3); if (lostZero(p)) p = '0' + p; return p.slice(0, 10); };
  const fixPhone = (v) => {
    let d = String(v).replace(/\D/g, ''); if (d.startsWith('972') && d.length >= 11) d = '0' + d.slice(3); if (lostZero(d)) d = '0' + d;
    if (d.length === 10 && d.startsWith('05')) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length === 9 && d[0] === '0') return d.slice(0, 2) + '-' + d.slice(2);
    return String(v).trim();
  };
  const nameKey = (s) => String(s || '').toLowerCase().replace(/[\s'"׳״`.\-]+/g, '');
  const kidKey = (x) => { const p = digits10(x.phone); return `${x.branch}|${p}|${nameKey(x.child)}|${p ? '' : nameKey(x.parent)}`; };
  const matchBranch = (t) => {
    const v = String(t || '').replace(/["'׳״`]/g, '').replace(/\s+/g, ' ').trim();
    if (/אשכול|eshkol/i.test(v)) return 'ramat-eshkol';
    if (/נוו?ה ?יעקב|neve/i.test(v)) return 'neve-yaakov';
    if (/רמה ?א(?![א-ת])|ramah? ?a\b/i.test(v)) return 'ramah-a';
    if (/רמה ?ד(?![א-ת])|ramah? ?d\b/i.test(v)) return 'ramah-d';
    return '';
  };
  const branchOptions = () => Object.entries(BRANCHES).map(([id, [n, c]]) => `<option value="${id}">${esc(n)} · ${esc(c)}</option>`).join('');

  /* ---------- הוספת ילד / עריכת פרטים ---------- */
  const kidDlg = $('[data-kid-dlg]'); const kf = $('[data-kid-form]'); const kMsg = $('[data-kid-msg]');
  const KID_KEYS = ['branch', 'child', 'age', 'parent', 'phone', 'email', 'cheder', 'grade', 'notes'];
  kf.elements.branch.insertAdjacentHTML('beforeend', branchOptions());
  kf.elements.status.innerHTML = STATUSES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  let kidEditing = null;
  function openKid(x, st) {
    kidEditing = x || null; kf.reset(); kMsg.textContent = ''; kMsg.classList.remove('is-error');
    $$('[aria-invalid]', kf).forEach((el) => el.removeAttribute('aria-invalid'));
    $('[data-kid-title]').textContent = x ? 'עריכת פרטים' : st === 'new' ? 'הוספת פנייה' : 'הוספת ילד לחוג';
    $('[data-kid-sub]').textContent = x ? 'הסטטוס וההערה הפנימית נערכים ישר בטבלה.' : st === 'new' ? 'למשל מי שהתקשר לשאול על החוג. לא נשלח מייל להורים.' : 'למשל מי שנרשם בטלפון. לא נשלח מייל להורים.';
    $$('[data-kid-new]', kf).forEach((el) => { el.hidden = !!x; });
    $('[data-kid-submit]').textContent = x ? 'שמירה' : 'הוספה';
    if (x) KID_KEYS.forEach((k) => { kf.elements[k].value = x[k] == null || x[k] === 0 ? '' : x[k]; });
    else { kf.elements.status.value = st || 'accepted'; kf.elements.branch.value = (st === 'new' ? fBranch.value : kidBranch) || ''; }
    kidDlg.showModal();
    (kf.elements.branch.value ? kf.elements.child : kf.elements.branch).focus();
  }
  $$('[data-kid-add]').forEach((b) => b.addEventListener('click', () => openKid(null, b.dataset.kidAdd)));
  kf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = kf.elements; const d = {};
    // סימני כיוון ותווים בלתי נראים (נשארים לפעמים אחרי החלפת שפת מקלדת) — לא נחשבים תוכן
    KID_KEYS.forEach((k) => { d[k] = f[k].value.replace(INVISIBLE, ' ').trim(); });
    d.email = d.email.replace(/\s+/g, '');
    $$('[aria-invalid]', kf).forEach((el) => el.removeAttribute('aria-invalid'));
    const bad = (el, msg) => { el.setAttribute('aria-invalid', 'true'); el.focus(); kMsg.classList.add('is-error'); kMsg.textContent = msg; };
    if (!d.branch) return bad(f.branch, 'בחרו חוג.');
    if (!d.child && !d.parent) return bad(f.child, 'צריך לפחות את השם של הילד או של ההורה.');
    if (d.age && !(+d.age >= 3 && +d.age <= 18)) return bad(f.age, 'גיל בין 3 ל־18 (או להשאיר ריק).');
    if (d.phone && d.phone.replace(/\D/g, '').length < 9) return bad(f.phone, 'מספר הטלפון לא נראה שלם.');
    if (d.email && !EMAIL1.test(d.email)) return bad(f.email, 'כתובת המייל לא תקינה. המייל לא חובה — אפשר גם למחוק אותו ולהשאיר ריק.');
    kMsg.classList.remove('is-error'); kMsg.textContent = 'שומר…';
    const btn = $('[data-kid-submit]'); btn.disabled = true;
    try {
      if (kidEditing) {
        const r = await api('admin/inquiry/' + kidEditing.id, { fields: d });
        Object.assign(kidEditing, r.item); toast('הפרטים נשמרו');
      } else {
        const body = { ...d, status: f.status.value, note: f.note.value.trim() };
        let r;
        try { r = await api('admin/inquiry', body); } catch (err) {
          if (err.message !== 'exists') throw err;
          if (!confirm('ילד עם אותו שם ואותו טלפון כבר רשום בחוג הזה. להוסיף בכל זאת?')) { kMsg.textContent = ''; return; }
          r = await api('admin/inquiry', { ...body, force: true });
        }
        D.inquiries = [r.item, ...D.inquiries];
        toast(r.item.status === 'accepted' ? `${r.item.child || r.item.parent} נוסף לחוג ${(BRANCHES[r.item.branch] || [''])[0]}` : 'הפנייה נוספה');
      }
      renderInquiries(); kidDlg.close();
    } catch (err) {
      const er = (err.data && err.data.errors) || {};
      kMsg.classList.add('is-error');
      kMsg.textContent = er.branch ? 'בחרו חוג.' : er.child ? 'צריך את השם של הילד או של ההורה.' : er.email ? 'כתובת המייל לא תקינה. המייל לא חובה — אפשר גם למחוק אותו ולהשאיר ריק.' : er.phone ? 'מספר הטלפון לא תקין.' : er.age ? 'הגיל לא תקין.' : 'השמירה לא הצליחה. נסו שוב.';
    } finally { btn.disabled = false; }
  });

  /* ---------- ייבוא רשימת ילדים מאקסל ---------- */
  const KID_FIELDS = [['', 'לא לייבא'], ['child', 'שם הילד'], ['family', 'שם משפחה (מצטרף לשם הילד)'], ['parent', 'שם ההורה'], ['phone', 'טלפון'], ['email', 'מייל'], ['age', 'גיל'], ['cheder', 'תלמוד תורה'], ['grade', 'כיתה'], ['branch', 'חוג'], ['notes', 'הערות']];
  const GUESS = [
    ['email', /מייל|דוא"?ל|דוא״ל|e-?mail|^mail/i],
    ['phone', /טלפון|^טל|נייד|פלאפון|סלולר|phone|mobile|^tel/i],
    ['family', /משפחה|family|last ?name|surname/i],
    ['parent', /הורה|^אב$|אבא|שם ה?אב|^האב|^אם$|שם האם|parent|father|mother/i],
    ['age', /גיל|^age/i],
    ['cheder', /חיידר|חדר|ת"ת|ת״ת|תלמוד|מוסד|בית ?ספר|school/i],
    ['grade', /כיתה|שכבה|grade/i],
    ['branch', /חוג|סניף|שכונה|מקהלה|קבוצה|מיקום|branch/i],
    ['child', /ילד|תלמיד|חניך|שם פרטי|^שם$|^שם מלא$|^name$|first ?name|full ?name|child|student/i],
    ['notes', /הער|note|כתובת|עיר|לידה|address|city/i],
  ];
  const impDlg = $('[data-imp-dlg]'); const impFile = $('[data-imp-file]'); const impErr = $('[data-imp-err]'); const impMsg = $('[data-imp-msg]');
  const impBranch = $('[data-imp-branch]'); const impStatus = $('[data-imp-status]'); const impSheet = $('[data-imp-sheet]'); const impGo = $('[data-imp-go]');
  impStatus.innerHTML = STATUSES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join(''); impStatus.value = 'accepted';
  const imp = { sheets: [], file: '', headers: [], headerRow: false, data: [], rowNums: [], map: [], items: [] };
  const impStep = (n) => $$('[data-imp-step]', impDlg).forEach((el) => { el.hidden = el.dataset.impStep !== String(n); });
  $('[data-imp-open]').addEventListener('click', () => { impStep(1); impFile.value = ''; impErr.textContent = ''; impDlg.showModal(); });
  $('[data-imp-back]').addEventListener('click', () => { impStep(1); impFile.value = ''; impErr.textContent = ''; impFile.focus(); });
  $('[data-imp-sample]').addEventListener('click', () => download('רשימת-חוג-לדוגמה.csv', csv([
    ['שם הילד', 'שם משפחה', 'גיל', 'שם ההורה', 'טלפון', 'מייל', 'תלמוד תורה', 'כיתה', 'חוג', 'הערות'],
    ['משה', 'כהן', '9', 'אברהם כהן', '050-1234567', '', '', 'ג׳', 'רמת אשכול', ''],
    ['יעקב', 'לוי', '10', 'יצחק לוי', '052-7654321', 'levi@example.com', '', 'ד׳', 'רמת אשכול', '']])));
  function guessMap(headers, data, isHeader) {
    const used = new Set(); const multi = new Set(['child', 'family', 'phone', 'notes']);
    return headers.map((h, k) => {
      let f = '';
      if (isHeader) { const g = GUESS.find(([, re]) => re.test(String(h).trim())); f = g ? g[0] : ''; }
      if (!f) {
        const s = data.slice(0, 30).map((r) => String(r[k] || '').trim()).filter(Boolean);
        if (!s.length) return '';
        const share = (fn) => s.filter(fn).length / s.length;
        if (share((v) => EMAIL1.test(v)) > 0.5) f = 'email';
        else if (share(isPhone) > 0.5) f = 'phone';
        else if (!isHeader && share((v) => /^\d{1,2}$/.test(v) && +v >= 3 && +v <= 18) > 0.8) f = 'age';
        else if (!isHeader && !used.has('child') && share((v) => /[א-תA-Za-z]/.test(v)) > 0.8) f = 'child';
      }
      if (f && !multi.has(f) && used.has(f)) f = isHeader ? 'notes' : '';
      if (f) used.add(f);
      return f;
    });
  }
  function impBranchOptions() {
    const hasCol = imp.map.includes('branch'); const prev = impBranch.value;
    impBranch.innerHTML = (hasCol ? '<option value="@col">לפי עמודת ״חוג״ בקובץ</option>' : '<option value="">בחרו חוג…</option>') + branchOptions();
    const sheetName = (imp.sheets[+impSheet.value || 0] || {}).name;
    impBranch.value = prev && (prev !== '@col' || hasCol) ? prev : hasCol ? '@col' : matchBranch(sheetName) || matchBranch(imp.file) || kidBranch || fBranch.value || '';
  }
  function impUseSheet(i) {
    const rows = imp.sheets[i].rows;
    let h = rows.findIndex((r) => r.some(Boolean)); if (h < 0) h = 0;
    const first = rows[h] || [];
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const isHeader = !first.some((v) => EMAIL1.test(v) || isPhone(v)) && first.some((v) => v && GUESS.some(([, re]) => re.test(v.trim())));
    imp.headerRow = isHeader;
    imp.headers = Array.from({ length: width }, (_, k) => (isHeader && first[k]) || `עמודה ${k + 1}`);
    const start = isHeader ? h + 1 : h;
    imp.data = []; imp.rowNums = [];
    rows.slice(start).forEach((r, k) => { if (r.some(Boolean)) { imp.data.push(r); imp.rowNums.push(start + k + 1); } });
    imp.map = guessMap(imp.headers, imp.data, isHeader);
    impBranch.value = '';
    impBranchOptions();
    $('[data-imp-fileline]').textContent = `${imp.file}${imp.sheets[i].name && imp.sheets.length > 1 ? ' · ' + imp.sheets[i].name : ''} · ${imp.data.length} שורות${isHeader ? '' : ' · בלי שורת כותרות — בדקו את ההתאמה למטה'}`;
    renderImpMap(); impBuild();
  }
  function renderImpMap() {
    $('[data-imp-map]').innerHTML = imp.headers.map((h, k) => {
      const s = imp.data.slice(0, 3).map((r) => r[k]).filter(Boolean).join(' · ');
      return `<tr class="${imp.map[k] ? '' : 'is-off'}"><td class="col-name"><b>${esc(h)}</b><small>${s ? esc(s) : 'ריק'}</small></td>
        <td class="col-pick"><label class="sr" for="map-${k}">מה יש בעמודה ${esc(h)}</label><select id="map-${k}" data-map-col="${k}">${KID_FIELDS.map(([v, l]) => `<option value="${v}"${v === imp.map[k] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`;
    }).join('');
  }
  function impBuild() {
    const have = new Set(D.inquiries.map(kidKey)); const seen = new Set();
    let ok = 0; let dup = 0; let skip = 0;
    const rows = imp.data.map((r, n) => {
      const o = { child: [], family: [], parent: '', phone: [], email: '', age: '', cheder: '', grade: '', branch: '', notes: [] };
      imp.map.forEach((f, i) => {
        const v = String(r[i] == null ? '' : r[i]).trim(); if (!v || !f) return;
        if (f === 'child' || f === 'family' || f === 'phone') o[f].push(v);
        else if (f === 'notes') o.notes.push(imp.headerRow ? `${imp.headers[i]}: ${v}` : v);
        else if (!o[f]) o[f] = v;
      });
      const age = parseInt(o.age, 10); const ageOk = age >= 3 && age <= 18;
      if (o.age && !ageOk) o.notes.push(`גיל: ${o.age}`);
      let email = o.email.toLowerCase();
      if (email && !EMAIL1.test(email)) { o.notes.push(`מייל: ${o.email}`); email = ''; }
      const item = { row: imp.rowNums[n], branch: impBranch.value === '@col' ? matchBranch(o.branch) : impBranch.value, child: [...o.child, ...o.family].join(' '), parent: o.parent,
        phone: o.phone.map(fixPhone).join(' / '), email, age: ageOk ? age : '', cheder: o.cheder, grade: o.grade, notes: o.notes.join(' · ') };
      let why = '';
      if (!item.child && !item.parent) why = 'אין שם';
      else if (!item.branch) why = impBranch.value === '@col' ? `חוג לא מזוהה${o.branch ? ': ' + o.branch : ''}` : 'לא נבחר חוג';
      else { const k = kidKey(item); if (have.has(k) || seen.has(k)) why = 'dup'; else seen.add(k); }
      if (!why) ok++; else if (why === 'dup') dup++; else skip++;
      return { item, why };
    });
    imp.items = rows.filter((x) => !x.why).map((x) => x.item);
    $('[data-imp-count]').textContent = `· ${ok} ייכנסו${dup ? ` · ${dup} כבר רשומים (ידלגו)` : ''}${skip ? ` · ${skip} ידלגו` : ''}`;
    const head = ['שורה', 'חוג', 'שם הילד', 'גיל', 'הורה', 'טלפון', 'מייל', 'תלמוד תורה', 'כיתה', 'הערות', ''];
    const bn = (id) => (BRANCHES[id] || [''])[0];
    $('[data-imp-prev]').innerHTML = `<thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 60).map(({ item: x, why }) => `<tr class="${why === 'dup' ? 'is-dup' : why ? 'is-skip' : ''}"><td>${x.row}</td><td>${esc(bn(x.branch))}</td><td>${esc(x.child)}</td><td>${esc(x.age)}</td><td>${esc(x.parent)}</td><td dir="ltr">${esc(x.phone)}</td><td dir="ltr">${esc(x.email)}</td><td>${esc(x.cheder)}</td><td>${esc(x.grade)}</td><td>${esc(x.notes)}</td><td><span class="why">${why === 'dup' ? 'כבר רשום' : esc(why)}</span></td></tr>`).join('')}${rows.length > 60 ? `<tr><td colspan="11">ועוד ${rows.length - 60} שורות…</td></tr>` : ''}</tbody>`;
    impGo.disabled = !ok; impGo.textContent = ok ? `ייבוא ${ok} ילדים` : 'אין מה לייבא';
    impMsg.textContent = ''; impMsg.classList.remove('is-error');
  }
  impFile.addEventListener('change', async () => {
    const file = impFile.files[0]; if (!file) return;
    impErr.textContent = 'קורא את הקובץ…';
    try {
      imp.sheets = (await readTable(file)).filter((x) => x.rows.some((r) => r.some(Boolean)));
      if (!imp.sheets.length) throw new Error('empty');
      imp.file = file.name;
      impSheet.innerHTML = imp.sheets.map((x, i) => `<option value="${i}">${esc(x.name || 'גיליון ' + (i + 1))}</option>`).join('');
      $('[data-imp-sheet-wrap]').hidden = imp.sheets.length < 2;
      impErr.textContent = '';
      impUseSheet(0); impStep(2);
    } catch (ex) { impErr.textContent = fileError(ex); }
  });
  impSheet.addEventListener('change', () => impUseSheet(+impSheet.value));
  [impBranch].forEach((el) => el.addEventListener('change', impBuild));
  $('[data-imp-map]').addEventListener('change', (e) => {
    const sel = e.target.closest('[data-map-col]'); if (!sel) return;
    const k = +sel.dataset.mapCol; const was = imp.map[k];
    imp.map[k] = sel.value; sel.closest('tr').classList.toggle('is-off', !sel.value);
    if (sel.value === 'branch') impBranch.value = '';
    if (was === 'branch' || sel.value === 'branch') impBranchOptions();
    impBuild();
  });
  impGo.addEventListener('click', async () => {
    const items = imp.items.slice(); if (!items.length) return;
    impGo.disabled = true; impMsg.classList.remove('is-error');
    const branch = impBranch.value;
    let added = 0; let dup = 0; let bad = 0; let inList = 0;
    try {
      for (let i = 0; i < items.length; i += 100) {
        impMsg.textContent = `מייבא… ${Math.min(i + 100, items.length)} מתוך ${items.length}`;
        const r = await api('admin/inquiries/import', { items: items.slice(i, i + 100), status: impStatus.value, note: $('[data-imp-note]').value.trim() });
        added += r.added || 0; dup += r.dup || 0; bad += (r.bad || []).length; if (r.reach) inList += r.reach.added || 0;
      }
      await load();
      if (impStatus.value === 'accepted') { kidBranch = branch && branch !== '@col' ? branch : ''; qKids.value = ''; select($('#tab-kids')); }
      else { if (branch && branch !== '@col') fBranch.value = branch; fStatus.value = ''; q.value = ''; }
      renderInquiries();
      impGo.textContent = 'הייבוא הסתיים';
      impMsg.textContent = `נוספו ${added} ילדים${dup ? ` · ${dup} כבר היו רשומים` : ''}${bad ? ` · ${bad} שורות לא נכנסו` : ''}${inList ? ` · ${inList} הורים נכנסו לרשימות התפוצה של החוגים` : ''}. אפשר לסגור את החלון.`;
      toast(`נוספו ${added} ילדים`);
      imp.items = [];
    } catch (err) {
      if (added) await load();
      impMsg.classList.add('is-error');
      impMsg.textContent = `הייבוא נעצר${added ? ` אחרי ${added} ילדים` : ''}. נסו שוב — מי שכבר נכנס לא ייכנס פעמיים.`;
      impGo.disabled = false;
    }
  });

  /* ---------- הוספת כתובות לרשימת התפוצה ---------- */
  const saDlg = $('[data-subadd-dlg]'); const saf = $('[data-subadd-form]'); const saMsg = $('[data-subadd-msg]'); const saSum = $('[data-subadd-sum]');
  const saFile = $('[data-subadd-file]'); const saFileLine = $('[data-subadd-fileline]');
  let saFromFile = [];
  const canon = (e) => {
    e = String(e || '').trim().toLowerCase(); const at = e.lastIndexOf('@'); if (at < 0) return e;
    let l = e.slice(0, at); let d = e.slice(at + 1);
    if (d === 'gmail.com' || d === 'googlemail.com') { l = l.split('+')[0].replace(/\./g, ''); d = 'gmail.com'; }
    return l + '@' + d;
  };
  const EMAIL_ALL = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  function emailsFromText(t) {
    const out = [];
    const named = /(?:"([^"]*)"|([^,;<>\n"]*?))\s*<\s*([^<>\s,;]+@[^<>\s,;]+)\s*>/g;
    let m;
    while ((m = named.exec(t))) out.push({ email: m[3], name: (m[1] || m[2] || '').trim() });
    (t.replace(named, ' ').match(EMAIL_ALL) || []).forEach((em) => out.push({ email: em, name: '' }));
    return out;
  }
  function emailsFromSheets(sheets) {
    const out = [];
    sheets.forEach(({ rows }) => {
      const h = rows.findIndex((r) => r.some(Boolean)); if (h < 0) return;
      const head = rows[h]; const isHead = !head.some((v) => EMAIL1.test(v));
      const nameCols = isHead ? head.map((v, i) => (/^(name|full ?name|display ?name|first ?name|given ?name|שם|שם מלא|שם פרטי)$/i.test(String(v).trim()) ? i : -1)).filter((i) => i >= 0) : [];
      const lastCols = isHead ? head.map((v, i) => (/^(last ?name|family ?name|surname|שם משפחה)$/i.test(String(v).trim()) ? i : -1)).filter((i) => i >= 0) : [];
      rows.slice(isHead ? h + 1 : h).forEach((r) => {
        const name = [...nameCols, ...lastCols].map((i) => r[i]).filter(Boolean).join(' ');
        r.forEach((cell) => (String(cell).match(EMAIL_ALL) || []).forEach((em) => out.push({ email: em, name })));
      });
    });
    return out;
  }
  function saCollect() {
    const all = [...emailsFromText(saf.elements.list.value), ...saFromFile];
    const map = new Map();
    all.forEach(({ email, name }) => {
      const em = String(email).trim().replace(/^mailto:/i, '').replace(/[.]+$/, '').toLowerCase();
      if (!EMAIL1.test(em)) return;
      const c = canon(em); const prev = map.get(c);
      if (!prev) map.set(c, { email: em, name: String(name || '').slice(0, 100) });
      else if (!prev.name && name) prev.name = String(name).slice(0, 100);
    });
    return [...map.entries()];
  }
  function saSummary() {
    const list = saCollect();
    const have = new Map(D.subscribers.map((x) => [canon(x.email), x]));
    const old = list.filter(([c]) => have.has(c) && have.get(c).verified).length;
    saSum.textContent = list.length ? `נמצאו ${list.length} כתובות${old ? ` · ${old} מהן כבר ברשימה` : ''} · ${list.length - old} ייכנסו` : '';
    return list;
  }
  $('[data-subadd-open]').addEventListener('click', () => {
    saf.reset(); saFromFile = []; saFileLine.hidden = true; saFileLine.textContent = ''; saMsg.textContent = ''; saMsg.classList.remove('is-error'); saSum.textContent = '';
    saDlg.showModal(); saf.elements.list.focus();
  });
  saf.elements.list.addEventListener('input', saSummary);
  saFile.addEventListener('change', async () => {
    const file = saFile.files[0]; saFromFile = []; saFileLine.hidden = false;
    if (!file) { saFileLine.hidden = true; saSummary(); return; }
    saFileLine.textContent = 'קורא את הקובץ…';
    try {
      saFromFile = emailsFromSheets(await readTable(file));
      saFileLine.textContent = saFromFile.length ? `${file.name} · נמצאו בו ${new Set(saFromFile.map((x) => canon(x.email))).size} כתובות` : `${file.name} · לא נמצאו בו כתובות מייל`;
    } catch (ex) { saFileLine.textContent = fileError(ex); }
    saSummary();
  });
  async function saSend(items, force) {
    const topics = $$('input[name="topics"]:checked', saf).map((x) => x.value);
    const tot = { added: 0, updated: 0, exists: 0, suppressed: [], bad: [] };
    for (let i = 0; i < items.length; i += 200) {
      saMsg.textContent = `מוסיף… ${Math.min(i + 200, items.length)} מתוך ${items.length}`;
      const r = await api('admin/subscribers/add', { items: items.slice(i, i + 200), topics, consent: true, force: !!force, source: saFromFile.length ? 'import' : 'manual' });
      tot.added += r.added || 0; tot.updated += r.updated || 0; tot.exists += r.exists || 0;
      tot.suppressed.push(...(r.suppressed || [])); tot.bad.push(...(r.bad || []));
    }
    return tot;
  }
  saf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const list = saSummary();
    saMsg.classList.add('is-error');
    if (!list.length) { saMsg.textContent = 'לא מצאנו כתובות מייל. הדביקו כתובות או בחרו קובץ.'; saf.elements.list.focus(); return; }
    if (!$$('input[name="topics"]:checked', saf).length) { saMsg.textContent = 'בחרו לפחות סוג עדכון אחד.'; return; }
    if (!saf.elements.consent.checked) { saMsg.textContent = 'סמנו שהכתובות ביקשו לקבל עדכונים מהמקהלה.'; saf.elements.consent.focus(); return; }
    saMsg.classList.remove('is-error');
    const btn = $('[data-subadd-go]'); btn.disabled = true;
    try {
      const r = await saSend(list.map(([, x]) => x), false);
      await load();
      const parts = [`נוספו ${r.added} כתובות`];
      if (r.updated) parts.push(`${r.updated} עודכנו`);
      if (r.exists) parts.push(`${r.exists} כבר היו ברשימה`);
      saMsg.innerHTML = esc(parts.join(' · ') + '.');
      if (r.suppressed.length) {
        saMsg.insertAdjacentHTML('beforeend', `<br>${r.suppressed.length} כתובות לא נוספו, כי ביקשו בעבר להסיר את עצמן מהרשימה: <span dir="ltr">${esc(r.suppressed.slice(0, 5).join(', '))}${r.suppressed.length > 5 ? '…' : ''}</span> <button type="button" class="link-btn" data-subadd-force>להוסיף בכל זאת</button>`);
        const again = r.suppressed.map((em) => list.find(([, x]) => x.email === em)).filter(Boolean).map(([, x]) => x);
        $('[data-subadd-force]', saMsg).addEventListener('click', async () => {
          if (!confirm('להחזיר לרשימה כתובות שביקשו להסיר את עצמן? רק אם ביקשו מכם שוב לקבל עדכונים.')) return;
          try { const r2 = await saSend(again, true); await load(); saMsg.textContent = `נוספו ${r2.added + r2.updated} כתובות שהוסרו בעבר.`; } catch (err) { saMsg.textContent = 'ההוספה לא הצליחה. נסו שוב.'; }
        });
      }
      toast(`נוספו ${r.added} כתובות לרשימה`);
      saf.elements.list.value = ''; saFromFile = []; saFile.value = ''; saFileLine.hidden = true; saSum.textContent = '';
    } catch (err) {
      saMsg.classList.add('is-error');
      saMsg.textContent = err.data && err.data.errors && err.data.errors.consent ? 'סמנו שהכתובות ביקשו לקבל עדכונים.' : 'ההוספה לא הצליחה. נסו שוב.';
    } finally { btn.disabled = false; }
  });


  /* ---------- רשימות התפוצה של החוגים (תוכנית השיווק בהוסטינגר) ---------- */
  const rMsg = $('[data-reach-msg]'); const reachForm = $('[data-reach-form]');
  function reachFlag(x) {
    if (!D.reach || !D.reach.ready || x.status !== 'accepted' || x.test) return '';
    if (!x.email) return '<div class="reach-flag is-muted">אין מייל — לא ברשימת התפוצה</div>';
    if (x.reach === 'in') return '<div class="reach-flag">✓ ברשימת התפוצה של החוג</div>';
    if (x.reach === 'err') return '<div class="reach-flag is-err">לא נכנס לרשימה — ״הכנסת כל מי שכבר התקבל״</div>';
    return '';
  }
  function renderReach() {
    const r = D.reach || { connected: false, ready: false };
    $('[data-reach-dot]').classList.toggle('is-on', !!r.ready);
    $('[data-reach-line]').textContent = r.ready ? '· מחובר — מי שהתקבל לחוג נכנס לרשימה של החוג' : '· עוד לא מחובר';
    $$('[data-reach-on]').forEach((el) => { el.hidden = !r.ready; });
    reachForm.hidden = !!r.ready;
  }
  async function reachSync() {
    rMsg.classList.remove('is-error'); rMsg.textContent = 'מכניס לרשימות…';
    const r = await api('admin/reach/sync', {});
    await load();
    rMsg.textContent = `נכנסו לרשימות התפוצה: ${r.added || 0}${r.no_email ? ` · ${r.no_email} בלי מייל` : ''}${r.failed ? ` · ${r.failed} לא הצליחו (נסו שוב)` : ''}`;
  }
  reachForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = reachForm.elements.token.value.trim();
    rMsg.classList.add('is-error');
    if (!t) { rMsg.textContent = 'הדביקו את מפתח הגישה.'; reachForm.elements.token.focus(); return; }
    rMsg.classList.remove('is-error'); rMsg.textContent = 'בודק את המפתח מול הוסטינגר…';
    const btn = $('button[type="submit"]', reachForm); btn.disabled = true;
    try {
      const res = await api('admin/reach', { token: t });
      D.reach = res.reach; reachForm.reset(); renderReach();
      await reachSync();
      toast('האתר מחובר לתוכנית השיווק');
    } catch (err) {
      const why = err.data && err.data.errors && err.data.errors.token;
      rMsg.classList.add('is-error');
      rMsg.textContent = why === 'rejected' ? 'הוסטינגר לא קיבלו את המפתח. בדקו שהעתקתם את כולו, ושהוא עוד בתוקף.' : why === 'invalid' ? 'זה לא נראה כמו מפתח גישה. העתיקו אותו שוב.' : 'לא הצלחנו להתחבר עכשיו. נסו שוב בעוד דקה.';
    } finally { btn.disabled = false; }
  });
  $('[data-reach-sync]').addEventListener('click', async () => {
    try { await reachSync(); } catch (err) { rMsg.classList.add('is-error'); rMsg.textContent = 'ההכנסה לרשימות לא הצליחה. נסו שוב.'; }
  });
  $('[data-reach-off]').addEventListener('click', async () => {
    if (!confirm('לנתק את האתר מתוכנית השיווק? מי שכבר ברשימות נשאר בהן, אבל חדשים לא ייכנסו.')) return;
    try { const res = await api('admin/reach', { disconnect: true }); D.reach = res.reach; renderReach(); renderInquiries(); rMsg.textContent = 'נותק.'; } catch (err) { toast('הניתוק לא הצליח.'); }
  });


  /* ---------- ילדי החוגים: מי שהתקבל, לפי חוג ---------- */
  let kidBranch = '';
  const qKids = $('#q-kids'); const kidGroups = $('[data-kid-groups]');
  const isKid = (x) => x.status === 'accepted';
  function kidRow(x) {
    const tel = String(x.phone || '').replace(/[^\d+]/g, '');
    return `<tr data-id="${x.id}">
      <td data-label="ילד"><div class="cell-main">${x.child ? esc(x.child) : '—'}${x.age ? `, ${esc(x.age)}` : ''}${x.test ? '<span class="tag-test">בדיקה</span>' : ''}${x.source === 'manual' || x.source === 'import' ? `<span class="tag-src">${KID_SOURCES[x.source]}</span>` : ''}</div>
        ${x.cheder || x.grade ? `<div class="cell-sub"><span>${esc([x.cheder, x.grade ? 'כיתה ' + x.grade : ''].filter(Boolean).join(' · '))}</span></div>` : ''}${x.notes ? `<p class="parent-note">״${esc(x.notes)}״</p>` : ''}</td>
      <td data-label="הורה"><div class="cell-main">${esc(x.parent || '—')}</div>
        <div class="cell-sub">${tel ? `<a href="tel:${esc(tel)}" dir="ltr">${icon('phone')}${esc(x.phone)}</a>` : ''}${x.email ? `<a href="mailto:${esc(x.email)}" dir="ltr">${icon('mail')}${esc(x.email)}</a>` : ''}</div></td>
      <td data-label="תאריך">${esc(fmtDate(x.date, false))}</td>
      <td data-label="סטטוס"><label class="sr" for="st-${x.id}">סטטוס של ${esc(x.child || x.parent)}</label>
        <select class="status-sel" id="st-${x.id}" data-status-for="${x.id}" data-s="${x.status}">${STATUSES.map(([k, v]) => `<option value="${k}"${k === x.status ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>${reachFlag(x)}</td>
      <td data-label="הערה פנימית"><label class="sr" for="nt-${x.id}">הערה פנימית על ${esc(x.child || x.parent)}</label>
        <textarea class="note-in" id="nt-${x.id}" rows="1" data-note-for="${x.id}" placeholder="למשל: קול שני">${esc(x.note)}</textarea></td>
      <td class="cell-act"><div class="acts"><button type="button" class="row-edit" data-edit-inq="${x.id}" aria-label="עריכת הפרטים של ${esc(x.child || x.parent)}" title="עריכת פרטים">${icon('edit')}</button><button type="button" class="row-del" data-del-inq="${x.id}" aria-label="העברת ${esc(x.child || x.parent)} לפח" title="העברה לפח">${icon('trash')}</button></div></td>
    </tr>`;
  }
  // המיילים שנשלחו להורי החוג (כולל מיילים לכל החוגים) — עם מחיקה מהרשימה
  const cmHistOpen = new Set();
  function classMailList(id) {
    const list = (D.mailings || []).filter((m) => m.tpl === 'class' && (m.branch === id || m.branch === 'all'));
    if (!list.length) return '';
    const n = (k) => `${k} ${k === 1 ? 'הורה' : 'הורים'}`;
    return `<details class="cm-hist" data-for="${id}"${cmHistOpen.has(id) ? ' open' : ''}><summary>${icon('mail')}מיילים שנשלחו להורי החוג (${list.length})</summary><ul>${list.map((m) => `<li>
      <span class="cm-h-main"><b>${esc(m.subject)}</b>${m.branch === 'all' ? '<span class="tag-all">לכל החוגים</span>' : ''}</span>
      <span class="cm-h-sub">${esc(fmtDate(m.date))} · ל־${n(m.total)}${m.by ? ` · נשלח ע״י ${esc(m.by)}` : ''}${m.link ? ` · כפתור: <a href="${esc(m.link)}" target="_blank" rel="noopener">${esc(m.button || m.link)}</a>` : ''}${m.file ? ` · <a href="${esc(m.file)}" target="_blank" rel="noopener">קובץ מצורף</a>` : ''}</span>
      <button type="button" class="row-del" data-del-mailing="${m.id}" aria-label="מחיקת המייל ${esc(m.subject)} מהרשימה" title="מחיקה מהרשימה">${icon('trash')}</button></li>`).join('')}</ul></details>`;
  }
  function renderKids() {
    const kids = D.inquiries.filter(isKid);
    const real = kids.filter((x) => !x.test);
    $('[data-kids-count]').textContent = real.length || '';
    $('[data-kid-cards]').innerHTML = Object.entries(BRANCHES).map(([id, [n, c]]) => `<button type="button" class="funnel-card" data-kid-branch="${id}" aria-pressed="${kidBranch === id}"><span class="f-num">${real.filter((x) => x.branch === id).length}</span><span>${esc(n)} · ${esc(c)}</span></button>`).join('');
    const term = norm(qKids.value);
    const shown = kids.filter((x) => (!kidBranch || x.branch === kidBranch) && (!term || [x.parent, x.child, x.phone, x.email].some((v) => norm(v).includes(term))));
    $('[data-kids-line]').textContent = kids.length ? `מוצגים ${shown.length} ילדים ${kidBranch ? 'בחוג ' + BRANCHES[kidBranch][0] : 'בכל החוגים'} · בחוגים בסך הכול: ${real.length}` : '';
    $('[data-kids-empty]').hidden = kids.length > 0;
    kidGroups.innerHTML = Object.keys(BRANCHES).filter((id) => !kidBranch || id === kidBranch).map((id) => {
      const list = shown.filter((x) => x.branch === id).sort((a, b) => String(a.child || a.parent).localeCompare(String(b.child || b.parent), 'he'));
      if (!list.length) return kidBranch === id && kids.length && !term ? '<p class="empty">עוד אין ילדים בחוג הזה.</p>' : '';
      const [n, c] = BRANCHES[id];
      return `<section class="kid-group" data-group="${id}">
        <div class="kid-group-head"><h2>${esc(n)} <small>· ${esc(c)} · ${list.length} ${list.length === 1 ? 'ילד' : 'ילדים'}</small></h2>
          <div class="kid-group-acts"><button type="button" class="btn btn-primary" data-class-mail="${id}">${icon('send')}שליחת מייל להורים</button><button type="button" class="btn btn-light" data-kids-copy="${id}">${icon('copy')}העתקת המיילים</button><button type="button" class="btn btn-light" data-kids-export="${id}">${icon('download')}ייצוא לאקסל</button></div></div>
        ${classMailList(id)}
        <div class="table-wrap"><table class="inq-table kids-table"><caption class="sr">ילדי חוג ${esc(n)}</caption>
          <thead><tr><th scope="col">ילד</th><th scope="col">הורה</th><th scope="col">תאריך</th><th scope="col">סטטוס</th><th scope="col">הערה פנימית</th><th scope="col"><span class="sr">פעולות</span></th></tr></thead>
          <tbody>${list.map(kidRow).join('')}</tbody></table></div></section>`;
    }).join('');
  }
  $('[data-kid-cards]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kid-branch]'); if (!b) return;
    kidBranch = kidBranch === b.dataset.kidBranch ? '' : b.dataset.kidBranch; renderKids();
  });
  qKids.addEventListener('input', renderKids);
  $('#panel-kids').addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.classList && d.classList.contains('cm-hist')) { if (d.open) cmHistOpen.add(d.dataset.for); else cmHistOpen.delete(d.dataset.for); }
  }, true);
  $('#panel-kids').addEventListener('click', async (e) => {
    const cm = e.target.closest('[data-class-mail]');
    if (cm) { openClassMail(cm.dataset.classMail); return; }
    const dm = e.target.closest('[data-del-mailing]');
    if (dm) {
      const m = (D.mailings || []).find((x) => String(x.id) === dm.dataset.delMailing); if (!m) return;
      if (!confirm(`למחוק את המייל ״${m.subject}״ מהרשימה?\nהמייל כבר נשלח להורים — הוא יימחק רק מהרשימה כאן.`)) return;
      dm.disabled = true;
      try {
        await api(`admin/mailing/${m.id}/delete`, {});
        D.mailings = D.mailings.filter((x) => x !== m); renderKids(); renderMailings(); toast('המייל נמחק מהרשימה');
      } catch (err) { dm.disabled = false; toast(err.message === 'sending' ? 'המייל עדיין נשלח — אפשר למחוק אחרי שיסתיים' : 'המחיקה לא הצליחה. נסו שוב.'); }
      return;
    }
    const ex = e.target.closest('[data-kids-export]');
    if (ex) {
      const id = ex.dataset.kidsExport;
      const list = D.inquiries.filter((x) => isKid(x) && !x.test && (!id || x.branch === id));
      const head = ['שם הילד', 'גיל', 'שם ההורה', 'טלפון', 'מייל', 'תלמוד תורה', 'כיתה', 'חוג', 'הערות', 'הערה פנימית', 'ברשימת התפוצה'];
      download(`ילדי-${id ? BRANCHES[id][0].replace(/\s+/g, '-') : 'כל-החוגים'}-${today()}.csv`, csv([head, ...list.map((x) => [x.child, x.age || '', x.parent, x.phone, x.email, x.cheder, x.grade, (BRANCHES[x.branch] || [x.branch]).join(' · '), x.notes, x.note, x.reach === 'in' ? 'כן' : ''])]));
      return;
    }
    const cp = e.target.closest('[data-kids-copy]');
    if (cp) {
      const emails = [...new Set(D.inquiries.filter((x) => isKid(x) && !x.test && x.branch === cp.dataset.kidsCopy && x.email).map((x) => x.email))];
      if (!emails.length) { toast('אין מיילים בחוג הזה'); return; }
      try { await navigator.clipboard.writeText(emails.join(', ')); toast(`הועתקו ${emails.length} כתובות`); } catch (err) { prompt('העתיקו את הכתובות:', emails.join(', ')); }
    }
  });


  /* ---------- מייל להורי חוג — נשלח דרך תוכנית השיווק לרשימת החוג ---------- */
  const cmDlg = $('[data-cm-dlg]'); const cmf = $('[data-cm-form]'); const cmMsg = $('[data-cm-msg]'); const cmSend = $('[data-cm-send]');
  let cmBranch = ''; let cmT; let cmCount = 0; let cmReady = false; let cmSent = false;
  // חוג אחד, או ״all״ — כל ילדי החוגים במייל אחד
  const cmOf = () => (cmBranch === 'all' ? 'כל החוגים' : 'חוג ' + BRANCHES[cmBranch][0]);
  const cmIn = () => (cmBranch === 'all' ? 'בכל החוגים' : 'בחוג ' + BRANCHES[cmBranch][0]);
  const cmFields = () => ({ subject: cmf.elements.subject.value.trim(), title: cmf.elements.title.value.trim(), text: cmf.elements.text.value, button: cmf.elements.button.value.trim(), link: cmf.elements.link.value.trim(), files: cmAtt.get(), link2: cmf.elements.link2.value.trim(), link2_label: cmf.elements.link2_label.value.trim() });
  async function cmPreview() {
    try {
      const r = await api('admin/class-mail/preview', { branch: cmBranch, fields: cmFields() });
      cmCount = r.count || 0; cmReady = !!r.ready;
      $('[data-cm-subject]').textContent = r.subject ? `· נושא: ${r.subject}` : '';
      $('[data-cm-frame]').srcdoc = r.html;
      $('[data-cm-to]').textContent = !cmReady ? 'השליחה לחוג עובדת אחרי חיבור לתוכנית השיווק (בתיבה ״רשימות התפוצה של החוגים״). בינתיים אפשר לנסח ולשלוח בדיקה אליכם.'
        : cmCount ? (cmBranch === 'all' ? `יישלח ל־${cmCount} ${cmCount === 1 ? 'הורה' : 'הורים'} — ההורים של כל ילדי החוגים (הורה עם שני ילדים מקבל פעם אחת)` : `יישלח ל־${cmCount} ${cmCount === 1 ? 'הורה' : 'הורים'} ברשימת התפוצה של ${cmOf()}`)
        : `ברשימת התפוצה של ${cmOf()} עוד אין הורים. מסמנים ילדים ״התקבל לחוג״ — וההורים נכנסים לרשימה.`;
      cmSend.disabled = cmSent || !cmReady || !cmCount;
    } catch (err) { /* התצוגה תתעדכן בפעם הבאה */ }
  }
  const cmSchedule = () => { clearTimeout(cmT); cmT = setTimeout(cmPreview, 450); };
  function openClassMail(id) {
    cmBranch = id; cmSent = false; cmf.reset(); cmAtt.reset();
    cmMsg.textContent = ''; cmMsg.classList.remove('is-error'); $$('[aria-invalid]', cmf).forEach((el) => el.removeAttribute('aria-invalid'));
    $('[data-cm-title]').textContent = id === 'all' ? 'מייל להורים של כל ילדי החוגים' : `מייל להורי חוג ${BRANCHES[id][0]}`;
    $('[data-cm-to]').textContent = 'בודק כמה הורים ברשימה…'; cmSend.disabled = true;
    cmDlg.showModal(); cmf.elements.subject.focus(); cmPreview();
  }
  const cmAtt = attachBox($('[data-cm-file]'), $('[data-cm-fileline]'), () => cmPreview());
  cmf.addEventListener('input', (e) => { if (e.target.type !== 'file') cmSchedule(); });
  const cmCheck = () => {
    const f = cmf.elements; const bad = [];
    if (!f.subject.value.trim()) bad.push(f.subject);
    if (!f.text.value.trim()) bad.push(f.text);
    if (f.link.value.trim() && !/^https?:\/\/\S+$/i.test(f.link.value.trim())) bad.push(f.link);
    if (f.link2.value.trim() && !/^https?:\/\/\S+$/i.test(f.link2.value.trim())) bad.push(f.link2);
    [f.subject, f.text, f.link, f.link2].forEach((el) => (bad.includes(el) ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid')));
    if (bad.length) { cmMsg.classList.add('is-error'); cmMsg.textContent = 'צריך נושא ותוכן (ובקישור — כתובת מלאה).'; bad[0].focus(); return false; }
    cmMsg.classList.remove('is-error'); return true;
  };
  $('[data-cm-test]').addEventListener('click', async () => {
    if (!cmCheck()) return;
    cmMsg.textContent = 'שולח בדיקה…';
    try { const r = await api('admin/class-mail/test', { branch: cmBranch, fields: cmFields() }); cmMsg.textContent = `נשלח מייל בדיקה אל ${r.to}.`; }
    catch (err) { cmMsg.classList.add('is-error'); cmMsg.textContent = 'מייל הבדיקה לא נשלח. נסו שוב.'; }
  });
  cmf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (cmSent || !cmCheck()) return;
    if (!confirm(`לשלוח את המייל ל־${cmCount} ${cmCount === 1 ? 'הורה' : 'הורים'} ${cmIn()}?\nאחרי השליחה אי אפשר לבטל.`)) return;
    cmSend.disabled = true; cmMsg.classList.remove('is-error'); cmMsg.textContent = 'שולח…';
    try {
      const r = await api('admin/class-mail/send', { branch: cmBranch, fields: cmFields() });
      cmSent = true;
      cmMsg.textContent = `נשלח ל־${r.count} ${r.count === 1 ? 'הורה' : 'הורים'} ${cmIn()}. המיילים יוצאים תוך כמה דקות.`;
      if (r.mailing) { D.mailings = [r.mailing, ...(D.mailings || [])]; renderMailings(); renderKids(); }
      toast(`המייל נשלח להורים ${cmIn()}`);
    } catch (err) {
      cmSend.disabled = false; cmMsg.classList.add('is-error');
      const c = err.message;
      cmMsg.textContent = c === 'not_connected' ? 'צריך קודם לחבר את האתר לתוכנית השיווק.' : c === 'no_recipients' ? 'עוד אין הורים ברשימה של החוג.'
        : c === 'reach_send' ? `תוכנית השיווק לא שלחה את המייל${err.data && err.data.errors && err.data.errors.why ? ': ' + err.data.errors.why : ''}. אולי הגעתם למכסה החודשית.` : 'השליחה לא הצליחה. נסו שוב בעוד דקה.';
    }
  });


  /* ---------- בקשות להזמנת הופעה ומקהלולם (מהטופס באתר) ---------- */
  const BOOK_KINDS = { show: 'הופעה של המקהלה', makhalolam: 'מקהלולם' };
  let bookTouched = false;
  $('[data-book-box]').addEventListener('toggle', () => { bookTouched = true; });
  function renderBookings() {
    const all = D.bookings || [];
    const fresh = all.filter((b) => b.status !== 'done' && !b.test).length;
    $('[data-book-line]').textContent = !all.length ? 'עוד אין בקשות' : fresh ? `${fresh} ${fresh === 1 ? 'חדשה' : 'חדשות'} · ${all.length} בסך הכול` : `${all.length} בסך הכול · כולן טופלו`;
    $('[data-book-dot]').classList.toggle('is-on', fresh > 0);
    if (fresh && !bookTouched) $('[data-book-box]').open = true;
    $('[data-book-list]').innerHTML = !all.length ? '<p class="empty">הבקשות מגיעות מהכפתורים ״בקשה להזמנת הופעה״ ו״הזמנת מקהלולם״ באתר, ונשלחות גם במייל.</p>'
      : all.map((b) => `<article class="book-item${b.status === 'done' ? ' is-done' : ''}">
        <div class="bi-main"><b>${esc(b.name)}</b><span class="tag-all">${esc(BOOK_KINDS[b.kind] || b.kind)}</span>${b.test ? '<span class="tag-test">בדיקה</span>' : ''}${b.lang === 'en' ? '<span class="tag-en">EN</span>' : ''}</div>
        <div class="bi-sub">${esc(fmtDate(b.date))} · <a href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}" dir="ltr">${icon('phone')}${esc(b.phone)}</a>${b.email ? ` · <a href="mailto:${esc(b.email)}" dir="ltr">${icon('mail')}${esc(b.email)}</a>` : ''}</div>
        ${b.when || b.place ? `<div class="bi-sub">${b.when ? 'מתי: ' + esc(b.when) : ''}${b.when && b.place ? ' · ' : ''}${b.place ? 'איזה אירוע ואיפה: ' + esc(b.place) : ''}</div>` : ''}
        ${b.notes ? `<div class="bi-notes">${esc(b.notes)}</div>` : ''}
        <div class="bi-acts"><label class="bi-done"><input type="checkbox" data-book-done="${b.id}"${b.status === 'done' ? ' checked' : ''}> טופל</label><button type="button" class="row-del" data-book-del="${b.id}" aria-label="מחיקת הבקשה של ${esc(b.name)}" title="מחיקה">${icon('trash')}</button></div>
      </article>`).join('');
  }
  $('[data-book-list]').addEventListener('change', async (e) => {
    const c = e.target.closest('[data-book-done]'); if (!c) return;
    const b = (D.bookings || []).find((x) => String(x.id) === c.dataset.bookDone); if (!b) return;
    c.disabled = true;
    try { const r = await api(`admin/booking/${b.id}`, { status: c.checked ? 'done' : 'new' }); Object.assign(b, r.item); renderBookings(); toast(c.checked ? 'סומן כטופל' : 'סומן כחדש'); }
    catch (err) { c.checked = !c.checked; c.disabled = false; toast('השמירה לא הצליחה. נסו שוב.'); }
  });
  $('[data-book-list]').addEventListener('click', async (e) => {
    const d = e.target.closest('[data-book-del]'); if (!d) return;
    const b = (D.bookings || []).find((x) => String(x.id) === d.dataset.bookDel); if (!b) return;
    if (!confirm(`למחוק את הבקשה של ${b.name}?`)) return;
    d.disabled = true;
    try { await api(`admin/booking/${b.id}`, { delete: true }); D.bookings = D.bookings.filter((x) => x !== b); renderBookings(); toast('הבקשה נמחקה'); }
    catch (err) { d.disabled = false; toast('המחיקה לא הצליחה. נסו שוב.'); }
  });

  /* ---------- מספר הצפיות בערוץ (מתעדכן לבד דרך מפתח של גוגל) ---------- */
  const ytForm = $('[data-yt-form]'); const ytMsg = $('[data-yt-msg]');
  const fmtNum = (n) => { try { return new Intl.NumberFormat('he-IL').format(n); } catch (e) { return String(n); } };
  function renderChannel() {
    const c = D.channel || { connected: false };
    const ok = c.connected && c.views > 0;
    $('[data-yt-dot]').classList.toggle('is-on', !!ok);
    $('[data-yt-line]').textContent = ok ? `· ${fmtNum(c.views)} צפיות · עודכן ${fmtDate(c.updated)}${c.error ? ' · העדכון האחרון לא הצליח' : ''}` : c.connected ? '· מחובר, ממתין לעדכון' : '· לא מתעדכן לבד — עדיין המספר הישן';
    $$('[data-yt-on]').forEach((el) => { el.hidden = !c.connected; });
    ytForm.hidden = !!c.connected;
    $('[data-yt-views]').textContent = fmtNum(c.views || 0);
    $('[data-yt-subs]').textContent = c.subs ? fmtNum(c.subs) : '—';
    $('[data-yt-videos]').textContent = fmtNum(c.videos || 0);
  }
  ytForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = ytForm.elements.key.value.trim();
    ytMsg.classList.add('is-error');
    if (!k) { ytMsg.textContent = 'הדביקו את המפתח.'; ytForm.elements.key.focus(); return; }
    ytMsg.classList.remove('is-error'); ytMsg.textContent = 'בודק מול גוגל…';
    const btn = $('button[type="submit"]', ytForm); btn.disabled = true;
    try {
      const r = await api('admin/channel', { key: k });
      D.channel = r.channel; ytForm.reset(); renderChannel();
      ytMsg.textContent = `מחובר! באתר מוצגות עכשיו ${fmtNum(r.channel.views)} צפיות (יופיע לכולם תוך כמה דקות).`;
    } catch (err) {
      const why = err.data && err.data.errors && err.data.errors.key;
      ytMsg.classList.add('is-error');
      ytMsg.textContent = why === 'rejected' ? 'גוגל לא קיבלו את המפתח. בדקו שהעתקתם את כולו, ושהוא מורשה ל־YouTube Data API.' : why === 'invalid' ? 'זה לא נראה כמו מפתח של גוגל. העתיקו אותו שוב.' : why === 'no_channel' ? 'המפתח תקין, אבל הערוץ לא נמצא.' : 'לא הצלחנו לבדוק עכשיו. נסו שוב בעוד דקה.';
    } finally { btn.disabled = false; }
  });
  $('[data-yt-refresh]').addEventListener('click', async () => {
    ytMsg.classList.remove('is-error'); ytMsg.textContent = 'מעדכן…';
    try { const r = await api('admin/channel', { refresh: true }); D.channel = r.channel; renderChannel(); ytMsg.textContent = r.channel.error ? 'העדכון לא הצליח עכשיו. נסו שוב מאוחר יותר.' : 'עודכן.'; }
    catch (err) { ytMsg.classList.add('is-error'); ytMsg.textContent = 'העדכון לא הצליח. נסו שוב.'; }
  });
  $('[data-yt-off]').addEventListener('click', async () => {
    if (!confirm('לנתק? המספר באתר יישאר כמו שהוא עכשיו, ולא יתעדכן יותר.')) return;
    try { const r = await api('admin/channel', { disconnect: true }); D.channel = r.channel; renderChannel(); ytMsg.textContent = 'נותק.'; } catch (err) { toast('הניתוק לא הצליח.'); }
  });

  load();
})();
