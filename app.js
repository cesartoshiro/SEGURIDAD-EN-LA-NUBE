/* =========================================================
   Cloud Security Command Center — motor del libro interactivo
   Módulos: siglas/glosario · TOC y progreso · audio (Web Audio)
   · narración (Web Speech) · Mermaid/Chart.js · simulaciones · quizzes
   ========================================================= */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('csb_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('csb_' + k, JSON.stringify(v)); } catch {} }
};

/* ---------------------------------------------------------
   1. Efectos de sonido (Web Audio API) con botón de silencio
   --------------------------------------------------------- */
const Snd = {
  ctx: null, muted: store.get('muted', false),
  init() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(f, d, type = 'sine', vol = .05, t0 = 0) {
    const c = this.ctx, t = c.currentTime + t0;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + .01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + .02);
  },
  play(name) {
    if (this.muted) return; this.init(); if (!this.ctx) return;
    const P = {
      click: [[620, .05, 'triangle']], toggle: [[440, .04, 'square', .025]],
      ok: [[523, .09], [784, .16]], bad: [[170, .2, 'sawtooth', .04]],
      alert: [[300, .1, 'square', .03], [220, .18, 'square', .03]],
      done: [[523, .1], [659, .1], [784, .1], [1047, .3]]
    }[name] || [];
    let t = 0; P.forEach(([f, d, ty, v]) => { this.tone(f, d, ty || 'sine', v || .05, t); t += d * .8; });
  },
  toggle() {
    this.muted = !this.muted; store.set('muted', this.muted); this.paint();
    if (!this.muted) this.play('ok');
  },
  paint() {
    const b = $('#btnMute'); if (!b) return;
    b.classList.toggle('off', this.muted);
    b.innerHTML = this.muted ? '<i class="bi bi-volume-mute-fill"></i><span class="d-none d-md-inline"> Sonido off</span>' : '<i class="bi bi-volume-up-fill"></i><span class="d-none d-md-inline"> Sonido on</span>';
  }
};

/* ---------------------------------------------------------
   2. Siglas: [[SIGLA|English|Español]] → formato obligatorio
      SIGLA – Nombre completo en inglés – Traducción al español
   --------------------------------------------------------- */
const GLOSS = {};
function expandAcronyms() {
  const book = $('#book'); if (!book) return;
  const un = s => s.replace(/&amp;/g, '&').trim();
  book.innerHTML = book.innerHTML.replace(/\[\[([^|\]]+)\|([^|\]]+)\|([^\]]+)\]\]/g, (m, a, en, es) => {
    a = un(a); en = un(en); es = un(es);
    if (!GLOSS[a]) GLOSS[a] = { en, es };
    return `<span class="sg"><b>${esc(a)}</b> – ${esc(en)} – <i>${esc(es)}</i></span>`;
  });
  // Apariciones posteriores: <abbr> con tooltip
  const keys = Object.keys(GLOSS).sort((x, y) => y.length - x.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!keys.length) return;
  const re = new RegExp('(?<![\\w-])(' + keys.join('|') + ')(?![\\w-])', 'g');
  const skip = 'script,style,.sg,abbr,code,pre,a,svg,h2,h3,h4,h5,button,.mermaid,.audio-player,th,.toc-sub,textarea,input,select,option,template,canvas';
  $$('.chapter-body').forEach(root => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.parentElement && !n.parentElement.closest(skip) && re.test(n.nodeValue) && !(re.lastIndex = 0)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    });
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach(n => {
      const frag = document.createDocumentFragment(); let last = 0; const s = n.nodeValue; re.lastIndex = 0; let m;
      while ((m = re.exec(s))) {
        frag.append(s.slice(last, m.index));
        const g = GLOSS[m[1]], ab = document.createElement('abbr');
        ab.className = 'ab'; ab.title = `${m[1]} – ${g.en} – ${g.es}`; ab.textContent = m[1]; frag.append(ab); last = m.index + m[1].length;
      }
      frag.append(s.slice(last)); n.replaceWith(frag);
    });
  });
}
function buildGlossary() {
  const list = $('#glossList'); if (!list) return;
  const rows = Object.entries(GLOSS).sort((a, b) => a[0].localeCompare(b[0]));
  list.innerHTML = rows.map(([k, v]) => `<div class="gl-item mb-3" data-k="${esc((k + ' ' + v.en + ' ' + v.es).toLowerCase())}"><div class="fw-bold" style="color:var(--cyan);font-family:var(--f-mono)">${k}</div><div>${esc(v.en)}</div><div class="text-secondary">${esc(v.es)}</div></div>`).join('') || '<p>Sin entradas.</p>';
  $('#glossSearch')?.addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    $$('.gl-item', list).forEach(i => i.style.display = i.dataset.k.includes(q) ? '' : 'none');
  });
  const c = $('#glossCount'); if (c) c.textContent = rows.length;
}

/* ---------------------------------------------------------
   3. TOC, progreso de lectura y scroll-spy
   --------------------------------------------------------- */
const chapters = () => $$('.chapter');
let readSet = store.get('read', {}), doneCh = store.get('done', {});
function buildTOC() {
  const toc = $('#toc');
  toc.innerHTML = chapters().map(ch => {
    const locked = ch.classList.contains('locked');
    const n = ch.dataset.n, title = ch.dataset.title;
    const subs = $$('.topic', ch).map(t => `<a href="#${t.id}" data-t="${t.id}">${esc(t.dataset.title || $('h3', t).textContent.replace(/^\s*[\d.]+\s*/, ''))}</a>`).join('');
    return `<div class="toc-ch ${locked ? 'locked' : ''}" data-ch="${ch.id}"><a href="#${ch.id}"><span class="n">${n}</span><span>${esc(title)}</span><span class="pct">${locked ? '🔒' : ($$('.topic', ch).length ? '0%' : '')}</span></a><div class="toc-sub">${subs}</div></div>`;
  }).join('');
  toc.addEventListener('click', e => { if (e.target.closest('a')) { $('#sidebar').classList.remove('open'); Snd.play('click'); } });
}
function paintProgress() {
  let tot = 0, rd = 0;
  chapters().forEach(ch => {
    if (ch.classList.contains('locked')) return;
    const ts = $$('.topic', ch), r = ts.filter(t => readSet[t.id]).length;
    tot += ts.length; rd += r;
    const el = $(`.toc-ch[data-ch="${ch.id}"]`); if (!el) return;
    const pct = ts.length ? Math.round(r / ts.length * 100) : 0;
    $('.pct', el).textContent = pct + '%';
    el.classList.toggle('done', pct === 100);
    $$('.toc-sub a', el).forEach(a => a.classList.toggle('read', !!readSet[a.dataset.t]));
    if (pct === 100 && !doneCh[ch.id]) {
      doneCh[ch.id] = 1; store.set('done', doneCh); Snd.play('done'); toast(`<i class="bi bi-trophy-fill text-warning"></i> Capítulo completado: <b>${esc(ch.dataset.title)}</b>`);
    }
  });
  const p = tot ? Math.round(rd / tot * 100) : 0;
  $('#globalPct').textContent = p + '%'; $('#globalBar').style.width = p + '%';
}
function toast(html) {
  const box = $('#toasts'); const t = document.createElement('div');
  t.className = 'toast show align-items-center mb-2'; t.innerHTML = `<div class="d-flex"><div class="toast-body">${html}</div></div>`;
  box.append(t); setTimeout(() => t.remove(), 4500);
}
let ticking = false;
function onScroll() {
  if (ticking) return; ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const h = document.documentElement, max = h.scrollHeight - innerHeight;
    $('#readProgress i').style.width = (max > 0 ? scrollY / max * 100 : 0) + '%';
    let actCh = null, actT = null;
    chapters().forEach(ch => { const r = ch.getBoundingClientRect(); if (r.top <= 140 && r.bottom > 140) actCh = ch; });
    $$('.toc-ch').forEach(e => e.classList.toggle('active', !!actCh && e.dataset.ch === actCh.id));
    let changed = false;
    if (actCh) {
      $$('.topic', actCh).forEach(t => {
        const r = t.getBoundingClientRect();
        if (r.top <= 160 && r.bottom > 160) actT = t;
        if (r.bottom < innerHeight * .92 && r.top < innerHeight && !readSet[t.id] && !actCh.classList.contains('locked')) { readSet[t.id] = 1; changed = true; }
      });
      $$('.toc-sub a').forEach(a => a.classList.toggle('cur', !!actT && a.dataset.t === actT.id));
    }
    if (changed) { store.set('read', readSet); paintProgress(); }
    $('#crumb').innerHTML = actCh ? `<b>Cap. ${actCh.dataset.n}</b> · ${esc(actCh.dataset.title)}${actT ? ' › ' + esc(actT.dataset.title || '') : ''}` : '<b>Seguridad en la Nube</b> · Libro interactivo';
  });
}

/* ---------------------------------------------------------
   4. Narración (Web Speech API · speechSynthesis · español)
   --------------------------------------------------------- */
const TTS = { players: [], active: null, voices: [] };
function loadVoices() {
  TTS.voices = (speechSynthesis.getVoices() || []).filter(v => /^es/i.test(v.lang));
  TTS.players.forEach(p => p.fillVoices());
}
function chunk(text, max = 200) {
  const out = []; const parts = text.match(/[^.!?;:]+[.!?;:]?\s*/g) || [text];
  let cur = '';
  parts.forEach(s => { if ((cur + s).length > max && cur) { out.push(cur.trim()); cur = ''; } cur += s; });
  if (cur.trim()) out.push(cur.trim());
  return out.flatMap(c => c.length > max * 1.5 ? c.match(new RegExp('.{1,' + max + '}(\\s|$)', 'g')) : [c]);
}
function makePlayer(ch) {
  const slot = $('.audio-slot', ch); if (!slot || !('speechSynthesis' in window)) { if (slot) slot.innerHTML = '<small class="text-secondary">Narración no disponible en este navegador.</small>'; return; }
  slot.innerHTML = `<div class="audio-player"><span class="lbl"><span class="eq"><i></i><i></i><i></i><i></i></span> Audiolibro</span>
   <button class="tb-btn" data-a="prev" title="Bloque anterior"><i class="bi bi-skip-backward-fill"></i></button>
   <button class="tb-btn" data-a="play" title="Reproducir / pausar"><i class="bi bi-play-fill"></i> <span>Escuchar</span></button>
   <button class="tb-btn" data-a="next" title="Siguiente bloque"><i class="bi bi-skip-forward-fill"></i></button>
   <button class="tb-btn" data-a="stop" title="Detener"><i class="bi bi-stop-fill"></i></button>
   <div class="prog"><i></i></div>
   <select class="form-select form-select-sm" data-a="voice" aria-label="Voz"></select>
   <select class="form-select form-select-sm" data-a="rate" style="max-width:84px" aria-label="Velocidad"><option>0.8</option><option selected>1</option><option>1.15</option><option>1.3</option></select></div>`;
  const el = $('.audio-player', slot);
  const selector = '.topic h3,.topic h4,.topic p,.topic li';
  const blocks = () => $$(selector, ch).filter(b => !b.closest('.sim,.quiz,table,.mermaid,figure,.icard,.audio-player,template,.modal'));
  const P = { el, bi: 0, ci: 0, state: 'idle', list: [], chunks: [],
    fillVoices() {
      const sel = $('[data-a=voice]', el), saved = store.get('voice', '');
      sel.innerHTML = TTS.voices.length ? TTS.voices.map(v => `<option value="${esc(v.name)}" ${v.name === saved ? 'selected' : ''}>${esc(v.name)} (${v.lang})</option>`).join('') : '<option value="">Voz predeterminada</option>';
    },
    text(b) { return b.textContent.replace(/[–—→↔]/g, ',').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').replace(/\s+/g, ' ').trim(); },
    mark() {
      $$('.reading-now').forEach(x => x.classList.remove('reading-now'));
      const b = this.list[this.bi]; if (b) { b.classList.add('reading-now'); b.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      $('.prog i', el).style.width = (this.list.length ? this.bi / this.list.length * 100 : 0) + '%';
    },
    speak() {
      if (this.state !== 'play') return;
      if (this.bi >= this.list.length) return this.stop(true);
      if (!this.chunks.length) { this.chunks = chunk(this.text(this.list[this.bi])); this.ci = 0; this.mark(); }
      if (this.ci >= this.chunks.length) { this.bi++; this.chunks = []; return this.speak(); }
      const u = new SpeechSynthesisUtterance(this.chunks[this.ci]);
      u.lang = 'es-ES'; u.rate = parseFloat($('[data-a=rate]', el).value) || 1;
      const vn = $('[data-a=voice]', el).value, v = TTS.voices.find(x => x.name === vn) || TTS.voices[0];
      if (v) { u.voice = v; u.lang = v.lang; }
      u.onend = () => { if (this.state === 'play') { this.ci++; this.speak(); } };
      u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') this.stop(); };
      speechSynthesis.speak(u);
    },
    paint() {
      el.classList.toggle('playing', this.state === 'play');
      $('[data-a=play]', el).innerHTML = this.state === 'play' ? '<i class="bi bi-pause-fill"></i> <span>Pausar</span>' : '<i class="bi bi-play-fill"></i> <span>' + (this.state === 'pause' ? 'Continuar' : 'Escuchar') + '</span>';
    },
    play() {
      if (TTS.active && TTS.active !== this) TTS.active.stop();
      TTS.active = this;
      if (this.state === 'idle') { this.list = blocks(); this.bi = 0; this.chunks = []; }
      this.state = 'play'; speechSynthesis.cancel(); this.paint(); this.speak();
    },
    pause() { this.state = 'pause'; speechSynthesis.cancel(); this.paint(); },
    stop(finished) {
      this.state = 'idle'; speechSynthesis.cancel(); this.bi = 0; this.chunks = []; this.paint();
      $$('.reading-now').forEach(x => x.classList.remove('reading-now')); $('.prog i', el).style.width = finished ? '100%' : '0%';
      if (finished) Snd.play('ok');
    },
    skip(d) {
      if (this.state === 'idle') { this.play(); return; }
      speechSynthesis.cancel(); this.bi = Math.max(0, this.bi + d); this.chunks = []; this.state = 'play'; this.paint(); this.speak();
    }
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b) return; Snd.play('click');
    ({ play: () => P.state === 'play' ? P.pause() : P.play(), stop: () => P.stop(), prev: () => P.skip(-1), next: () => P.skip(1) })[b.dataset.a]();
  });
  el.addEventListener('change', e => {
    if (e.target.dataset.a === 'voice') store.set('voice', e.target.value);
    if (P.state === 'play') { speechSynthesis.cancel(); P.speak(); }
  });
  TTS.players.push(P); P.fillVoices();
}
function initTTS() {
  if (!('speechSynthesis' in window)) { $$('.audio-slot').forEach(s => s.innerHTML = '<small class="text-secondary">Narración no disponible en este navegador.</small>'); return; }
  loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
  $$('.chapter:not(.locked)').forEach(makePlayer); loadVoices();
  addEventListener('beforeunload', () => speechSynthesis.cancel());
}

/* ---------------------------------------------------------
   5. Mermaid y Chart.js (CDN) con degradación elegante
   --------------------------------------------------------- */
function mermaidSetup() {
  if (!window.mermaid) return;
  // startOnLoad:false debe fijarse ANTES del evento load (Mermaid registra su propio arranque automático)
  mermaid.initialize({ startOnLoad: false, theme: 'dark', securityLevel: 'loose', fontFamily: 'Inter, sans-serif',
    themeVariables: { background: '#0e1627', primaryColor: '#12294a', primaryBorderColor: '#22d3ee', primaryTextColor: '#e8f1ff', lineColor: '#5aa9ff', secondaryColor: '#16233f', tertiaryColor: '#0e1627' } });
}
function initMermaid() {
  const nodes = $$('pre.mermaid'); if (!nodes.length) return;
  if (!window.mermaid) {
    nodes.forEach(n => { const src = n.textContent; n.outerHTML = `<div class="mermaid-fallback">⚠ Mermaid.js no se pudo cargar (¿sin conexión?). Código fuente del diagrama:<pre>${esc(src)}</pre></div>`; }); return;
  }
  const hidden = n => !!n.closest('.collapse:not(.show),.tab-pane:not(.active)');
  mermaid.run({ nodes: nodes.filter(n => !hidden(n)) }).catch(() => {});
  // Diagramas dentro de acordeones/pestañas: se dibujan al mostrarse (evita medidas 0×0)
  const later = e => {
    const pend = $$('pre.mermaid:not([data-processed])', e.target.nodeType ? (e.target.matches('.tab-pane, .collapse') ? e.target : document.querySelector(e.target.dataset?.bsTarget || 'body')) : document);
    if (pend.length) mermaid.run({ nodes: pend }).catch(() => {});
  };
  document.addEventListener('shown.bs.collapse', later); document.addEventListener('shown.bs.tab', later);
}
const charts = {};
function chartDefaults() {
  if (!window.Chart) return false;
  Chart.defaults.color = '#8a9bbb'; Chart.defaults.borderColor = '#1e2d4a'; Chart.defaults.font.family = 'Inter, sans-serif'; return true;
}
function makeChart(id, cfg) {
  const c = document.getElementById(id); if (!c) return null;
  if (!chartDefaults()) { c.replaceWith(Object.assign(document.createElement('div'), { className: 'mermaid-fallback', textContent: '⚠ Chart.js no disponible sin conexión.' })); return null; }
  if (charts[id]) charts[id].destroy();
  return (charts[id] = new Chart(c, cfg));
}

/* ---------------------------------------------------------
   6. Componentes genéricos (tarjetas, casos, tabs, acordeones)
   --------------------------------------------------------- */
function initGeneric() {
  document.addEventListener('click', e => {
    const card = e.target.closest('.icard'); if (card && !e.target.closest('a')) { card.classList.toggle('flip'); Snd.play('toggle'); }
    const cs = e.target.closest('[data-case]');
    if (cs) {
      const t = document.getElementById('case-' + cs.dataset.case);
      if (t) { $('#caseTitle').textContent = cs.dataset.title || 'Caso real'; $('#caseBody').innerHTML = t.innerHTML; Snd.play('alert'); }
    }
    if (e.target.closest('.accordion-button,.nav-tabs .nav-link,#btnGloss,[data-bs-toggle]')) Snd.play('click');
  });
  $('#btnMute').addEventListener('click', () => Snd.toggle());
  $('#btnMenu').addEventListener('click', () => { Snd.play('click'); $('#sidebar').classList.toggle('open'); });
  document.addEventListener('click', e => { if (innerWidth < 992 && !e.target.closest('#sidebar,#btnMenu')) $('#sidebar').classList.remove('open'); });
}

/* ---------------------------------------------------------
   7. SIMULACIONES
   --------------------------------------------------------- */
const SIMS = {};

/* 7.1 Bucket expuesto + SSRF + metadata (cap. 1) */
SIMS.bucket = el => {
  const C = [
    ['bpa', 'Block Public Access activado en el bucket y la cuenta'],
    ['pol', 'Política del bucket sin Principal "*" (solo principales conocidos)'],
    ['sse', 'Cifrado SSE-KMS con clave administrada por el cliente'],
    ['ver', 'Versionado + Object Lock (inmutabilidad)'],
    ['imds', 'Instancia con IMDSv2 obligatorio (token de sesión)'],
    ['waf', 'Filtro anti-SSRF: WAF y egress hacia 169.254.169.254 bloqueado'],
    ['role', 'Rol de la instancia con mínimo privilegio (solo prefijo app-logs/)'],
    ['log', 'Registro de eventos de datos + alertas (CloudTrail / GuardDuty)']
  ];
  el.innerHTML = `<h5>Laboratorio: ¿qué tan expuesto está <code>corp-datos-clientes</code>?</h5>
  <p class="small text-secondary">Active controles y lance un ataque simulado de cadena completa (reconocimiento → SSRF → credenciales → exfiltración → impacto → detección). Estado inicial: configuración «por defecto descuidada».</p>
  <div class="row g-3"><div class="col-lg-5">
   ${C.map(([k, t]) => `<div class="switch-row"><label for="b_${k}">${t}</label><div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" id="b_${k}" data-k="${k}"></div></div>`).join('')}
   <div class="mt-3"><div class="d-flex justify-content-between small"><span>Riesgo residual</span><b id="b_score">100</b></div><div class="meter"><i id="b_meter"></i></div></div>
   <div class="d-flex gap-2 mt-3"><button class="btn-neon" id="b_run"><i class="bi bi-lightning-charge-fill"></i> Lanzar ataque</button><button class="btn-neon sm" id="b_all">Aplicar todos los controles</button><button class="btn-neon sm" id="b_none">Reiniciar</button></div>
  </div><div class="col-lg-7"><div class="term" id="b_term"><span class="dim">// Terminal del atacante (simulada). Pulse «Lanzar ataque».</span></div></div></div>`;
  const st = () => Object.fromEntries(C.map(([k]) => [k, $('#b_' + k, el).checked]));
  const calc = s => {
    const exposed = !s.bpa && !s.pol, ssrfOK = !s.waf && !s.imds, over = ssrfOK && !s.role;
    const data = (exposed && !s.sse) || over || (ssrfOK && s.role);
    const del = ssrfOK && !s.role && !s.ver, undet = !s.log && (exposed || ssrfOK);
    let score = (exposed ? 25 : 0) + (ssrfOK ? 20 : 0) + (over ? 20 : 0) + (data && !(ssrfOK && s.role && !exposed) ? 15 : (data ? 5 : 0)) + (del ? 10 : 0) + (undet ? 10 : 0);
    return { exposed, ssrfOK, over, data, del, undet, score: Math.min(100, score) };
  };
  const paint = () => {
    const r = calc(st()), m = $('#b_meter', el);
    $('#b_score', el).textContent = r.score; m.style.width = r.score + '%';
    m.style.background = r.score > 66 ? 'var(--red)' : r.score > 33 ? 'var(--amber)' : 'var(--green)';
  };
  el.addEventListener('change', e => { if (e.target.matches('input')) { Snd.play('toggle'); paint(); } });
  $('#b_all', el).onclick = () => { $$('input', el).forEach(i => i.checked = true); Snd.play('ok'); paint(); };
  $('#b_none', el).onclick = () => { $$('input', el).forEach(i => i.checked = false); Snd.play('click'); paint(); };
  $('#b_run', el).onclick = () => {
    const s = st(), r = calc(s), T = $('#b_term', el); T.innerHTML = '';
    const L = [];
    const add = (cls, t) => L.push([cls, t]);
    add('dim', '# 1. Reconocimiento: listado anónimo del bucket');
    add('', '$ aws s3 ls s3://corp-datos-clientes --no-sign-request');
    if (r.exposed) { add('wr', '2024-05-02  clientes_2024.csv\n2024-05-02  facturas/\n2024-05-03  backups/db.sql.gz'); add('err', '⚠ Bucket listable públicamente.'); } else add('ok', 'An error occurred (AccessDenied) — control efectivo.');
    add('dim', '# 2. Descarga anónima de un objeto');
    add('', '$ curl -s https://corp-datos-clientes.s3.amazonaws.com/clientes_2024.csv | head -2');
    if (r.exposed && !s.sse) add('err', 'cedula,nombre,correo,tarjeta_ult4\n1-0123-0456,Ana Mora,ana@…  → DATOS PERSONALES EXFILTRADOS');
    else if (r.exposed && s.sse) add('ok', 'AccessDenied: SSE-KMS exige un principal autenticado con kms:Decrypt → el objeto sigue protegido.');
    else add('ok', '403 Forbidden.');
    add('dim', '# 3. SSRF contra la app web → servicio de metadatos de la instancia');
    add('', '$ curl "https://app.corp.cr/fetch?url=http://169.254.169.254/latest/meta-data/iam/security-credentials/app-role"');
    if (s.waf) add('ok', '403: destino bloqueado por filtro anti-SSRF / egress.');
    else if (s.imds) add('ok', '401 Unauthorized: IMDSv2 requiere token PUT con cabecera; el SSRF simple (GET) no puede obtenerlo.');
    else add('err', '{ "AccessKeyId":"ASIA…", "SecretAccessKey":"…", "Token":"…" }  → CREDENCIALES TEMPORALES ROBADAS');
    if (r.ssrfOK) {
      add('dim', '# 4. Uso de las credenciales robadas');
      add('', '$ aws sts get-caller-identity && aws s3 sync s3://corp-datos-clientes ./loot');
      if (s.role) add('wr', 'Rol limitado: solo s3:GetObject sobre app-logs/*  → exfiltra únicamente logs de aplicación (impacto acotado).');
      else add('err', 'Rol con s3:* sobre *  → ' + (s.sse ? 'descifra con kms:* también concedido: 1.2 GB exfiltrados.' : '1.2 GB exfiltrados (clientes, facturas, backups).'));
      add('dim', '# 5. Impacto: borrado / extorsión');
      add('', '$ aws s3 rm s3://corp-datos-clientes --recursive');
      if (r.del) add('err', 'delete: … 4,812 objetos eliminados. Sin versionado: pérdida permanente.');
      else add('ok', s.role ? 'AccessDenied (s3:DeleteObject no concedido).' : 'Las eliminaciones crean delete markers / Object Lock retiene versiones → recuperable.');
    }
    add('dim', '# 6. Detección y respuesta');
    if (!r.exposed && !r.ssrfOK) add('ok', 'No hubo actividad maliciosa efectiva que detectar.');
    else if (s.log) add('ok', 'ALERTA: acceso anómalo (S3 data events + GuardDuty). Playbook de respuesta activado; credenciales revocadas en minutos.');
    else add('err', 'Sin telemetría de datos: el incidente pasa desapercibido (tiempo de permanencia indefinido).');
    L.forEach(([cls, t], i) => setTimeout(() => {
      const d = document.createElement('div'); d.className = cls; d.style.whiteSpace = 'pre-wrap'; d.textContent = t; T.append(d); T.scrollTop = T.scrollHeight;
      if (cls === 'err') Snd.play('bad'); else if (cls === 'ok') Snd.play('ok'); else Snd.play('toggle');
    }, i * 420));
    setTimeout(() => { const d = document.createElement('div'); d.className = r.score > 50 ? 'err' : 'ok'; d.textContent = `\n▶ Riesgo residual estimado: ${r.score}/100 — ${r.score > 66 ? 'CRÍTICO' : r.score > 33 ? 'MEDIO' : 'BAJO'}`; T.append(d); T.scrollTop = T.scrollHeight; }, L.length * 420 + 200);
  };
  paint();
};

/* 7.2 Matriz de riesgo 5×5 (cap. 1) */
SIMS.riskmatrix = el => {
  const R = [['Bucket de datos expuesto públicamente', 4, 5], ['Credenciales cloud en repositorio Git', 4, 4], ['Caída regional del proveedor', 2, 4], ['Insider con privilegios excesivos', 3, 4], ['DDoS volumétrico', 3, 3], ['Dependencia de un único proveedor (lock-in)', 3, 2]];
  const lvl = v => v >= 16 ? ['Crítico', '#f87171', 'Evitar o mitigar de inmediato; escalar a la alta dirección.'] : v >= 10 ? ['Alto', '#fb923c', 'Mitigar con prioridad (controles técnicos + monitoreo); plan con fecha.'] : v >= 5 ? ['Medio', '#fbbf24', 'Mitigar o transferir (seguro, contrato) según apetito de riesgo.'] : ['Bajo', '#34d399', 'Aceptar y monitorear; revisión periódica.'];
  let h = '<div class="rm-grid"><div></div>' + [1, 2, 3, 4, 5].map(i => `<div class="rm-lab">Impacto ${i}</div>`).join('');
  for (let p = 5; p >= 1; p--) {
    h += `<div class="rm-lab">Prob. ${p}</div>`;
    for (let i = 1; i <= 5; i++) {
      const v = p * i, [, col] = lvl(v), dots = R.map((r, k) => r[1] === p && r[2] === i ? `<span class="rm-dot">${k + 1}</span>` : '').join('');
      h += `<div class="rm-cell" data-p="${p}" data-i="${i}" style="background:${col}">${v}${dots}</div>`;
    }
  }
  h += '</div>';
  el.innerHTML = `<h5>Matriz de riesgo: Riesgo = Probabilidad × Impacto</h5><div class="row g-3"><div class="col-lg-7">${h}</div><div class="col-lg-5"><div id="rm_out" class="callout def m-0"><div class="ttl">Seleccione una celda</div><p class="small mb-0">Pulse cualquier celda para ver el nivel y el tratamiento recomendado. Los puntos numerados son riesgos típicos de la nube.</p></div><ol class="small mt-3 ps-3">${R.map(r => `<li>${r[0]} <span class="text-secondary">(P${r[1]}·I${r[2]})</span></li>`).join('')}</ol></div></div>`;
  el.addEventListener('click', e => {
    const c = e.target.closest('.rm-cell'); if (!c) return;
    $$('.rm-cell', el).forEach(x => x.classList.remove('sel')); c.classList.add('sel');
    const p = +c.dataset.p, i = +c.dataset.i, v = p * i, [n, col, tr] = lvl(v), here = R.map((r, k) => r[1] === p && r[2] === i ? `${k + 1}. ${r[0]}` : null).filter(Boolean);
    $('#rm_out', el).innerHTML = `<div class="ttl" style="color:${col}">Nivel ${n} · ${p} × ${i} = ${v}</div><p class="small mb-1"><b>Tratamiento:</b> ${tr}</p>${here.length ? '<p class="small mb-0"><b>Riesgos aquí:</b><br>' + here.join('<br>') + '</p>' : '<p class="small text-secondary mb-0">Ningún riesgo del registro ejemplo cae en esta celda.</p>'}`;
    Snd.play(v >= 10 ? 'alert' : 'click');
  });
};

/* 7.3 Calculadora CIDR (cap. 2) */
SIMS.cidr = el => {
  el.innerHTML = `<h5>Calculadora CIDR para diseñar una VPC / VNet</h5><div class="row g-3 align-items-end"><div class="col-md-5"><label class="small text-secondary">Bloque CIDR</label><input class="form-control" id="cd_in" value="10.20.0.0/16" spellcheck="false"></div><div class="col-md-3"><button class="btn-neon" id="cd_go">Calcular</button></div></div><div id="cd_out" class="mt-3"></div>`;
  const ip2n = s => { const m = s.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/); if (!m) return null; const o = m.slice(1).map(Number); if (o.some(x => x > 255)) return null; return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0; };
  const n2ip = n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  const go = silent => {
    const v = $('#cd_in', el).value.split('/'), ip = ip2n(v[0] || ''), p = parseInt(v[1], 10), out = $('#cd_out', el);
    if (ip === null || !(p >= 0 && p <= 32)) { out.innerHTML = '<div class="callout danger m-0"><div class="ttl">Entrada inválida</div>Use el formato 10.0.0.0/16.</div>'; Snd.play('bad'); return; }
    const mask = p === 0 ? 0 : (0xFFFFFFFF << (32 - p)) >>> 0, net = (ip & mask) >>> 0, size = Math.pow(2, 32 - p), bc = (net + size - 1) >>> 0;
    const rfc = (net >>> 24 === 10) || ((net >>> 20) === 0xAC1) || ((net >>> 16) === 0xC0A8);
    let h = `<div class="tbl-wrap"><table class="t"><tbody><tr><th>Red</th><td><code>${n2ip(net)}/${p}</code></td><th>Máscara</th><td><code>${n2ip(mask)}</code></td></tr><tr><th>Rango</th><td><code>${n2ip(net)} – ${n2ip(bc)}</code></td><th>Direcciones totales</th><td>${size.toLocaleString('es-CR')}</td></tr><tr><th>Utilizables en subred AWS</th><td>${Math.max(0, size - 5).toLocaleString('es-CR')} <small class="text-secondary">(AWS reserva 5)</small></td><th>Espacio privado RFC 1918</th><td>${rfc ? '<span class="text-success">Sí</span>' : '<span class="text-warning">No (¡cuidado con IP públicas!)</span>'}</td></tr></tbody></table></div>`;
    if (p >= 16 && p <= 26) { const sp = p + 2, ssz = Math.pow(2, 32 - sp); h += `<p class="small">División sugerida en 4 subredes /${sp} (${ssz.toLocaleString('es-CR')} IP c/u): ` + [0, 1, 2, 3].map(k => `<code>${n2ip((net + k * ssz) >>> 0)}/${sp}</code>`).join(' · ') + '</p><p class="small text-secondary">Ejemplo: pública (ALB) · privada-app · privada-datos · gestión/reserva.</p>'; }
    if (p < 16 || p > 28) h += '<p class="small text-warning">Nota: en AWS una VPC admite entre /16 y /28; en otras nubes los límites varían.</p>';
    out.innerHTML = h; if (silent !== true) Snd.play('ok');
  };
  $('#cd_go', el).onclick = () => go(); $('#cd_in', el).addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); go(true);
};

/* 7.4 Asistente de modelo de implementación (cap. 2) */
SIMS.deploy = el => {
  const Q = [
    ['sens', 'Sensibilidad de los datos', [['b', 'Baja / pública'], ['m', 'Media (interna)'], ['a', 'Alta (financiera, salud, personal)']]],
    ['res', 'Requisito de residencia / soberanía', [['n', 'Ninguno'], ['r', 'Regional preferido'], ['e', 'Estricto en territorio nacional']]],
    ['pico', 'Demanda con picos impredecibles', [['s', 'Sí'], ['n', 'No']]],
    ['leg', 'Sistemas legados que no pueden migrar pronto', [['s', 'Sí'], ['n', 'No']]],
    ['ven', 'Riesgo de dependencia de un proveedor inaceptable', [['s', 'Sí'], ['n', 'No']]]
  ];
  el.innerHTML = `<h5>Asistente: ¿qué modelo de implementación encaja?</h5><div class="row g-3">${Q.map(([k, t, o]) => `<div class="col-md-6"><label class="small text-secondary">${t}</label><select class="form-select form-select-sm" data-k="${k}">${o.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>`).join('')}</div><div id="dp_out" class="mt-3"></div>`;
  const run = () => {
    const a = Object.fromEntries($$('select', el).map(s => [s.dataset.k, s.value]));
    let model, why = [];
    if (a.res === 'e') { model = a.sens === 'a' ? 'Nube privada / soberana (o centro de datos local certificado)' : 'Nube híbrida con núcleo local'; why.push('La residencia estricta limita o descarta regiones públicas fuera del país.'); }
    else if (a.leg === 's') { model = 'Nube híbrida'; why.push('Los sistemas legados exigen conectividad privada (VPN / enlace dedicado) y migración gradual.'); }
    else if (a.ven === 's') { model = 'Multinube (multi-cloud) con capa de abstracción'; why.push('Reduce el lock-in, a costa de mayor complejidad operativa y de seguridad (más superficie y habilidades).'); }
    else { model = 'Nube pública con controles reforzados'; why.push('Máxima elasticidad y menor costo inicial; la seguridad depende de su configuración.'); }
    if (a.sens === 'a') why.push('Datos altamente sensibles: cifrado con claves propias (CMK/BYOK), segmentación, DLP y registro inmutable.');
    if (a.pico === 's') why.push('Picos de demanda: elasticidad de nube pública (autoescalado) o «cloud bursting» desde la nube privada.');
    if (a.res === 'r') why.push('Residencia regional: elegir región y restringir replicación con políticas (p. ej., SCP / Azure Policy).');
    el.querySelector('#dp_out').innerHTML = `<div class="callout tip m-0"><div class="ttl">Recomendación</div><p><b>${model}</b></p><ul class="mb-0 small">${why.map(w => `<li>${w}</li>`).join('')}</ul></div>`;
  };
  el.addEventListener('change', () => { Snd.play('toggle'); run(); }); run();
};

/* 7.5 Matriz de responsabilidad compartida (cap. 3) */
const MODELS = ['On-premises', 'IaaS', 'CaaS', 'PaaS', 'FaaS', 'SaaS'];
const MATRIX = [
  ['Datos y su clasificación', 'cccccc'], ['Cuentas, identidades y accesos', 'cccccc'], ['Endpoints / dispositivos de usuario', 'cccccc'],
  ['Configuración de seguridad del servicio', 'ccccc' + 's'], ['Código y lógica de la aplicación', 'ccccc' + 'p'], ['Runtime y middleware', 'ccsppp'],
  ['Sistema operativo invitado y parches', 'ccsppp'], ['Controles de red virtual (reglas, segmentación)', 'cccssp'], ['Hipervisor / virtualización', 'cppppp'],
  ['Servidores, almacenamiento y red física', 'cppppp'], ['Centro de datos (energía, acceso físico)', 'cppppp']
].map(([l, s]) => [l, s.split('')]);
SIMS.matrix = el => {
  const info = {
    'On-premises': 'Usted es dueño de todo: desde el edificio hasta el dato. Máximo control, máximo costo y carga operativa.',
    'IaaS': 'El proveedor entrega hardware virtualizado. Usted gestiona SO, parches, red virtual, aplicaciones, identidades y datos. Ej.: Amazon EC2, Azure VM, Compute Engine.',
    'CaaS': 'Orquestación de contenedores gestionada. El proveedor opera el plano de control; usted gestiona imágenes, configuración, nodos (según el servicio) y red. Ej.: EKS, AKS, GKE.',
    'PaaS': 'El proveedor gestiona SO y runtime. Usted despliega código y configura datos, identidades y exposición. Ej.: Elastic Beanstalk, App Service, Cloud SQL, RDS.',
    'FaaS': 'Serverless: solo su función y sus permisos. Superficie reducida, pero IAM y dependencias son críticas. Ej.: Lambda, Azure Functions, Cloud Functions.',
    'SaaS': 'Usted usa la aplicación. Siempre conserva datos, usuarios, MFA, configuración de compartición y dispositivos. Ej.: Microsoft 365, Google Workspace, Salesforce.'
  };
  el.innerHTML = `<h5>Explorador de responsabilidad compartida</h5><p class="small text-secondary">Pulse el encabezado de un modelo para resaltar sus responsabilidades y ver el porcentaje de capas bajo control del cliente.</p>
  <div class="legend"><span class="c">Cliente</span><span class="p">Proveedor</span><span class="s">Compartida</span></div>
  <div class="matrix" id="mx"><div class="mx-row"><div></div>${MODELS.map((m, i) => `<div class="mx-h" data-i="${i}">${m}</div>`).join('')}</div>
  ${MATRIX.map(([l, a]) => `<div class="mx-row"><div class="mx-l">${l}</div>${a.map(x => `<div class="mx-c ${x}">${{ c: 'Cliente', p: 'Proveedor', s: 'Compartida' }[x]}</div>`).join('')}</div>`).join('')}</div>
  <div class="row g-3 mt-2"><div class="col-lg-6"><div id="mx_info" class="callout def m-0"><div class="ttl">Seleccione un modelo</div><p class="small mb-0">Observe cómo la columna del cliente se reduce hacia SaaS, pero nunca desaparece.</p></div></div>
  <div class="col-lg-6"><canvas id="mx_chart" height="180"></canvas></div></div>`;
  const score = i => MATRIX.reduce((s, [, a]) => s + (a[i] === 'c' ? 1 : a[i] === 's' ? .5 : 0), 0) / MATRIX.length * 100;
  makeChart('mx_chart', { type: 'bar', data: { labels: MODELS, datasets: [{ label: '% de capas bajo responsabilidad del cliente (ponderado)', data: MODELS.map((_, i) => Math.round(score(i))), backgroundColor: ['#f87171', '#fb923c', '#fbbf24', '#34d399', '#22d3ee', '#3b82f6'], borderRadius: 6 }] }, options: { plugins: { legend: { labels: { boxWidth: 0, font: { size: 11 } } } }, scales: { y: { min: 0, max: 100 } } } });
  el.addEventListener('click', e => {
    const h = e.target.closest('.mx-h'); if (!h) return; const i = +h.dataset.i;
    $$('.mx-h', el).forEach(x => x.classList.toggle('on', x === h));
    $$('.mx-row', el).forEach((r, ri) => { if (!ri) return; $$('.mx-c', r).forEach((c, ci) => c.classList.toggle('hl', ci === i)); });
    $('#mx', el).classList.add('mx-col-dim');
    $('#mx_info', el).innerHTML = `<div class="ttl">${MODELS[i]} · cliente ≈ ${Math.round(score(i))}%</div><p class="small mb-0">${info[MODELS[i]]}</p>`; Snd.play('click');
  });
};

/* 7.6 Juego «¿De quién es la responsabilidad?» (cap. 3) */
SIMS.game = el => {
  const S = [
    ['Parchear el sistema operativo de una instancia Amazon EC2.', 'c', 'IaaS: el SO invitado es del cliente.'],
    ['Sustituir discos físicos averiados en el centro de datos.', 'p', 'Seguridad «de» la nube: hardware e instalaciones.'],
    ['Configurar un bucket de Amazon S3 como privado.', 'c', 'La configuración del servicio y de los datos es del cliente, incluso en servicios gestionados.'],
    ['Aplicar parches de seguridad al hipervisor.', 'p', 'La capa de virtualización es del proveedor.'],
    ['Activar MFA para los usuarios de Microsoft 365.', 'c', 'SaaS: identidades y accesos son siempre del cliente.'],
    ['Parchear el motor de base de datos de Amazon RDS.', 's', 'El proveedor aplica el parche; el cliente define ventana de mantenimiento, versión y pruebas de compatibilidad.'],
    ['Decidir qué claves de cifrado (CMK) protegen los datos y quién puede usarlas.', 'c', 'El proveedor ofrece el mecanismo (KMS); el cliente decide política y uso.'],
    ['Controlar el acceso físico a los racks del centro de datos.', 'p', 'Controles físicos: proveedor (verificables vía SOC 2 / ISO 27001).'],
    ['Capacitar y concienciar al personal en seguridad.', 's', 'Control «compartido»: cada parte capacita a su propio personal.'],
    ['Definir reglas de Security Group / NSG.', 'c', 'Firewalls virtuales: configuración del cliente.'],
    ['Clasificar datos personales conforme a la Ley N.° 8968.', 'c', 'La obligación legal sobre los datos recae en el responsable (cliente) aunque use la nube.'],
    ['Mantener el plano de control de Kubernetes gestionado (EKS/AKS/GKE).', 'p', 'CaaS: el plano de control es del proveedor; los nodos y cargas dependen del servicio.']
  ];
  let i = 0, score = 0, order = [...S].sort(() => Math.random() - .5);
  const draw = () => {
    if (i >= order.length) { el.innerHTML = `<h5>Resultado final</h5><p class="q-score">${score} / ${order.length}</p><p>${score >= 10 ? '¡Excelente! Domina la frontera de responsabilidad.' : 'Repase la matriz de responsabilidad e inténtelo de nuevo.'}</p><button class="btn-neon" id="g_re">Jugar otra vez</button>`; Snd.play(score >= 10 ? 'done' : 'alert'); $('#g_re', el).onclick = () => { i = 0; score = 0; order.sort(() => Math.random() - .5); draw(); }; return; }
    el.innerHTML = `<h5>¿De quién es la responsabilidad?</h5><div class="game-card"><div class="small text-secondary">Escenario ${i + 1} de ${order.length} · Aciertos: ${score}</div><div class="sc">${order[i][0]}</div><div class="game-btns"><button class="btn-neon" data-v="c">Cliente</button><button class="btn-neon" data-v="p">Proveedor</button><button class="btn-neon" data-v="s">Compartida</button></div><div id="g_fb" class="mt-3 small"></div></div>`;
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return; const q = order[i];
    $$('button[data-v]', el).forEach(x => x.disabled = true);
    const ok = b.dataset.v === q[1]; if (ok) score++;
    Snd.play(ok ? 'ok' : 'bad');
    $('#g_fb', el).innerHTML = `<span class="${ok ? 'text-success' : 'text-danger'}"><b>${ok ? '✔ Correcto' : '✘ Incorrecto'}</b></span> — ${q[2]} <div class="mt-2"><button class="btn-neon sm" id="g_n">Siguiente →</button></div>`;
    $('#g_n', el).onclick = () => { i++; draw(); };
  });
  draw();
};

/* 7.7 Radar ilustrativo de superficie de ataque (cap. 1) */
SIMS.radar = el => {
  el.innerHTML = `<h5>Superficie de ataque típica del cliente por modelo de servicio <small class="text-secondary">(escala cualitativa 1–5, ilustrativa)</small></h5><canvas id="rd_chart" height="230"></canvas><p class="small text-secondary mt-2 mb-0">Modelo didáctico, no una medición empírica: a mayor control cedido al proveedor, menos capas técnicas debe asegurar el cliente, pero identidades, datos y configuración persisten.</p>`;
  const L = ['Red', 'SO y parches', 'Aplicación', 'Identidad', 'Datos', 'Configuración'];
  const ds = (n, d, c) => ({ label: n, data: d, borderColor: c, backgroundColor: c + '33', pointBackgroundColor: c });
  makeChart('rd_chart', { type: 'radar', data: { labels: L, datasets: [ds('IaaS', [5, 5, 4, 4, 4, 5], '#f87171'), ds('PaaS', [3, 1, 4, 4, 4, 4], '#fbbf24'), ds('SaaS', [1, 1, 1, 4, 4, 3], '#22d3ee')] }, options: { scales: { r: { min: 0, max: 5, ticks: { stepSize: 1, backdropColor: 'transparent' }, grid: { color: '#1e2d4a' }, angleLines: { color: '#1e2d4a' }, pointLabels: { color: '#c3cfe6' } } } } });
};

/* ---------------------------------------------------------
   8. Cuestionarios de autoevaluación
   --------------------------------------------------------- */
const QUIZ = {
  c0: [
    ['Según NIST SP 800-145, ¿cuál NO es una característica esencial de la computación en la nube?', ['Autoservicio bajo demanda', 'Elasticidad rápida', 'Servicio medido', 'Hardware dedicado exclusivo por cliente'], 3, 'Las cinco características son: autoservicio bajo demanda, acceso amplio por red, agrupación de recursos, elasticidad rápida y servicio medido.'],
    ['Una región de nube se compone típicamente de…', ['Una sola sala de servidores', 'Varias zonas de disponibilidad aisladas entre sí', 'Un CDN global', 'Solo almacenamiento de objetos'], 1, 'Las AZ aíslan fallos y permiten diseñar alta disponibilidad dentro de la región.'],
    ['El paso de CapEx a OpEx implica…', ['Comprar hardware por adelantado', 'Pagar por uso consumido', 'Eliminar el costo de personal', 'No necesitar seguridad'], 1, 'OpEx convierte la inversión inicial en gasto operativo variable (y exige FinOps).'],
    ['La tecnología que permite ejecutar múltiples máquinas virtuales aisladas sobre un mismo servidor físico es…', ['NAT', 'Hipervisor', 'Balanceador', 'Proxy inverso'], 1, 'El hipervisor abstrae el hardware y aísla las VM.']
  ],
  c1: [
    ['La tríada CIA corresponde a…', ['Control, Integridad, Acceso', 'Confidencialidad, Integridad, Disponibilidad', 'Cifrado, Identidad, Autenticación', 'Cumplimiento, Inventario, Auditoría'], 1, 'Confidentiality, Integrity, Availability.'],
    ['¿Qué ataque explotó el incidente de Capital One (2019)?', ['Fuerza bruta de SSH', 'SSRF sobre un WAF mal configurado con un rol excesivo', 'Phishing a administradores', 'Malware en discos físicos'], 1, 'Un SSRF permitió obtener credenciales temporales de un rol con demasiados permisos.'],
    ['¿Qué mitigación dificulta el robo de credenciales vía el servicio de metadatos?', ['IMDSv2', 'Deshabilitar el cifrado', 'Aumentar el tamaño de la VM', 'Usar HTTP'], 0, 'IMDSv2 requiere un token de sesión obtenido con PUT.'],
    ['Riesgo = Probabilidad × Impacto. Probabilidad 4 e impacto 5 da…', ['9', '20 (crítico)', '1', '45'], 1, '4 × 5 = 20, en la zona crítica de una matriz 5×5.'],
    ['El «nuevo perímetro» de seguridad en la nube es principalmente…', ['El firewall perimetral', 'La identidad', 'El centro de datos', 'El antivirus'], 1, 'Las identidades y su control de acceso gobiernan el plano de control.'],
    ['La causa más frecuente de brechas en la nube atribuida a clientes es…', ['Fallos del hipervisor', 'Configuraciones erróneas y credenciales expuestas', 'Ataques cuánticos', 'Fallos eléctricos'], 1, 'Las misconfigurations lideran los análisis de CSA y de proveedores.']
  ],
  c2: [
    ['En qué modelo gestiona el cliente el sistema operativo invitado?', ['SaaS', 'PaaS', 'IaaS', 'FaaS'], 2, 'En IaaS el cliente gestiona SO, middleware, runtime y aplicaciones.'],
    ['Un servicio como Amazon RDS o Azure SQL Database es típicamente…', ['IaaS', 'PaaS (base de datos gestionada)', 'SaaS', 'On-premises'], 1, 'DBaaS es una forma de PaaS.'],
    ['La nube híbrida combina…', ['Dos regiones públicas', 'Infraestructura privada/on-premises con nube pública', 'Solo SaaS', 'Tres proveedores públicos'], 1, 'Conecta entornos mediante VPN o enlaces dedicados.'],
    ['¿Cuántas direcciones IP reserva AWS por subred?', ['0', '2', '5', '10'], 2, 'Reserva 5: red, router VPC, DNS, uso futuro y broadcast.'],
    ['Un Security Group de AWS es…', ['Sin estado (stateless)', 'Con estado (stateful) a nivel de interfaz', 'Un WAF', 'Una VPN'], 1, 'Los SG son stateful; las NACL son stateless a nivel de subred.'],
    ['Una «landing zone» es…', ['Un tipo de CDN', 'Un entorno multi-cuenta base con gobernanza y guardrails', 'Un contenedor', 'Un certificado'], 1, 'Define cuentas, red, identidad, logging y políticas desde el inicio.']
  ],
  c3: [
    ['«Security OF the cloud» en AWS se refiere a…', ['Los datos del cliente', 'Hardware, software, red e instalaciones del proveedor', 'Las reglas de Security Group', 'El MFA del cliente'], 1, 'El proveedor protege la infraestructura que ejecuta los servicios.'],
    ['En SaaS, ¿qué NUNCA deja de ser responsabilidad del cliente?', ['El hipervisor', 'Los datos, las identidades y la configuración de acceso', 'El hardware', 'El centro de datos'], 1, 'Datos, usuarios y accesos siempre son del cliente.'],
    ['El «patch management» en AWS se considera un control…', ['Heredado', 'Compartido', 'Exclusivo del cliente', 'Inexistente'], 1, 'AWS parchea la infraestructura; el cliente, el SO invitado y las aplicaciones.'],
    ['Según la Ley N.° 8968, quien decide sobre la finalidad y el tratamiento de los datos…', ['Pierde la responsabilidad al usar la nube', 'Sigue siendo responsable aunque subcontrate', 'Es el proveedor siempre', 'Está exento'], 1, 'Subcontratar no transfiere la obligación legal.'],
    ['El modelo «shared fate» de Google Cloud enfatiza…', ['Que el proveedor no tiene deberes', 'Que el proveedor ayuda activamente con guías y valores por defecto seguros', 'Solo SLA financieros', 'La eliminación de IAM'], 1, 'Va más allá del reparto de tareas: el proveedor se involucra en el éxito de seguridad del cliente.']
  ]
};
function initQuiz(el) {
  const id = el.dataset.quiz, Q = QUIZ[id]; if (!Q) return;
  const best = store.get('quiz_' + id, null); let score = 0, answered = 0;
  el.innerHTML = `<h3><i class="bi bi-patch-check-fill text-info"></i> Autoevaluación</h3><p class="small text-secondary">Responda; recibirá retroalimentación inmediata.${best !== null ? ` Mejor resultado: <b>${best}/${Q.length}</b>.` : ''}</p>` +
    Q.map((q, i) => `<div class="q-item" data-i="${i}"><p>${i + 1}. ${q[0]}</p>${q[1].map((o, j) => `<button class="q-opt" data-j="${j}">${o}</button>`).join('')}<div class="q-exp"></div></div>`).join('') + `<div class="q-score mt-3" id="qs_${id}"></div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('.q-opt'); if (!b) return; const it = b.closest('.q-item'), q = Q[+it.dataset.i], j = +b.dataset.j;
    $$('.q-opt', it).forEach((x, k) => { x.disabled = true; if (k === q[2]) x.classList.add('ok'); });
    const ok = j === q[2]; if (!ok) b.classList.add('bad'); else score++;
    Snd.play(ok ? 'ok' : 'bad'); const ex = $('.q-exp', it); ex.style.display = 'block'; ex.textContent = (ok ? '✔ ' : '✘ ') + q[3];
    if (++answered === Q.length) {
      $('#qs_' + id).textContent = `Resultado: ${score} / ${Q.length}`; if (best === null || score > best) store.set('quiz_' + id, score);
      setTimeout(() => Snd.play(score >= Q.length - 1 ? 'done' : 'alert'), 400);
    }
  });
}

/* ---------------------------------------------------------
   9. Arranque
   --------------------------------------------------------- */
function boot() {
  expandAcronyms();
  $$('.topic').forEach((t, i) => { if (!t.id) t.id = 'topic-' + i; });
  buildTOC(); buildGlossary(); initGeneric(); Snd.paint();
  $$('[data-sim]').forEach(el => { const f = SIMS[el.dataset.sim]; if (f) { el.classList.add('sim'); try { f(el); } catch (err) { console.error(err); } } });
  $$('[data-quiz]').forEach(el => { el.classList.add('quiz'); initQuiz(el); });
  initTTS();
  paintProgress(); onScroll();
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
  mermaidSetup(); (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(initMermaid, 50));
  $('#btnReset')?.addEventListener('click', () => { if (confirm('¿Borrar el progreso de lectura y resultados guardados?')) { Object.keys(localStorage).filter(k => k.startsWith('csb_')).forEach(k => localStorage.removeItem(k)); location.reload(); } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
