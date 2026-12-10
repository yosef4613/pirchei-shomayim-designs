/* פרחי שמיים · הדגמת מסלול 2 — התנהגות העמוד */
(() => {
  'use strict';
  const doc = document.documentElement;
  const data = JSON.parse(document.getElementById('page-data').textContent);
  const T = data.js;
  // שירים שנוספו מאזור הניהול (השרת מכניס אותם לדף) — הנגן מכיר אותם כמו את שאר השירים
  data.extraThumbs = {};
  (Array.isArray(window.PS_EXTRA_SONGS) ? window.PS_EXTRA_SONGS : []).forEach((s) => {
    if (!s || !/^[\w-]{11}$/.test(s.id)) return;
    data.videos[s.id] = s.title;
    data.meta[s.id] = [s.vertical ? 'short' : s.cat, ''];
    if (s.vertical && Array.isArray(data.vertical)) data.vertical.push(s.id);
    data.extraThumbs[s.id] = s.thumb || `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`;
  });
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const phoneOk = (v) => { const p = v.replace(/[\s\-().\/]/g, ''); const d = p.replace(/\D/g, ''); return /^(0\d{8,9}|\+?972\d{8,9}|(\+|00)[1-9]\d{7,13})$/.test(p) && !/^(\d)\1+$/.test(d.slice(-9)) && !/(\d)\1{6,}/.test(d); };
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));
  const motionOn = () => doc.dataset.motion !== 'reduce';
  const pageStart = Date.now(); // טופס שנשלח תוך שנייה מהטעינה הוא כמעט תמיד רובוט
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  };
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- הפחתת תנועה ---------- */
  // כמה מתגים (בכותרת, בתפריט ובתחתית), כולם מסונכרנים. מתג עם טקסט גלוי לא מקבל aria-label
  const motionBtns = $$('[data-motion-toggle]');
  const syncMotionBtn = () => {
    const reduced = !motionOn();
    const label = reduced ? data.motionOn : data.motionOff;
    motionBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(reduced));
      const txt = $('.motion-label', b);
      if (txt) txt.textContent = label; else b.setAttribute('aria-label', label);
      b.title = label;
    });
  };
  syncMotionBtn();
  motionBtns.forEach((b) => b.addEventListener('click', () => {
    doc.dataset.motion = motionOn() ? 'reduce' : 'full';
    store.set('ps-motion', doc.dataset.motion);
    syncMotionBtn();
    document.dispatchEvent(new CustomEvent('motionchange'));
  }));

  /* כפתור ״חזרה״ בטלפון סוגר את מה שפתוח (נגן, ספרייה, תפריט) במקום לצאת מהאתר */
  const pushOverlay = (name, url) => { try { history.pushState({ psOverlay: name }, '', url || location.href); } catch (e) { /* לא קריטי */ } };
  // כשהאתר עצמו מבצע ״חזרה״ כדי לנקות את ההיסטוריה — מתעלמים מהאירוע שחוזר, כדי לא לסגור עוד שכבה
  let selfPop = 0;
  const popOverlay = (name) => { try { if (history.state && history.state.psOverlay === name) { selfPop++; history.back(); } } catch (e) { /* לא קריטי */ } };

  /* ---------- כותרת ותפריט ---------- */
  const header = $('.site-header');
  const onScrollHeader = () => header.classList.toggle('is-solid', window.scrollY > 30 || header.classList.contains('menu-open'));
  onScrollHeader();
  window.addEventListener('scroll', onScrollHeader, { passive: true });
  const menuBtn = $('[data-menu-toggle]');
  const menuIsOverlay = () => getComputedStyle(menuBtn).display !== 'none';
  const setMenu = (open, opts = {}) => {
    const was = header.classList.contains('menu-open');
    header.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('is-locked', open);
    onScrollHeader();
    if (open && !was) {
      pushOverlay('menu');
      const first = $('.main-nav a');
      if (first && menuIsOverlay()) setTimeout(() => first.focus(), 60);
    }
    if (!open && was && !opts.fromPop && !opts.keepHistory) popOverlay('menu');
  };
  menuBtn.addEventListener('click', () => setMenu(!header.classList.contains('menu-open')));
  // לחיצה על קישור בתפריט: סוגרים בלי ״חזרה״, כדי לא לבטל את המעבר לאזור שנבחר
  $$('.main-nav a').forEach((a) => a.addEventListener('click', () => setMenu(false, { keepHistory: true })));
  document.addEventListener('keydown', (e) => {
    if (!header.classList.contains('menu-open')) return;
    if (e.key === 'Escape') { setMenu(false); menuBtn.focus(); return; }
    // המקלדת נשארת בתוך התפריט הפתוח: הקישורים ואז כפתור הסגירה, במעגל
    if (e.key !== 'Tab' || !menuIsOverlay()) return;
    const f = $$('.main-nav a, .main-nav button').filter((el) => el.offsetParent !== null).concat(menuBtn);
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  });
  window.matchMedia('(min-width: 1181px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  /* כלל המדגש: כפתור טורקיז אחד בכל מסך. כפתור הכותרת נדלק רק כשאין כפתור טורקיז אחר בתצוגה */
  const headCta = $('.header-cta');
  if (headCta && 'IntersectionObserver' in window) {
    const inView = new Set();
    const mio = new IntersectionObserver((entries) => {
      entries.forEach((en) => (en.isIntersecting ? inView.add(en.target) : inView.delete(en.target)));
      headCta.classList.toggle('is-quiet', inView.size > 0);
    });
    $$('.btn-mint').forEach((b) => { if (b !== headCta && !b.closest('.main-nav') && !b.classList.contains('sticky-cta')) mio.observe(b); });
  } else if (headCta) headCta.classList.remove('is-quiet');

  /* קישור השפה שומר על המקום בעמוד */
  $$('[data-lang-link]').forEach((a) => a.addEventListener('click', () => {
    if (location.hash) a.href = a.getAttribute('href').split('#')[0] + location.hash;
  }));

  /* ---------- פתיחה: גלריית במה מתחלפת בעדינות ---------- */
  const slides = $$('.hero-slide');
  let slideIdx = 0; let slideTimer = null;
  const loadSlides = () => slides.forEach((p) => {
    $$('[data-srcset]', p).forEach((s) => { s.srcset = s.dataset.srcset; s.removeAttribute('data-srcset'); });
    $$('img[data-src]', p).forEach((i) => { i.src = i.dataset.src; i.removeAttribute('data-src'); });
  });
  const runSlides = () => {
    clearInterval(slideTimer); slideTimer = null;
    if (!motionOn() || slides.length < 2) return;
    slideTimer = setInterval(() => {
      if (document.hidden) return;
      slides[slideIdx].classList.remove('is-active');
      slideIdx = (slideIdx + 1) % slides.length;
      slides[slideIdx].classList.add('is-active');
    }, 7000);
  };
  window.addEventListener('load', () => { loadSlides(); runSlides(); });
  document.addEventListener('motionchange', runSlides);

  /* הזרקורים זזים כל הזמן — אבל נעצרים כשגוללים הלאה מהפתיחה, כדי לא להכביד על הטלפון */
  const hero = $('.hero');
  if (hero && $('.beam', hero) && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries) => entries.forEach((en) => hero.classList.toggle('is-off', !en.isIntersecting))).observe(hero);
  }

  /* ---------- מציאת חוג ---------- */
  const cards = $$('[data-branch-card]');
  const cityBtns = $$('.city-filter [data-city]');
  const branchSelect = $('#f-branch');
  const stepper = $$('.stepper li');
  const setStep = (n) => stepper.forEach((li, i) => { li.classList.toggle('is-current', i === n); li.classList.toggle('is-done', i < n); });
  cityBtns.forEach((b) => b.addEventListener('click', () => {
    cityBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const c = b.dataset.city;
    cards.forEach((card) => { card.hidden = !(c === 'all' || card.dataset.city === c); });
  }));
  const chosenBox = $('[data-branch-chosen]');
  const markSelected = (id) => {
    cards.forEach((card) => {
      const on = card.dataset.branchCard === id;
      card.classList.toggle('is-selected', on);
      const btn = $('.branch-choose', card);
      btn.setAttribute('aria-pressed', String(on));
      $('.choose-label', btn).textContent = on ? data.chosen : data.choose;
    });
    // בראש הטופס רואים איזה חוג נבחר, עם אפשרות להחליף
    if (chosenBox) {
      const b = data.branches.find((x) => x.id === id);
      chosenBox.hidden = !b;
      if (b) $('[data-branch-chosen-name]', chosenBox).textContent = fill(T.branchFormat, { name: b.name, city: data.cities[b.city] });
    }
    setStep(id ? 1 : 0);
  };
  const changeBtn = $('[data-branch-change]');
  changeBtn && changeBtn.addEventListener('click', () => {
    $('#join').scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
    setTimeout(() => { const c = $('.city-filter .chip[aria-pressed="true"]') || $('.city-filter .chip'); c && c.focus({ preventScroll: true }); }, motionOn() ? 450 : 0);
  });
  $$('[data-choose]').forEach((btn) => btn.addEventListener('click', () => {
    const id = btn.dataset.choose;
    branchSelect.value = id;
    clearError(branchSelect);
    markSelected(id);
    showForm();
    const area = $('#join-form-area');
    area.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
    setTimeout(() => $('#f-parent').focus({ preventScroll: true }), motionOn() ? 450 : 0);
  }));
  branchSelect.addEventListener('change', () => { markSelected(branchSelect.value); clearError(branchSelect); });
  // הגעה מעמוד החוגים (‎?branch=…) — החוג כבר נבחר בטופס
  const qBranch = new URLSearchParams(location.search).get('branch');
  if (qBranch && data.branches.some((x) => x.id === qBranch)) {
    const qb = data.branches.find((x) => x.id === qBranch);
    const cb = cityBtns.find((x) => x.dataset.city === qb.city);
    if (cb) cb.click();
    branchSelect.value = qBranch; markSelected(qBranch);
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (err) { /* לא קריטי */ }
    // הדף נוחת על הטופס (‎#join-form-area), והסמן מחכה בשדה הראשון שעוד לא מולא
    window.addEventListener('load', () => setTimeout(() => $('#f-parent').focus({ preventScroll: true }), 150));
  }

  /* ---------- בדיקת גיל מהירה: תשובה מיידית, עוד לפני שמשאירים פרטים ---------- */
  const fitBtns = $$('.fit-age');
  const fitOut = $('[data-fit-result]');
  const formFit = $('[data-form-fit]');
  fitBtns.forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.age);
    const ok = n >= 7 && n <= 13;
    fitBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const msg = ok ? fill(data.fit.ok, { n }) : (n < 7 ? data.fit.young : data.fit.old);
    // התשובה מופיעה גם כאן וגם בראש הטופס, ומשם ממשיכים ישר להרשמה
    [fitOut, formFit].forEach((el) => {
      if (!el) return;
      el.textContent = msg; el.hidden = false;
      el.classList.toggle('is-ok', ok); el.classList.toggle('is-out', !ok);
    });
    const age = $('#f-age');
    if (ok && age) { age.value = n; clearError(age); }
    showForm();
    $('#join-form-area').scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
    setTimeout(() => (branchSelect.value ? $('#f-parent') : branchSelect).focus({ preventScroll: true }), motionOn() ? 450 : 0);
  }));

  /* ---------- הטופס ---------- */
  const form = $('#join-form');
  const success = $('#join-success');
  const summary = $('.form-error-summary', form);
  const fields = ['branch', 'parent', 'phone', 'email', 'child', 'age', 'cheder', 'grade', 'consent'].map((n) => form.elements[n]);
  const errorEl = (input) => document.getElementById('e-' + input.name);
  function setError(input, msg) { input.setAttribute('aria-invalid', 'true'); errorEl(input).textContent = msg; }
  function clearError(input) { input.removeAttribute('aria-invalid'); const e = errorEl(input); if (e) e.textContent = ''; }
  const validators = {
    branch: (v) => (v ? '' : T.branch),
    email: (v) => (!v ? T.required : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : T.email),
    phone: (v) => (!v ? T.required : phoneOk(v) ? '' : T.phone),
    age: (v) => { const n = Number(v); return v === '' ? T.required : Number.isInteger(n) && n >= 5 && n <= 16 ? '' : T.age; },
    consent: (_, el) => (el.checked ? '' : T.consent),
  };
  // טופס קצר: שם הילד, החיידר והכיתה — רשות (אפשר לברר במבדק)
  const optional = new Set(['child', 'cheder', 'grade']);
  const validate = (input) => {
    const v = (input.value || '').trim();
    const msg = validators[input.name] ? validators[input.name](v, input) : (v || optional.has(input.name) ? '' : T.required);
    if (msg) setError(input, msg); else clearError(input);
    return !msg;
  };
  fields.forEach((input) => {
    const ev = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'blur';
    input.addEventListener(ev, () => { if (input.getAttribute('aria-invalid') === 'true' || ev === 'change') validate(input); });
    input.addEventListener('input', () => { if (input.getAttribute('aria-invalid') === 'true') validate(input); });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.elements.website.value) return; // מלכודת לרובוטים
    const bad = fields.filter((f) => !validate(f));
    if (bad.length) {
      summary.hidden = false;
      summary.textContent = fill(T.summary, { n: bad.length });
      bad[0].focus();
      return;
    }
    summary.hidden = true;
    const val = (n) => form.elements[n].value.trim();
    const b = data.branches.find((x) => x.id === val('branch'));
    const entry = {
      id: 'w' + Date.now(), date: new Date().toISOString(), lang: data.lang,
      branch: b.id, parent: val('parent'), phone: val('phone'), email: val('email'),
      child: val('child'), age: Number(val('age')), cheder: val('cheder'), grade: val('grade'), notes: val('notes'), status: 'new',
    };
    const branchLabel = fill(T.branchFormat, { name: b.name, city: data.cities[b.city] });
    // מסלול 1: בלי שרת — פותחים את תוכנת המייל עם הודעה מוכנה למקהלה
    if (data.form === 'email') {
      const E = data.emailForm; const L = E.labels;
      const body = [E.intro, '', `${L.parent}: ${entry.parent}`, `${L.phone}: ${entry.phone}`, `${L.email}: ${entry.email}`, `${L.child}: ${entry.child}`, `${L.age}: ${entry.age}`, `${L.cheder}: ${entry.cheder}`, `${L.grade}: ${entry.grade}`]
        .concat(entry.notes ? [`${L.notes}: ${entry.notes}`] : []).join('\n');
      const href = `mailto:${data.choirEmailHref || data.choirEmail}?subject=${encodeURIComponent(fill(E.subject, { branch: branchLabel, child: entry.child }))}&body=${encodeURIComponent(body)}`;
      renderEmailSuccess(href);
      try { window.location.href = href; } catch (err) { /* הקישור בהודעה נשאר זמין */ }
      return;
    }
    // באתר החי: שליחה אמיתית לשרת. לא שומרים פרטים אישיים בדפדפן
    if (data.live) { sendLive(entry, branchLabel); return; }
    let list = [];
    try { list = JSON.parse(store.get('ps-inquiries') || '[]'); if (!Array.isArray(list)) list = []; } catch (err) { list = []; }
    list.unshift(entry);
    store.set('ps-inquiries', JSON.stringify(list.slice(0, 50)));
    // מסלול 3: אותו טופס פותח גם חשבון ועדכונים, רק אם ההורה בחר בכך
    let joined = false;
    const acc = form.elements.account;
    if (acc && acc.checked) {
      const topics = $$('[name="a-topic"]:checked', form).map((x) => x.value);
      if (topics.length) { addSubscriber({ name: entry.parent, email: entry.email, topics, source: 'class' }); joined = true; }
    }
    renderSuccess(entry, branchLabel, b, joined);
  });
  function renderSuccess(entry, branchLabel, b, joined) {
    const vars = { parent: escapeHtml(entry.parent), child: escapeHtml(entry.child), branch: escapeHtml(branchLabel), reg: escapeHtml(b.reg) };
    const lines = T.emailLines.map((l, i) => `<p${i === 0 ? ' style="font-weight:700"' : ''}>${fill(l, vars)}</p>`).join('');
    const extra = joined ? `<p class="email-extra">${escapeHtml(data.account.successExtra)}</p><span class="email-btn">${escapeHtml(data.account.confirm)}</span>` : '';
    success.innerHTML = `
      <div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></span>
        <div><h3>${fill(T.successTitle, vars)}</h3><p>${fill(T.successText, vars)}</p></div></div>
      <div><p class="email-label">${T.emailLabel}</p>
        <div class="email-preview">
          <div class="email-meta"><span><b>${T.emailFrom}</b></span><span>${T.emailSubject}</span></div>
          <div class="email-body"><div class="email-brand"><img src="${data.assetBase}img/icon-64.png" alt="" width="34" height="34">${T.emailFrom}</div>${lines}${extra}</div>
        </div></div>
      <div class="success-actions">
        <a class="btn btn-purple" href="${data.adminHref}">${T.toAdmin}</a>
        <button type="button" class="btn btn-outline" data-again>${T.again}</button>
      </div>`;
    showSuccess();
  }
  /* ---------- שליחה לשרת (האתר החי) ---------- */
  async function postJSON(path, body) {
    const res = await fetch(data.endpoint + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit' });
    let json = null;
    try { json = await res.json(); } catch (err) { json = null; }
    if (!res.ok || !json || !json.ok) { const er = new Error('send'); er.status = res.status; throw er; }
    return json;
  }
  const busy = (btn, on) => { btn.disabled = on; btn.setAttribute('aria-busy', String(on)); };
  async function sendLive(entry, branchLabel) {
    const btn = $('button[type="submit"]', form);
    const acc = form.elements.account;
    const topics = acc && acc.checked ? $$('[name="a-topic"]:checked', form).map((x) => x.value) : [];
    busy(btn, true);
    try {
      await postJSON('inquiry', {
        branch: entry.branch, parent: entry.parent, phone: entry.phone, email: entry.email, child: entry.child,
        age: entry.age, cheder: entry.cheder, grade: entry.grade, notes: entry.notes, consent: true, topics,
        lang: data.lang, t: Date.now() - pageStart, website: form.elements.website.value,
        test: form.dataset.test === '1', // מולא בכפתור הבדיקה של המנהל — יסומן [בדיקה]
      });
      renderLiveSuccess(entry, branchLabel, topics.length > 0);
    } catch (err) {
      summary.hidden = false;
      summary.textContent = err.status === 429 ? T.tooMany : fill(T.sendError, { email: data.choirEmail });
    } finally { busy(btn, false); }
  }
  function renderLiveSuccess(entry, branchLabel, joined) {
    const vars = { parent: escapeHtml(entry.parent), child: escapeHtml(entry.child), branch: escapeHtml(branchLabel), email: `<bdi>${escapeHtml(entry.email)}</bdi>` };
    success.innerHTML = `
      <div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></span>
        <div><h3>${fill(T.successTitle, vars)}</h3><p>${fill(T.successText, vars)}</p></div></div>
      <div class="live-note"><p>${fill(T.liveSent, vars)}</p>${joined ? `<p>${escapeHtml(data.account.successExtra)}</p>` : ''}<p class="live-hint">${escapeHtml(T.spamHint)}</p></div>
      <div class="success-actions"><button type="button" class="btn btn-outline" data-again>${T.again}</button></div>`;
    showSuccess();
  }
  function renderEmailSuccess(href) {
    const E = data.emailForm;
    success.innerHTML = `
      <div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-mail"/></svg></span>
        <div><h3>${escapeHtml(E.successTitle)}</h3><p>${escapeHtml(E.successText)}</p></div></div>
      <div class="success-actions">
        <a class="btn btn-purple" data-mailto href="${escapeHtml(href)}">${escapeHtml(E.reopen)}</a>
        <button type="button" class="btn btn-outline" data-again>${T.again}</button>
      </div>`;
    showSuccess();
  }
  function addSubscriber(s) {
    let subs = [];
    try { subs = JSON.parse(store.get('ps-subscribers') || '[]'); if (!Array.isArray(subs)) subs = []; } catch (err) { subs = []; }
    subs = subs.filter((x) => x.email !== s.email);
    subs.unshift({ id: 'c' + Date.now(), date: new Date().toISOString(), verified: false, ...s });
    store.set('ps-subscribers', JSON.stringify(subs.slice(0, 100)));
  }
  function showSuccess() {
    form.hidden = true;
    success.hidden = false;
    setStep(2);
    success.focus({ preventScroll: true });
    success.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
    $('[data-again]', success).addEventListener('click', () => {
      form.reset(); fields.forEach(clearError); markSelected(''); if (formFit) formFit.hidden = true;
      if (accountTopicsBox()) accountTopicsBox().hidden = true;
      success.hidden = true; success.innerHTML = ''; form.hidden = false;
      $('#form-title').focus();
    });
  }
  function showForm() { if (!success.hidden) { success.hidden = true; form.hidden = false; } }
  function accountTopicsBox() { return document.querySelector('[data-account-topics]'); }

  /* ---------- הופעה הדרגתית ומספרים רצים ---------- */
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-visible');
      const c = en.target.querySelector('[data-count]');
      if (c) countUp(c);
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -18% 0px', threshold: 0.15 }) : null;
  $$('[data-reveal]').forEach((el) => (io ? io.observe(el) : el.classList.add('is-visible')));
  function countUp(el) {
    const end = Number(el.dataset.count); const suf = el.dataset.suffix || '';
    const dec = (String(el.dataset.count).split('.')[1] || '').length; // 1.2 מיליון — ספרה אחרי הנקודה
    if (!Number.isFinite(end)) return;
    const fmt = (n) => (dec ? n.toFixed(dec) : Math.round(n).toLocaleString('en-US'));
    if (!motionOn()) { el.textContent = fmt(end) + suf; return; }
    const t0 = performance.now(); const dur = 1400;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(end * e) + suf;
      if (p < 1) requestAnimationFrame(tick);
    };
    el.textContent = '0' + suf;
    requestAnimationFrame(tick);
  }

  /* ---------- המסע: קו הקול מצטייר לפי הגלילה ---------- */
  const journey = $('[data-journey]');
  const steps = $$('.journey-step');
  const updateJourney = () => {
    if (!journey) return;
    let p;
    if (!motionOn()) p = 1;
    else {
      const r = journey.getBoundingClientRect(); const vh = window.innerHeight;
      const wave = $('.journey-wave', journey);
      if (wave && getComputedStyle(wave).display !== 'none') {
        // מחשב (קו אופקי): מתחיל כשהאזור נכנס למסך, ומגיע ל־5 כשכל חמשת הכרטיסים עדיין גלויים —
        // כשראש האזור מגיע לשליש העליון של המסך, או כשתחתית הכרטיסים נכנסת למסך (מה שקודם)
        const start = vh * 0.9;
        const end = Math.max(0, Math.min(vh * 0.3, vh * 0.97 - r.height)); // גם במסך נמוך — כל הכרטיסים בפנים
        p = (start - r.top) / Math.max(vh * 0.2, start - end);
      } else {
        // טלפון (שלבים אחד מתחת לשני): כל שלב נדלק כשהוא מגיע לאמצע המסך
        p = (vh * 0.62 - r.top) / Math.max(1, r.height);
      }
      p = Math.max(0, Math.min(1, p));
    }
    journey.style.setProperty('--p', p.toFixed(4));
    const steps2 = $('.journey-steps');
    if (steps2) steps2.style.setProperty('--p', p.toFixed(4));
    // שלב 1 נדלק כשהאזור נכנס, ושלב 5 בדיוק כשהקו מגיע אליו
    steps.forEach((s, i) => s.classList.toggle('is-on', p >= 0.02 + (steps.length > 1 ? i / (steps.length - 1) : 0) * 0.96 || p >= 0.999));
  };

  /* ---------- מאחורי הקלעים: רצועה אופקית במחשב ---------- */
  const strip = $('[data-strip]');
  const track = strip && $('.strip-track', strip);
  const stickyEl = strip && $('.strip-sticky', strip);
  const desktop = window.matchMedia('(min-width: 901px) and (hover: hover)');
  let overflow = 0;
  const setupStrip = () => {
    if (!strip) return;
    const pin = desktop.matches && motionOn();
    strip.classList.toggle('is-pinned', pin);
    if (!pin) { strip.style.height = ''; track.style.removeProperty('--tx'); return; }
    overflow = Math.max(0, track.scrollWidth - stickyEl.clientWidth);
    if (overflow < 40) { strip.classList.remove('is-pinned'); strip.style.height = ''; return; }
    strip.style.height = (window.innerHeight + overflow) + 'px';
    updateStrip();
  };
  const updateStrip = () => {
    if (!strip || !strip.classList.contains('is-pinned')) return;
    const r = strip.getBoundingClientRect();
    const total = strip.offsetHeight - window.innerHeight;
    const p = total > 0 ? Math.max(0, Math.min(1, -r.top / total)) : 0;
    const dir = doc.dir === 'rtl' ? 1 : -1;
    track.style.setProperty('--tx', (dir * p * overflow).toFixed(1) + 'px');
  };

  /* ---------- מקהלולם: קריאה ותשובה בזמן שהאזור נראה ---------- */
  const cr = $('.cr');
  if (cr) {
    $$('.cr-dots', cr).forEach((row) => $$('i', row).forEach((d, i) => d.style.setProperty('--i', i)));
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((en) => en.forEach((x) => cr.classList.toggle('is-playing', x.isIntersecting)), { threshold: 0.3 }).observe(cr);
    }
  }

  /* מסלול 3: פעמוני העדכונים מצלצלים רק כשהאזור נראה */
  const clubSec = $('.club');
  if (clubSec && 'IntersectionObserver' in window) {
    new IntersectionObserver((en) => en.forEach((x) => clubSec.classList.toggle('is-in', x.isIntersecting)), { threshold: 0.25 }).observe(clubSec);
  }

  /* ---------- למטה בעמוד: וילון שנפתח, זרקורים שמתכנסים, עומק בתמונות הבמה ---------- */
  const curtain = $('[data-curtain]');
  const behindSec = curtain && curtain.closest('section');
  const finalSec = $('.final');
  const showImgs = $$('.show img');
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (x) => x * x * (3 - 2 * x);
  // הזרקורים מכוונים בדיוק אל כפתור הסיום, בכל גודל מסך
  const aimBeams = () => {
    if (!finalSec) return;
    const cta = $('.btn', finalSec); if (!cta) return;
    const sr = finalSec.getBoundingClientRect(); const cr = cta.getBoundingClientRect();
    const tx = cr.left + cr.width / 2 - sr.left; const ty = cr.top + cr.height / 2 - sr.top;
    $$('.final-beam', finalSec).forEach((bm) => {
      const a1 = -Math.atan2(tx - (bm.offsetLeft + bm.offsetWidth / 2), ty - bm.offsetTop) * 180 / Math.PI;
      bm.style.setProperty('--a1', a1.toFixed(1) + 'deg');
      bm.style.setProperty('--a0', (a1 + (a1 < 0 ? 58 : -58)).toFixed(1) + 'deg');
    });
  };
  const updateLower = () => {
    const vh = window.innerHeight; const on = motionOn();
    // קודם קוראים את כל המידות, ורק אחר כך כותבים, כדי לא לאלץ חישוב פריסה חוזר
    const bTop = curtain ? behindSec.getBoundingClientRect().top : 0;
    const fTop = finalSec ? finalSec.getBoundingClientRect().top : 0;
    const shows = showImgs.map((img) => img.parentElement.getBoundingClientRect());
    if (curtain) {
      // הווילון נשאר סגור עד שהוא תופס חלק נכבד מהמסך, ונפתח לאט לאורך גלילה ארוכה — עד שהאזור מגיע לראש המסך
      const x = clamp01((vh * 0.72 - bTop) / (vh * 0.72));
      const open = on ? x * x * x * (x * (x * 6 - 15) + 10) : 1;
      curtain.style.setProperty('--open', open.toFixed(4));
      curtain.classList.toggle('is-open', open > 0.995);
    }
    if (finalSec) {
      if (on) finalSec.style.setProperty('--p', ease(clamp01((vh * 0.78 - fTop) / (vh * 0.4))).toFixed(4));
      else finalSec.style.removeProperty('--p');
    }
    showImgs.forEach((img, i) => {
      const r = shows[i];
      if (!on) { img.style.removeProperty('--py'); return; }
      if (r.bottom < -100 || r.top > vh + 100) return;
      img.style.setProperty('--py', (((r.top + r.height / 2) - vh / 2) / vh * -14).toFixed(2) + '%');
    });
  };

  /* ---------- גלילה אחת לכל האפקטים ---------- */
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { updateJourney(); updateStrip(); updateLower(); ticking = false; });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  let rT;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { setupStrip(); updateJourney(); aimBeams(); updateLower(); }, 120); });
  window.addEventListener('load', () => { setupStrip(); updateJourney(); aimBeams(); updateLower(); });
  document.addEventListener('motionchange', () => { setupStrip(); updateJourney(); updateLower(); });
  updateJourney(); aimBeams(); updateLower();

  /* ---------- ספריית השירים: נפתחת בלחיצה, כדי שהדף יישאר קצר וקל ---------- */
  const library = $('#library');
  const libOpenBtn = $('[data-library-open]');
  const setLock = () => document.body.classList.toggle('is-locked',
    header.classList.contains('menu-open') || (library && !library.hidden) || !$('#player').hidden || ($('#acct') && !$('#acct').hidden));
  let libReturn = null;
  let closeLibraryFn = null;
  if (library && libOpenBtn) {
    const songs = $$('.song', library);
    const countEl = $('[data-song-count]', library);
    const emptyEl = $('.songs-empty', library);
    const search = $('#song-search');
    let filter = 'all';
    const norm = (s) => s.toLowerCase().replace(/[֑-ׇ]/g, '').replace(/[׳'’"״.,:·\-–—()]/g, ' ').replace(/\s+/g, ' ').trim();
    const applySongs = () => {
      const q = norm(search.value || '');
      let n = 0;
      songs.forEach((li) => {
        const match = (filter === 'all' || li.dataset.cat === filter) && (!q || norm(li.dataset.title).includes(q));
        li.hidden = !match;
        if (match) n++;
      });
      countEl.textContent = n === 1 && data.music.countOne ? data.music.countOne : fill(data.music.count, { n });
      emptyEl.hidden = n !== 0;
    };
    $$('[data-filter]', library).forEach((b) => b.addEventListener('click', () => {
      filter = b.dataset.filter;
      $$('[data-filter]', library).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      applySongs();
    }));
    search.addEventListener('input', applySongs);
    const openLibrary = () => {
      // התמונות נטענות רק עכשיו, בפתיחה הראשונה
      $$('img[data-src]', library).forEach((i) => { i.src = i.dataset.src; i.removeAttribute('data-src'); });
      libReturn = document.activeElement;
      library.hidden = false; setLock(); applySongs();
      library.scrollTop = 0; $('.library-in', library).scrollTop = 0;
      search.focus({ preventScroll: true });
      pushOverlay('library');
    };
    const closeLibrary = (opts = {}) => {
      if (library.hidden) return;
      library.hidden = true; setLock();
      if (!opts.fromPop) popOverlay('library');
      if (libReturn && document.contains(libReturn)) libReturn.focus();
    };
    closeLibraryFn = closeLibrary;
    libOpenBtn.addEventListener('click', openLibrary);
    $('[data-library-close]', library).addEventListener('click', closeLibrary);
    library.addEventListener('click', (e) => { if (e.target === library) closeLibrary(); });
    library.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('#player').hidden) { e.preventDefault(); closeLibrary(); return; }
      if (e.key !== 'Tab' || !$('#player').hidden) return;
      const f = $$('button:not([hidden]), input, a[href]', library).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
  }

  /* ---------- מסלול 3: חשבון ועדכונים בטופס החוג ---------- */
  const accountBox = form.elements.account;
  const accountTopics = $('[data-account-topics]');
  if (accountBox && accountTopics) {
    accountBox.addEventListener('change', () => { accountTopics.hidden = !accountBox.checked; });
  }

  /* ---------- מסלול 3: מועדון העדכונים ---------- */
  const clubForm = $('#club-form');
  const clubSuccess = $('#club-success');
  if (clubForm && clubSuccess) {
    const C = data.club;
    const cErr = (id, msg, el) => { $('#' + id).textContent = msg; if (el) { if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); } };
    clubForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = clubForm.elements.email; const consent = clubForm.elements.consent;
      const topics = $$('[name="c-topic"]:checked', clubForm).map((x) => x.value);
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
      cErr('ce-email', email.value.trim() ? (emailOk ? '' : T.email) : T.required, email);
      cErr('ce-topics', topics.length ? '' : C.errTopics);
      cErr('ce-consent', consent.checked ? '' : T.consent, consent);
      const firstBad = !emailOk ? email : !topics.length ? $('[name="c-topic"]', clubForm) : !consent.checked ? consent : null;
      if (firstBad) { firstBad.focus(); return; }
      const name = clubForm.elements.name.value.trim();
      if (data.live) { liveClub(name, email, topics); return; }
      addSubscriber({ name, email: email.value.trim(), topics, source: 'club' });
      const topicNames = topics.map((k) => data.topics[k]).join(data.lang === 'he' ? ', ' : ', ');
      const lines = C.emailLines.map((l, i) => `<p${i === 0 ? ' style="font-weight:700"' : ''}>${fill(l, { name: name ? ' ' + escapeHtml(name) : '', topics: escapeHtml(topicNames) })}</p>`).join('');
      clubSuccess.innerHTML = `
        <div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></span>
          <div><h3>${escapeHtml(C.successTitle)}</h3><p>${fill(escapeHtml(C.successText), { email: escapeHtml(email.value.trim()) })}</p></div></div>
        <div class="email-preview"><div class="email-meta"><span><b>${T.emailFrom}</b></span><span>${escapeHtml(C.emailSubject)}</span></div>
          <div class="email-body"><div class="email-brand"><img src="${data.assetBase}img/icon-64.png" alt="" width="34" height="34">${T.emailFrom}</div>${lines}<span class="email-btn">${escapeHtml(data.account.confirm)}</span></div></div>
        <div class="success-actions">${data.adminHref ? `<a class="btn btn-purple" href="${data.adminHref}#subscribers">${escapeHtml(data.lang === 'he' ? 'צפייה בלוח הניהול' : 'View in the admin area')}</a>` : ''}<button type="button" class="btn btn-outline" data-club-again>${escapeHtml(C.again)}</button></div>`;
      clubForm.hidden = true; clubSuccess.hidden = false; clubSuccess.focus({ preventScroll: true });
      $('[data-club-again]', clubSuccess).addEventListener('click', () => {
        clubForm.reset(); ['ce-email', 'ce-topics', 'ce-consent'].forEach((id) => cErr(id, ''));
        $$('[aria-invalid]', clubForm).forEach((x) => x.removeAttribute('aria-invalid'));
        clubSuccess.hidden = true; clubSuccess.innerHTML = ''; clubForm.hidden = false; email.focus();
      });
    });
    // באתר החי: הרשמה אמיתית, עם מייל לאישור הכתובת
    const showClubMessage = (title, text) => {
      clubSuccess.innerHTML = `
        <div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></span>
          <div><h3>${title}</h3><p>${text}</p></div></div>
        <div class="success-actions"><button type="button" class="btn btn-outline" data-club-again>${escapeHtml(C.again)}</button></div>`;
      clubForm.hidden = true; clubSuccess.hidden = false; clubSuccess.focus({ preventScroll: true });
      $('[data-club-again]', clubSuccess).addEventListener('click', () => {
        clubForm.reset(); ['ce-email', 'ce-topics', 'ce-consent'].forEach((id) => cErr(id, ''));
        clubSuccess.hidden = true; clubSuccess.innerHTML = ''; clubForm.hidden = false; clubForm.elements.email.focus();
      });
    };
    async function liveClub(name, email, topics) {
      const btn = $('button[type="submit"]', clubForm);
      busy(btn, true);
      try {
        const r = await postJSON('subscribe', { name, email: email.value.trim(), topics, consent: true, lang: data.lang, t: Date.now() - pageStart, website: clubForm.elements.website.value, test: clubForm.dataset.test === '1' });
        const addr = `<bdi>${escapeHtml(email.value.trim())}</bdi>`;
        const tip = C.contactTip ? `<br><b>${fill(escapeHtml(C.contactTip), { from: `<bdi dir="ltr">${escapeHtml(data.choirEmail.replace(/[\u2066\u2069]/g, ''))}</bdi>` })}</b>` : '';
        if (r.already) showClubMessage(escapeHtml(C.alreadyTitle), `${fill(escapeHtml(C.alreadyText), { email: addr })}${tip}`);
        else showClubMessage(escapeHtml(C.successTitle), `${fill(escapeHtml(C.successText), { email: addr })} ${escapeHtml(T.spamHint)}${tip}`);
      } catch (err) {
        cErr('ce-email', err.status === 429 ? T.tooMany : fill(T.sendError, { email: data.choirEmail }));
      } finally { busy(btn, false); }
    }
    // חזרה מקישור האישור שבמייל
    if (data.live && /[?&]subscribed=1\b/.test(location.search)) {
      showClubMessage(escapeHtml(T.confirmed), '');
      try { history.replaceState(null, '', location.pathname + '#club'); } catch (err) { /* לא קריטי */ }
      setTimeout(() => $('#club').scrollIntoView({ block: 'start' }), 300);
    }
  }

  /* הטיה עדינה של כרטיס השיר מול העכבר */
  if (window.matchMedia('(hover: hover)').matches) {
    $$('.song-btn').forEach((btn) => {
      const cover = $('.song-cover', btn);
      btn.addEventListener('pointermove', (e) => {
        if (!motionOn()) return;
        const r = cover.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
        cover.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
        cover.style.setProperty('--rx', (-y * 8).toFixed(2) + 'deg');
      });
      btn.addEventListener('pointerleave', () => { cover.style.removeProperty('--rx'); cover.style.removeProperty('--ry'); });
    });
  }

  /* ---------- הזמנת המקהלה (הופעה / מקהלולם): טופס קצר בחלון — במקום קישור למייל ---------- */
  const bookDlg = $('#book-dlg');
  if (bookDlg && data.book) {
    const B = data.book; const bf = $('[data-book-form]', bookDlg); const bDone = $('[data-book-done]', bookDlg);
    const bSummary = $('[data-book-summary]', bookDlg); const bBtn = $('[data-book-submit]', bookDlg);
    const bErr = (id, msg, el) => { $('#' + id).textContent = msg; if (el) { if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); } };
    const openBook = (kind) => {
      bf.hidden = false; bDone.hidden = true; bSummary.hidden = true;
      $$('.field-error', bf).forEach((x) => { x.textContent = ''; });
      $$('[aria-invalid]', bf).forEach((x) => x.removeAttribute('aria-invalid'));
      const r = $(`[name="kind"][value="${kind}"]`, bf); if (r) r.checked = true;
      if (typeof bookDlg.showModal === 'function') { if (!bookDlg.open) bookDlg.showModal(); } else bookDlg.setAttribute('open', '');
      setTimeout(() => bf.elements.name.focus(), 30);
    };
    const closeBook = () => { if (bookDlg.open) bookDlg.close(); };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-book]'); if (b) { e.preventDefault(); openBook(b.dataset.book); return; }
      if (e.target.closest('[data-book-close]')) closeBook();
    });
    bookDlg.addEventListener('click', (e) => { if (e.target === bookDlg) closeBook(); }); // לחיצה מחוץ לחלון
    // קישור ישיר (למשל מעמוד יצירת הקשר): ‎#book-show או ‎#book-makhalolam
    const bookFromHash = () => {
      const m = location.hash.match(/^#book-(show|makhalolam)$/); if (!m) return;
      history.replaceState(null, '', location.pathname + location.search);
      openBook(m[1]);
    };
    window.addEventListener('hashchange', bookFromHash); bookFromHash();
    bf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = bf.elements; const v = (k) => f[k].value.trim();
      const errs = {
        name: v('name') ? '' : T.required,
        phone: !v('phone') ? T.required : phoneOk(v('phone')) ? '' : T.phone,
        email: !v('email') || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email')) ? '' : T.email,
        consent: f.consent.checked ? '' : T.required,
      };
      bErr('eb-name', errs.name, f.name); bErr('eb-phone', errs.phone, f.phone); bErr('eb-email', errs.email, f.email); bErr('eb-consent', errs.consent, f.consent);
      const first = errs.name ? f.name : errs.phone ? f.phone : errs.email ? f.email : errs.consent ? f.consent : null;
      if (!$('[name="kind"]:checked', bf)) $('[name="kind"]', bf).checked = true;
      if (first) { first.focus(); return; }
      bSummary.hidden = true;
      const body = { kind: $('[name="kind"]:checked', bf).value, name: v('name'), phone: v('phone'), email: v('email'), when: v('when'), place: v('place'), notes: f.notes.value.trim(),
        consent: true, lang: data.lang, t: Date.now() - pageStart, website: f.website.value, test: bf.dataset.test === '1' };
      bBtn.disabled = true; bBtn.setAttribute('aria-busy', 'true');
      try {
        if (data.endpoint) await postJSON('booking', body); // בהדגמה — בלי שליחה
        bDone.innerHTML = `<div class="success-head"><span class="success-ico"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></span>
          <div><h2>${escapeHtml(B.successTitle)}</h2><p>${fill(escapeHtml(B.successText), { phone: `<bdi>${escapeHtml(body.phone)}</bdi>` })}${body.email ? ' ' + fill(escapeHtml(B.successMail), { email: `<bdi>${escapeHtml(body.email)}</bdi>` }) : ''}</p></div></div>
          <div class="book-actions"><button type="button" class="btn btn-outline" data-book-close>${escapeHtml(B.close)}</button></div>`;
        bf.hidden = true; bDone.hidden = false; bf.reset(); bDone.focus();
      } catch (err) {
        bSummary.hidden = false;
        bSummary.textContent = err.status === 429 ? B.tooMany : fill(B.error, { email: data.choirEmail });
      } finally { bBtn.disabled = false; bBtn.setAttribute('aria-busy', 'false'); }
    });
  }

  /* ---------- נגן במסך מלא ---------- */
  const player = $('#player');
  const frame = $('[data-player-frame]', player);
  const titleEl = $('#player-title');
  const ytLink = $('[data-player-yt]', player);
  const bgImg = $('[data-player-bg]', player);
  const catEl = $('[data-player-cat]', player);
  const durEl = $('[data-player-dur]', player);
  const aboutEl = $('[data-player-about]', player);
  const countEl = $('[data-player-count]', player);
  const toastEl = $('[data-player-toast]', player);
  const queueEl = $('[data-player-queue]', player);
  const upNextBox = $('[data-player-upnext]', player);
  const shortIds = new Set(data.vertical || []);
  let queue = []; let qi = 0; let lastFocus = null;
  const coverFor = (id) => (shortIds.has(id) ? `img/shorts/${id}.webp` : `img/covers/${id}.webp`);
  const assetBase = data.assetBase;
  const thumbs = { ...data.extraThumbs }; // תכנים לרשומים ושירים חדשים: תמונה מהסרטון עצמו
  function load(id) {
    const vertical = shortIds.has(id);
    frame.classList.toggle('is-vertical', vertical);
    frame.innerHTML = '';
    const ifr = document.createElement('iframe');
    ifr.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1&hl=${data.lang}`;
    ifr.title = data.videos[id] || data.player.label;
    ifr.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    ifr.allowFullscreen = true;
    ifr.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.appendChild(ifr);
    titleEl.textContent = data.videos[id] || '';
    ytLink.href = vertical ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
    bgImg.src = thumbs[id] || assetBase + coverFor(id);
    // פרטי השיר: סוג, משך, תיאור קצר ומיקום ברשימה
    const [cat, dur] = (data.meta && data.meta[id]) || ['', ''];
    const P = data.player;
    catEl.textContent = (cat && P.cats[cat]) || '';
    catEl.hidden = !catEl.textContent;
    $('bdi', durEl).textContent = dur;
    durEl.hidden = !dur;
    aboutEl.textContent = (cat && P.about[cat]) || '';
    const multi = queue.length > 1;
    $('[data-player-prev]', player).hidden = !multi;
    $('[data-player-next]', player).hidden = !multi;
    countEl.textContent = multi ? fill(P.count, { i: qi + 1, n: queue.length }) : '';
    toastEl.textContent = '';
    renderQueue();
    // קישור ישיר לשיר, כדי שאפשר לשלוח אותו הלאה
    try { history.replaceState(history.state, '', '#play=' + id); } catch (e) { /* לא קריטי */ }
  }
  function renderQueue() {
    const next = [];
    for (let k = 1; k < queue.length && next.length < 3; k++) next.push((qi + k) % queue.length);
    upNextBox.hidden = !next.length;
    queueEl.innerHTML = next.map((idx) => {
      const id = queue[idx]; const m = (data.meta && data.meta[id]) || ['', ''];
      const meta = [m[0] && data.player.cats[m[0]], m[1]].filter(Boolean).map(escapeHtml).join(' · ');
      return `<li><button type="button" class="q-item" data-q="${idx}"><span class="q-thumb"><img src="${thumbs[id] || `${assetBase}img/covers/${encodeURIComponent(id)}-s.webp`}" alt="" width="160" height="90" loading="lazy" decoding="async"></span><span class="q-copy"><span class="q-title">${escapeHtml(data.videos[id] || '')}</span><span class="q-meta">${meta}</span></span></button></li>`;
    }).join('');
  }
  let deepOpened = false;
  function openPlayer(id, trigger) {
    // ״הבא בתור״ מגיע מאותו מקום שממנו לחצו: הספרייה, רצועת הערוץ או רשימת השירים בדף.
    // מקישור ישיר (למשל מעמוד השירים) — כל השירים, כדי שהמונה והסדר יהיו נכונים
    const scope = (trigger && (trigger.closest('#library') || trigger.closest('.channel-strip') || trigger.closest('[data-members-grid]'))) || (!trigger && $('#library')) || $('.music') || document;
    const plain = scope.classList && (scope.classList.contains('channel-strip') || scope.hasAttribute('data-members-grid'));
    const list = $$(plain ? '[data-play]' : '.song:not([hidden]) [data-play]', scope).map((b) => b.dataset.play);
    queue = list.includes(id) ? list : [id].concat(list.filter((x) => x !== id));
    qi = queue.indexOf(id);
    lastFocus = trigger || document.activeElement;
    deepOpened = !trigger;
    if (trigger) pushOverlay('player', '#play=' + id);
    player.hidden = false;
    setLock();
    load(id);
    $('.player-close', player).focus();
  }
  function closePlayer(opts = {}) {
    if (player.hidden) return;
    player.hidden = true;
    frame.innerHTML = '';
    setLock();
    if (deepOpened) {
      deepOpened = false;
      // הגיעו מעמוד השירים — חוזרים אליו, לאותו מקום ברשימה
      try {
        const ref = document.referrer ? new URL(document.referrer) : null;
        if (!opts.keepHistory && ref && ref.origin === location.origin && /\/songs\/$/.test(ref.pathname)) { history.back(); return; }
      } catch (e) { /* לא קריטי */ }
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* לא קריטי */ }
    } else if (!opts.fromPop && !opts.keepHistory) popOverlay('player');
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  const step = (d) => { qi = (qi + d + queue.length) % queue.length; load(queue[qi]); };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-play]');
    if (t) { e.preventDefault(); openPlayer(t.dataset.play, t); return; }
    const q = e.target.closest('[data-q]');
    if (q) { qi = Number(q.dataset.q); load(queue[qi]); $('.player-close', player).focus(); return; }
    if (e.target.closest('[data-player-join]')) {
      // ״מצאו חוג״ מתוך הנגן: סוגרים ועוברים לאזור החוגים, בלי ״חזרה״ שיבטל את המעבר
      e.preventDefault();
      closePlayer({ keepHistory: true });
      try { history.replaceState(null, '', '#join'); } catch (err) { /* לא קריטי */ }
      $('#join').scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
      return;
    }
    if (e.target.closest('[data-player-close]')) closePlayer();
  });
  $('[data-player-prev]', player).addEventListener('click', () => step(-1));
  $('[data-player-next]', player).addEventListener('click', () => step(1));
  $('[data-player-share]', player).addEventListener('click', async () => {
    const id = queue[qi]; const title = data.videos[id] || '';
    // באתר החי: הכתובת הראשית (pirchei-shomayim.com) — גם מי שגולש בכתובת הישנה משתף את החדשה
    const url = (data.shareOrigin || location.origin) + location.pathname + '#play=' + id;
    if (navigator.share) {
      try { await navigator.share({ title, text: fill(data.player.shareText, { title }), url }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toastEl.textContent = data.player.copied; } catch (err) { toastEl.textContent = url; }
  });
  // פתיחה ישירה מקישור ששיתפו: ‎#play=מזהה
  const deep = /^#play=([\w-]{11})$/.exec(location.hash);
  if (deep && !data.videos[deep[1]]) {
    // שיר חדש מהדיוור במייל: ‎?song=שם השיר — נפתח בנגן גם לפני שנוסף לרשימת השירים באתר
    const fresh = new URLSearchParams(location.search).get('song');
    if (fresh) {
      data.videos[deep[1]] = fresh.slice(0, 120); data.meta[deep[1]] = ['fresh', ''];
      data.player.cats.fresh = (data.member && data.member.newSong) || '';
      thumbs[deep[1]] = `https://i.ytimg.com/vi/${deep[1]}/hqdefault.jpg`;
    }
  }
  if (deep && data.videos[deep[1]]) openPlayer(deep[1], null);
  /* נייד: כפתור הרשמה קבוע בתחתית — רק אחרי הפתיחה, ורק כשאין על המסך את אזור החוגים או כפתור טורקיז אחר */
  const sticky = $('[data-sticky-cta]');
  if (sticky && 'IntersectionObserver' in window) {
    const seen = new Set();
    const heroEl = $('.hero');
    const updateSticky = () => {
      const past = window.scrollY > (heroEl ? heroEl.offsetHeight * 0.75 : 500);
      // בזמן הקלדה בשדה כלשהו (המקלדת פתוחה) הכפתור לא מכסה את הטופס
      const typing = document.activeElement && document.activeElement.matches('input, select, textarea');
      sticky.classList.toggle('is-on', past && seen.size === 0 && !typing);
    };
    document.addEventListener('focusin', updateSticky);
    document.addEventListener('focusout', () => setTimeout(updateSticky, 50));
    const sio = new IntersectionObserver((entries) => {
      entries.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target)));
      updateSticky();
    });
    $$('.btn-mint').filter((b) => b !== sticky && !b.closest('.main-nav') && !b.classList.contains('header-cta') && !b.closest('.player')).forEach((b) => sio.observe(b));
    // גם כשטופס העדכונים על המסך — כדי לא לכסות את כפתור השליחה שלו
    ['#join', '.club-card'].forEach((s) => { const el = $(s); if (el) sio.observe(el); });
    window.addEventListener('scroll', updateSticky, { passive: true });
    updateSticky();
  }


  /* ---------- כניסה לאתר (רק באתר החי): קישור כניסה במייל, בלי סיסמה ---------- */
  let acctApi = null;
  const acct = $('#acct');
  if (data.live && acct && data.member) {
    const MT = data.member;
    const api = async (path, body) => {
      const res = await fetch(data.endpoint + path, body === undefined
        ? { credentials: 'same-origin', cache: 'no-store' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
      let json = null;
      try { json = await res.json(); } catch (err) { json = null; }
      if (!res.ok || !json) { const er = new Error('api'); er.status = res.status; throw er; }
      return json;
    };
    const toastBox = $('[data-site-toast]');
    let toastT;
    const siteToast = (msg) => { toastBox.textContent = msg; toastBox.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastBox.hidden = true; }, 5000); };
    const hasHint = () => /(?:^|;\s*)ps_m=1/.test(document.cookie);
    const clearHint = () => { document.cookie = 'ps_m=; Max-Age=0; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); };
    let me = { logged: false };
    let acctTo = ''; let acctReturn = null;
    const titleEl2 = $('[data-acct-title]', acct); const leadEl = $('[data-acct-lead]', acct);
    const views = $$('[data-acct-view]', acct);
    // כניסה עם Google: הכפתור מופיע רק בתצוגת הכניסה, ורק אם הוגדר באתר
    const gBox = $('[data-acct-google]', acct); const gBtn = $('[data-google-btn]', acct);
    let gState = ''; // '' | 'loading' | 'ready' | 'off'
    const showView = (v) => {
      views.forEach((x) => { x.hidden = x.dataset.acctView !== v; });
      if (gBox) gBox.hidden = v !== 'login' || gState !== 'ready';
    };
    const acctForm = $('#acct-form'); const acctEmail = $('#acct-email'); const acctErr = $('#acct-err');
    const setErr = (msg) => { acctErr.textContent = msg; if (msg) acctEmail.setAttribute('aria-invalid', 'true'); else acctEmail.removeAttribute('aria-invalid'); };
    const loginView = (lead) => {
      titleEl2.textContent = MT.title; leadEl.textContent = lead || (gState === 'ready' ? MT.leadGoogle : MT.lead); leadEl.hidden = false;
      setErr(''); showView('login');
    };
    async function onGoogle(resp) {
      setErr('');
      try {
        const res = await api('google', { credential: resp && resp.credential, to: acctTo });
        me = res; updateHeader(); refreshMembers();
        if (res.manager && res.manage && res.to !== 'behind') { location.href = res.manage; return; }
        closeAcct(); siteToast(MT.welcome);
        const sec = $('#behind');
        if (res.to === 'behind' && sec) sec.scrollIntoView({ block: 'start' });
      } catch (err) { setErr(err.status === 429 ? T.tooMany : MT.googleError); }
    }
    // הספרייה של גוגל נטענת רק כשפותחים את חלון הכניסה — כדי שהאתר יישאר מהיר
    async function setupGoogle() {
      if (gState || !gBox) return;
      gState = 'loading';
      try {
        const cfg = await api('auth-config');
        if (!cfg.google) { gState = 'off'; return; }
        await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = `https://accounts.google.com/gsi/client?hl=${data.lang}`; sc.async = true; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
        window.google.accounts.id.initialize({ client_id: cfg.google, callback: onGoogle, ux_mode: 'popup', auto_select: false, context: 'signin', itp_support: true });
        const w = Math.max(220, Math.min(360, ($('.acct-box', acct).clientWidth || 360) - 64));
        window.google.accounts.id.renderButton(gBtn, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width: w, locale: data.lang });
        gState = 'ready';
        const loginOpen = !acct.hidden && !$('[data-acct-view="login"]', acct).hidden;
        if (loginOpen) { gBox.hidden = false; if (leadEl.textContent === MT.lead) leadEl.textContent = MT.leadGoogle; }
      } catch (e) { gState = 'off'; }
    }
    const meView = () => {
      titleEl2.textContent = fill(MT.hello, { name: me.name || '' });
      leadEl.textContent = fill(MT.signedAs, { email: me.email || '' }); leadEl.hidden = false;
      $('[data-acct-manage]', acct).hidden = !me.manager;
      $('[data-acct-test]', acct).hidden = !me.manager;
      showView('me');
    };
    const updateHeader = () => {
      // מנהל מחובר: כפתור ״ניהול״ גלוי בכותרת, ו״אזור הניהול״ בתפריט הנייד
      $$('[data-manage-link], [data-manage-li]').forEach((el) => { el.hidden = !(me.logged && me.manager); });
      $$('[data-acct]').forEach((b) => {
        if (b.classList.contains('acct-btn')) {
          b.classList.toggle('is-in', !!me.logged);
          b.classList.toggle('is-manager', !!(me.logged && me.manager));
          $('.acct-initial', b).textContent = me.logged ? (me.name || me.email || '?').trim().charAt(0).toUpperCase() : '';
          const lbl = me.logged ? `${MT.account} · ${me.name || me.email}` : MT.loginAria;
          b.setAttribute('aria-label', lbl); b.title = me.logged ? (me.name || me.email) : MT.login;
        } else if (b.classList.contains('acct-text')) {
          $('.acct-label', b).textContent = me.logged ? (me.name || MT.account) : MT.login;
        }
      });
    };
    const isOpen = () => !acct.hidden;
    const openAcct = (opts = {}) => {
      acctTo = opts.to || '';
      if (opts.view) { /* התצוגה כבר הוכנה (למשל: אישור הסרה מהרשימה) */ } else if (me.logged) meView(); else { loginView(opts.lead); setupGoogle(); }
      acctReturn = opts.trigger || document.activeElement;
      if (header.classList.contains('menu-open')) setMenu(false, { keepHistory: true });
      acct.hidden = false; setLock();
      pushOverlay('acct');
      setTimeout(() => { const f = opts.view ? $(`[data-acct-view="${opts.view}"] .btn`, acct) : me.logged ? $('.acct-actions .btn:not([hidden])', acct) : acctEmail; if (f) f.focus(); }, 40);
    };
    const closeAcct = (opts = {}) => {
      if (acct.hidden) return;
      acct.hidden = true; setLock();
      if (!opts.fromPop && !opts.keepHistory) popOverlay('acct');
      if (acctReturn && document.contains(acctReturn) && acctReturn.offsetParent !== null) acctReturn.focus();
    };
    acctApi = { isOpen, close: closeAcct };
    document.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-acct]');
      if (opener) {
        e.preventDefault();
        const to = opener.closest('#behind') ? 'behind' : '';
        // בכתובת הישנה (פרחישמים.com) הכניסה לא עובדת — עוברים לכתובת הראשית, והחלון נפתח שם
        const oldHost = /(^|\.)xn--cebeaqd7a2ak\.com$/.test(location.hostname);
        if (oldHost && data.shareOrigin && !me.logged) { location.href = `${data.shareOrigin}${location.pathname}?signin=1${to ? '&to=' + to : ''}`; return; }
        openAcct({ trigger: opener, to }); return;
      }
      if (e.target.closest('[data-acct-close]')) closeAcct();
    });
    acct.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeAcct(); return; }
      if (e.key !== 'Tab') return;
      const f = $$('button:not([hidden]), a[href]:not([hidden]), input:not([tabindex="-1"])', acct).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    acctForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = acctEmail.value.trim();
      if (!email) { setErr(T.required); acctEmail.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setErr(T.email); acctEmail.focus(); return; }
      setErr('');
      const btn = $('button[type="submit"]', acctForm);
      busy(btn, true);
      try {
        await api('login', { email, lang: data.lang, to: acctTo, t: Date.now() - pageStart, website: acctForm.elements.website.value });
        titleEl2.textContent = MT.sentTitle; leadEl.hidden = true;
        $('[data-acct-sent]', acct).innerHTML = fill(escapeHtml(MT.sentText), { email: `<bdi>${escapeHtml(email)}</bdi>` });
        showView('sent');
        $('[data-acct-again]', acct).focus();
      } catch (err) {
        setErr(err.status === 429 ? T.tooMany : err.status === 400 ? T.email : MT.error);
      } finally { busy(btn, false); }
    });
    $('[data-acct-again]', acct).addEventListener('click', () => { loginView(); acctEmail.select(); acctEmail.focus(); });
    $('[data-acct-behind]', acct).addEventListener('click', (e) => {
      e.preventDefault(); closeAcct({ keepHistory: true });
      try { history.replaceState(null, '', '#behind'); } catch (err) { /* לא קריטי */ }
      const b = $('#behind'); if (b) b.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
    });
    $('[data-acct-logout]', acct).addEventListener('click', async (e) => {
      const btn = e.currentTarget; busy(btn, true);
      try { await api('logout', {}); } catch (err) { /* יוצאים בכל מקרה מהתצוגה */ }
      busy(btn, false);
      me = { logged: false }; clearHint(); updateHeader(); closeAcct(); siteToast(MT.loggedOut);
      refreshMembers();
    });

    /* תכנים מאחורי הקלעים: נטענים רק כשמתקרבים לאזור — כדי לא לפנות לשרת סתם */
    const mCard = $('[data-members-card]'); const mGrid = $('[data-members-grid]');
    const mTitle = $('[data-members-title]'); const mText = $('[data-members-text]'); const mJoin = $('[data-members-join]');
    const mOrig = mTitle ? [mTitle.textContent, mText.textContent] : null;
    let membersWanted = false;
    const icon = (id) => `<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;
    const fmtDay = (iso) => { try { return new Intl.DateTimeFormat(data.lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)); } catch (e) { return ''; } };
    const memberCard = (it) => {
      const en = data.lang === 'en';
      const title = (en && it.title_en) || it.title || '';
      const text = (en && it.text_en) || it.text || '';
      const vid = /^[\w-]{11}$/.test(it.video || '') ? it.video : '';
      if (vid) {
        data.videos[vid] = title; data.meta[vid] = ['behind', ''];
        thumbs[vid] = `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
        if (it.vertical) shortIds.add(vid);
      }
      const media = vid
        ? `<img src="${thumbs[vid]}" alt="" width="320" height="180" loading="lazy" decoding="async"><span class="excl-tag">${escapeHtml(MT.only)}</span><button type="button" data-play="${vid}" aria-label="${escapeHtml(MT.watch + ': ' + title)}">${icon('play')}</button>`
        : `${icon('star')}<span class="excl-tag">${escapeHtml(MT.only)}</span>`;
      return `<li class="excl-card member-card${vid ? '' : ' is-note'}${it.vertical ? ' is-vertical' : ''}">
        <div class="excl-media">${media}</div>
        <div class="excl-body"><p class="excl-type">${icon(vid ? 'play' : 'star')}${escapeHtml(vid ? MT.video : MT.note)}</p>
          <h3>${escapeHtml(title)}</h3>${text ? `<p class="member-text">${escapeHtml(text)}</p>` : ''}<p class="excl-date">${escapeHtml(fmtDay(it.date))}</p></div></li>`;
    };
    const renderMembers = (res) => {
      if (!mCard) return;
      data.player.cats.behind = MT.only;
      if (res.member && res.items && res.items.length) {
        mGrid.innerHTML = res.items.map(memberCard).join('');
        // סרטון שהוסר או הוסתר ביוטיוב — בלי סמל ״תמונה שבורה״
        $$('img', mGrid).forEach((img) => img.addEventListener('error', () => { img.hidden = true; }, { once: true }));
        mGrid.hidden = false; mCard.hidden = true;
        return;
      }
      mGrid.hidden = true; mGrid.innerHTML = ''; mCard.hidden = false;
      if (res.member) { mTitle.textContent = MT.soonTitle; mText.textContent = MT.soonText; mJoin.hidden = true; }
      else if (res.count > 0) { mTitle.textContent = MT.lockedTitle; mText.textContent = res.count === 1 ? MT.lockedOne : fill(MT.lockedText, { n: res.count }); mJoin.hidden = false; }
      else { mTitle.textContent = mOrig[0]; mText.textContent = mOrig[1]; mJoin.hidden = true; }
    };
    const refreshMembers = async () => {
      if (!membersWanted) return;
      try { renderMembers(await api('members')); } catch (err) { /* נשאר הכרטיס הרגיל */ }
    };
    const behindSec = $('#behind');
    if (behindSec && mCard) {
      if ('IntersectionObserver' in window) {
        const mio = new IntersectionObserver((en) => {
          if (en.some((x) => x.isIntersecting)) { mio.disconnect(); membersWanted = true; refreshMembers(); }
        }, { rootMargin: '700px 0px' });
        mio.observe(behindSec);
      } else { membersWanted = true; refreshMembers(); }
    }

    /* חזרה מקישור הכניסה שבמייל: ‎?login=… */
    const params = new URLSearchParams(location.search);
    if (params.get('signin') === '1') { // הגיעו מהכתובת הישנה כדי להיכנס — פותחים את חלון הכניסה
      const to = params.get('to') === 'behind' ? 'behind' : '';
      history.replaceState(null, '', location.pathname + location.hash);
      setTimeout(() => openAcct({ to }), 300);
    }
    const token = params.get('login');
    if (token) {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (err) { /* לא קריטי */ }
      const wantedTo = params.get('to') === 'manage' ? 'manage' : '';
      api('verify', { token }).then((res) => {
        me = res; updateHeader(); refreshMembers();
        // מנהל נכנס — ישר לאזור הניהול, אלא אם ביקש לראות את התכנים מאחורי הקלעים
        if (res.manager && res.manage && res.to !== 'behind') { location.href = res.manage; return; }
        siteToast(MT.welcome);
        if (res.to === 'behind' && behindSec) setTimeout(() => behindSec.scrollIntoView({ block: 'start' }), 250);
      }).catch(() => { openAcct({ lead: MT.expired, to: wantedTo }); });
    }
    const unsub = /^(\d+)\.([A-Za-z0-9]{20,})$/.exec(params.get('unsub') || '');
    if (unsub) {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (err) { /* לא קריטי */ }
      titleEl2.textContent = MT.unsubTitle; leadEl.textContent = MT.unsubLead; leadEl.hidden = false; showView('unsub');
      openAcct({ view: 'unsub' });
      $('[data-unsub-yes]', acct).addEventListener('click', async (e) => {
        const btn = e.currentTarget; busy(btn, true);
        try {
          await api('unsubscribe', { id: Number(unsub[1]), t: unsub[2] });
          titleEl2.textContent = MT.unsubDone; leadEl.textContent = MT.unsubDoneLead;
        } catch (err) { titleEl2.textContent = MT.unsubTitle; leadEl.textContent = MT.unsubFail; }
        busy(btn, false); showView('done'); $('.acct-close', acct).focus();
      }, { once: true });
    }
    if (token) { /* כבר טופל למעלה */ } else if (hasHint()) {
      api('me').then((res) => {
        me = res && res.logged ? res : { logged: false };
        if (!me.logged) clearHint();
        updateHeader(); refreshMembers();
      }).catch(() => { /* נשאר כאורח */ });
    }
  }

  /* ---------- כלים לעוזרי בינה מלאכותית בדפדפן (WebMCP) — רק בדפדפן שתומך בזה ---------- */
  // קריאה ועזרה בניווט בלבד: השליחה עצמה של הטופס נשארת בידי ההורה
  const mc = navigator.modelContext;
  if (data.live && mc && (typeof mc.registerTool === 'function' || typeof mc.provideContext === 'function')) {
    const asText = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
    const homePath = data.lang === 'he' ? '/' : '/en/';
    const lc = (x) => String(x || '').toLowerCase();
    const agentTools = [
      {
        name: 'list_classes',
        description: 'Choir classes for boys aged 7–13 (Jerusalem and Beit Shemesh) with the link to leave details.',
        inputSchema: { type: 'object', properties: { city: { type: 'string', description: 'Jerusalem / Beit Shemesh, or in Hebrew' } } },
        execute: async ({ city } = {}) => asText(data.branches
          .filter((b) => !city || lc(data.cities[b.city]).includes(lc(city)) || lc(b.city).includes(lc(city).replace(/\s+/g, '-')))
          .map((b) => ({ id: b.id, city: data.cities[b.city], name: b.name, registration: b.reg, ages: '7–13', join: `${location.origin}${homePath}?branch=${b.id}#join-form-area` }))),
      },
      {
        name: 'search_songs',
        description: 'Search the choir’s songs and music videos; each result has a link that plays it on the site.',
        inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 60 } } },
        execute: async ({ query = '', limit = 20 } = {}) => asText(Object.entries(data.videos)
          .filter(([, title]) => !query || lc(title).includes(lc(query)))
          .slice(0, Math.max(1, Math.min(60, Number(limit) || 20)))
          .map(([id, title]) => ({ id, title, play: `${location.origin}${homePath}#play=${id}` }))),
      },
      {
        name: 'play_song',
        description: 'Open one of the choir’s songs in the site’s player (use an id from search_songs).',
        inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        execute: async ({ id } = {}) => {
          if (!data.videos[id]) return asText({ ok: false, error: 'unknown song id' });
          openPlayer(id, null);
          return asText({ ok: true, title: data.videos[id] });
        },
      },
      {
        name: 'choose_class',
        description: 'Pick a class (and optionally the boy’s age) in the join form and scroll to it. The parent fills in the details and presses send.',
        inputSchema: { type: 'object', properties: { branch: { type: 'string', enum: data.branches.map((b) => b.id) }, age: { type: 'integer', minimum: 5, maximum: 16 } }, required: ['branch'] },
        execute: async ({ branch, age } = {}) => {
          const chip = $(`[data-choose="${branch}"]`);
          if (!chip) return asText({ ok: false, error: 'unknown class' });
          if (age) { const a = $(`.fit-age[data-age="${Number(age)}"]`); if (a) a.click(); }
          chip.click();
          return asText({ ok: true, next: 'The form is open on the page; the parent fills in name, phone and email, and presses send.' });
        },
      },
    ];
    try {
      if (typeof mc.registerTool === 'function') agentTools.forEach((tool) => mc.registerTool(tool));
      else mc.provideContext({ tools: agentTools });
    } catch (e) { /* לא קריטי */ }
  }

  // ״חזרה״ בטלפון: סוגר את השכבה העליונה שפתוחה
  window.addEventListener('popstate', () => {
    if (selfPop) { selfPop--; return; }
    if (acctApi && acctApi.isOpen()) { acctApi.close({ fromPop: true }); return; }
    if (!player.hidden) { closePlayer({ fromPop: true }); return; }
    if (library && !library.hidden && closeLibraryFn) { closeLibraryFn({ fromPop: true }); return; }
    if (header.classList.contains('menu-open')) setMenu(false, { fromPop: true });
  });
  player.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePlayer(); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && queue.length > 1 && !e.target.closest('input, textarea')) {
      e.preventDefault();
      const forward = (e.key === 'ArrowLeft') === (doc.dir === 'rtl');
      step(forward ? 1 : -1);
      return;
    }
    if (e.key !== 'Tab') return;
    const f = $$('button:not([hidden]), a[href], iframe', player).filter((el) => el.offsetParent !== null || el.tagName === 'IFRAME');
    if (!f.length) return;
    const first = f[0]; const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
})();
