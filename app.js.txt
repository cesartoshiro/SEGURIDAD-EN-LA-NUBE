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
const GLOSS = Object.assign({}, window.GLOSSARY_ALL || {});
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
   3. Índice (manifest window.BOOK), progreso global, paginación
   --------------------------------------------------------- */
const BOOK = window.BOOK || [];
const PAGE = document.body.dataset.page || 'index';
const chapters = () => $$('.chapter');
let readSet = store.get('read', {}), doneCh = store.get('done', {});
const chPct = c => c.topics.length ? Math.round(c.topics.filter(t => readSet[t.id]).length / c.topics.length * 100) : (readSet[c.id] ? 100 : 0);
function buildTOC() {
  const toc = $('#toc'); if (!toc) return;
  toc.innerHTML = BOOK.map(c => {
    const subs = c.topics.map(t => `<a href="${c.file}#${t.id}" data-t="${t.id}">${esc(t.title)}</a>`).join('');
    return `<div class="toc-ch ${c.id === PAGE ? 'active' : ''}" data-ch="${c.id}"><a href="${c.file}"><span class="n"><i class="bi ${c.icon}"></i></span><span>${c.n !== 'R' ? c.n + '. ' : ''}${esc(c.title)}</span><span class="pct">0%</span></a><div class="toc-sub">${subs}</div></div>`;
  }).join('');
  toc.addEventListener('click', e => { if (e.target.closest('a')) Snd.play('click'); });
  const a = $('.toc-ch.active', toc); if (a) setTimeout(() => a.scrollIntoView({ block: 'nearest' }), 50);
}
function paintProgress() {
  let tot = 0, rd = 0;
  BOOK.forEach(c => {
    const el = $(`.toc-ch[data-ch="${c.id}"]`);
    const pct = chPct(c);
    if (c.topics.length) { tot += c.topics.length; rd += c.topics.filter(t => readSet[t.id]).length; }
    if (!el) return;
    $('.pct', el).textContent = pct + '%';
    el.classList.toggle('done', pct === 100);
    $$('.toc-sub a', el).forEach(a => a.classList.toggle('read', !!readSet[a.dataset.t]));
    if (pct === 100 && c.topics.length && !doneCh[c.id] && c.id === PAGE) {
      doneCh[c.id] = 1; store.set('done', doneCh); Snd.play('done'); toast(`<i class="bi bi-trophy-fill text-warning"></i> Capítulo completado: <b>${esc(c.title)}</b>`);
    }
  });
  const p = tot ? Math.round(rd / tot * 100) : 0;
  const g = $('#globalPct'); if (g) g.textContent = p + '%';
  const b = $('#globalBar'); if (b) b.style.width = p + '%';
}
function toast(html) {
  const box = $('#toasts'); if (!box) return; const t = document.createElement('div');
  t.className = 'toast show align-items-center mb-2'; t.innerHTML = `<div class="d-flex"><div class="toast-body">${html}</div></div>`;
  box.append(t); setTimeout(() => t.remove(), 4500);
}
let ticking = false;
function onScroll() {
  if (ticking) return; ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const h = document.documentElement, max = h.scrollHeight - innerHeight, pr = $('#readProgress i');
    if (pr) pr.style.width = (max > 0 ? scrollY / max * 100 : 0) + '%';
    const actCh = $('.chapter'); let actT = null, changed = false;
    if (actCh) {
      $$('.topic', actCh).forEach(t => {
        const r = t.getBoundingClientRect();
        if (r.top <= 160 && r.bottom > 160) actT = t;
        if (r.bottom < innerHeight * .92 && r.top < innerHeight && !readSet[t.id]) { readSet[t.id] = 1; changed = true; }
      });
      if (!$$('.topic', actCh).length && max > 0 && scrollY / max > .6 && !readSet[actCh.id]) { readSet[actCh.id] = 1; changed = true; }
      $$('.toc-sub a').forEach(a => a.classList.toggle('cur', !!actT && a.dataset.t === actT.id));
    }
    if (changed) { store.set('read', readSet); paintProgress(); }
    const cr = $('#crumb');
    if (cr) cr.innerHTML = actCh ? `<b>${actCh.dataset.n === 'R' ? 'Referencias' : 'Cap. ' + actCh.dataset.n}</b> · ${esc(actCh.dataset.title)}${actT ? ' › ' + esc(actT.dataset.title || '') : ''}` : '<b>Seguridad en la Nube</b> · Libro interactivo';
  });
}
function buildPager() {
  const box = $('#pager'); if (!box) return;
  const i = BOOK.findIndex(c => c.id === PAGE); if (i < 0) return;
  const p = BOOK[i - 1], n = BOOK[i + 1];
  const card = (c, dir) => c ? `<a class="pg ${dir}" href="${c.file}"><i class="bi ${c.icon}"></i><span><small>${dir === 'prev' ? '← Anterior' : 'Siguiente →'}</small><b>${c.n !== 'R' ? c.n + '. ' : ''}${esc(c.title)}</b></span></a>` : `<a class="pg ${dir}" href="index.html"><i class="bi bi-house-door"></i><span><small>Inicio</small><b>Volver al índice</b></span></a>`;
  box.innerHTML = card(p, 'prev') + card(n, 'next');
}
function buildIndex() {
  const grid = $('#chapterGrid'); if (!grid) return;
  grid.innerHTML = BOOK.map((c, k) => `<a class="chapter-card" href="${c.file}" style="--d:${k * 60}ms"><div class="cc-ic"><i class="bi ${c.icon}"></i></div><div class="cc-n">${c.n === 'R' ? 'APA 7' : 'Capítulo ' + c.n}</div><h3>${esc(c.title)}</h3><div class="cc-tag">${esc(c.tag)} · ${c.topics.length ? c.topics.length + ' temas' : 'fuentes'}</div><div class="cc-bar"><i data-id="${c.id}"></i></div></a>`).join('');
  BOOK.forEach(c => { const b = $(`.cc-bar i[data-id="${c.id}"]`); if (b) b.style.width = chPct(c) + '%'; });
  const last = store.get('last', null), bc = $('#btnContinue');
  if (last && bc && BOOK.some(c => c.file === last.file)) { bc.href = last.file + (last.hash || ''); bc.classList.remove('d-none'); $('#btnStart').classList.remove('btn-neon'); $('#btnStart').classList.add('btn-ghost'); }
  $$('[data-count]').forEach(el => {
    const to = +el.dataset.count, suf = el.dataset.suf || '', t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 1400); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + (k === 1 ? suf : ''); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  const term = $('#heroTerm');
  if (term) {
    const L = ['$ aws sts get-caller-identity', '{ "Account": "123456789012", "Arn": "arn:aws:iam::…:role/auditor" }', '$ aws s3api get-public-access-block --bucket datos-clientes', '{ "BlockPublicAcls": true, "RestrictPublicBuckets": true }  ✔', '$ checkov -d infra/ --framework terraform', 'Passed checks: 42, Failed checks: 0  ✔', '# responsabilidad compartida: sus datos, su responsabilidad'];
    let li = 0, ci = 0, out = '';
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { term.textContent = L.join('\n'); } else {
      const tick = () => {
        if (li >= L.length) { setTimeout(() => { li = 0; ci = 0; out = ''; tick(); }, 4000); return; }
        const s = L[li]; ci += s.startsWith('$') ? 1 : 6;
        if (ci >= s.length) { out += s + '\n'; li++; ci = 0; term.textContent = out; return setTimeout(tick, 380); }
        term.textContent = out + s.slice(0, ci) + '▌'; setTimeout(tick, 28);
      }; tick();
    }
  }
  $$('.chapter-card').forEach(c => c.addEventListener('mousemove', e => {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    c.style.transform = `perspective(700px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-4px)`;
  }));
  $$('.chapter-card').forEach(c => c.addEventListener('mouseleave', () => c.style.transform = ''));
}

/* Efectos visuales: aparición al desplazarse + red de nodos de fondo */
function initFX() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js');
  const targets = $$('.topic>h3,.topic h4,.icard,figure.fig,.callout,.sim,.tbl-wrap,.timeline,.takeaways,.quiz,.accordion,.chapter-card,.stat');
  if (reduce || !('IntersectionObserver' in window)) { targets.forEach(t => t.classList.add('in')); }
  else {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: .02 });
    targets.forEach(t => { t.classList.add('reveal'); io.observe(t); });
    setTimeout(() => targets.forEach(t => t.classList.add('in')), 6000);
  }
  const cv = $('#bgfx'); if (!cv || reduce) return;
  const cx = cv.getContext('2d'); let W, H, pts = [];
  const size = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; const n = Math.min(60, Math.round(W * H / 26000)); pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25 })); };
  size(); addEventListener('resize', size);
  const frame = () => {
    if (!document.hidden) {
      cx.clearRect(0, 0, W, H);
      pts.forEach(p => { p.x += p.vx; p.y += p.vy; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1; });
      for (let i = 0; i < pts.length; i++) {
        cx.fillStyle = 'rgba(34,211,238,.55)'; cx.fillRect(pts[i].x, pts[i].y, 2, 2);
        for (let j = i + 1; j < pts.length; j++) { const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, d = dx * dx + dy * dy; if (d < 18000) { cx.strokeStyle = `rgba(59,130,246,${.16 * (1 - d / 18000)})`; cx.beginPath(); cx.moveTo(pts[i].x, pts[i].y); cx.lineTo(pts[j].x, pts[j].y); cx.stroke(); } }
      }
    }
    requestAnimationFrame(frame);
  };
  frame();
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


/* ===== Simulaciones de los capítulos 4–7 ===== */
const meterColor = v => v >= 70 ? '#f87171' : v >= 40 ? '#fbbf24' : '#34d399';
const sel = (k, label, opts) => `<div class="col-md-4 col-sm-6"><label class="small text-secondary">${label}</label><select class="form-select form-select-sm" data-k="${k}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>`;

/* Cap. 4 — Acceso condicional / autenticación adaptativa */
SIMS.login = el => {
  const F = { pwd: ['Solo contraseña', 40], sms: ['Contraseña + SMS', 25], totp: ['Contraseña + TOTP (app)', 12], push: ['Contraseña + notificación push', 10], fido: ['Llave FIDO2 / passkey', 2] };
  el.innerHTML = `<h5>Laboratorio: acceso condicional (autenticación basada en riesgo)</h5><div class="row g-3">
   ${sel('f', 'Factor usado', Object.entries(F).map(([k, v]) => [k, v[0]]))}
   ${sel('d', 'Dispositivo', [['m', 'Gestionado y conforme'], ['u', 'Personal / no gestionado']])}
   ${sel('l', 'Ubicación', [['h', 'Habitual'], ['n', 'País nuevo'], ['a', 'Anonimizador / Tor']])}
   ${sel('t', 'Hora', [['w', 'Horario laboral'], ['n', 'Madrugada']])}
   ${sel('r', 'Rol que intenta ingresar', [['u', 'Usuario estándar'], ['a', 'Administrador']])}</div>
   <div class="mt-3"><div class="d-flex justify-content-between small"><span>Puntuación de riesgo</span><b id="lg_v">0</b></div><div class="meter"><i id="lg_m"></i></div></div><div id="lg_out" class="mt-3"></div>`;
  const run = () => {
    const v = Object.fromEntries($$('select', el).map(s => [s.dataset.k, s.value]));
    let s = F[v.f][1] + (v.d === 'u' ? 20 : 0) + ({ h: 0, n: 25, a: 40 })[v.l] + (v.t === 'n' ? 10 : 0) + (v.r === 'a' ? 15 : 0);
    s = Math.min(100, s); const phish = ['pwd', 'sms', 'totp', 'push'].includes(v.f);
    let d, c, why = [];
    if (s < 25) { d = 'PERMITIR'; c = 'tip'; why.push('Riesgo bajo: acceso sin fricción adicional.'); }
    else if (s < 55) { d = 'EXIGIR MFA RESISTENTE AL PHISHING'; c = 'warn'; why.push('Riesgo medio: solicite un factor más fuerte (FIDO2) o dispositivo conforme.'); }
    else { d = 'BLOQUEAR Y ALERTAR'; c = 'danger'; why.push('Riesgo alto: combine señales anómalas con factor débil; notifique al SOC.'); }
    if (v.f === 'push') why.push('Las notificaciones push sufren «fatiga MFA» (caso Uber 2022): use coincidencia de número.');
    if (v.f === 'sms') why.push('SMS es vulnerable a SIM swapping e interceptación (NIST lo restringe).');
    if (v.f === 'fido') why.push('FIDO2 está ligado al origen: el phishing no puede reenviar la credencial.');
    if (v.r === 'a' && phish) why.push('Administradores: exija factor resistente al phishing siempre.');
    if (v.d === 'u') why.push('Dispositivo no gestionado: limite a sesión web sin descarga, o bloquee.');
    $('#lg_v', el).textContent = s; const m = $('#lg_m', el); m.style.width = s + '%'; m.style.background = meterColor(s);
    $('#lg_out', el).innerHTML = `<div class="callout ${c} m-0"><div class="ttl">Decisión: ${d}</div><ul class="small mb-0">${why.map(x => `<li>${x}</li>`).join('')}</ul></div>`;
  };
  el.addEventListener('change', () => { Snd.play('toggle'); run(); }); run();
};

/* Cap. 4 — Evaluación de políticas IAM */
SIMS.iameval = el => {
  const T = [['id', 'La política de identidad permite la acción', 1], ['rs', 'La política del recurso permite la acción', 0], ['dn', 'Existe un Deny explícito aplicable', 0], ['scp', 'La SCP / política de la organización permite la acción', 1], ['pb', 'Hay un límite de permisos (permission boundary)', 0], ['pa', '… y el límite permite la acción', 1], ['xa', 'Acceso entre cuentas (el recurso está en otra cuenta)', 0], ['mr', 'La política exige MFA', 0], ['mu', '… y la sesión usó MFA', 0]];
  el.innerHTML = `<h5>Evaluador del flujo de decisión de IAM</h5><div class="row g-2">${T.map(([k, l, v]) => `<div class="col-md-6"><label class="switch-row"><span>${l}</span><input type="checkbox" class="form-check-input" data-k="${k}" ${v ? 'checked' : ''}></label></div>`).join('')}</div><ol id="ie_out" class="mt-3 ps-3 small"></ol><div id="ie_res"></div>`;
  const run = () => {
    const v = Object.fromEntries($$('input', el).map(i => [i.dataset.k, i.checked])), S = [];
    let res = null;
    const step = (ok, txt) => { S.push(`<li class="${ok === false ? 'text-danger' : ok === true ? 'text-success' : ''}">${ok === false ? '✘' : ok === true ? '✔' : '•'} ${txt}</li>`); };
    if (v.dn) { step(false, '<b>Deny explícito</b> encontrado: gana siempre sobre cualquier Allow.'); res = 'DENEGADO (Deny explícito)'; }
    else step(true, 'Sin Deny explícito.');
    if (!res) { if (!v.scp) { step(false, 'La SCP no permite la acción: es un techo de permisos para la cuenta.'); res = 'DENEGADO (SCP)'; } else step(true, 'La SCP permite (techo de la organización).'); }
    if (!res) { if (v.pb && !v.pa) { step(false, 'El límite de permisos no incluye la acción.'); res = 'DENEGADO (límite de permisos)'; } else step(true, v.pb ? 'El límite de permisos permite.' : 'Sin límite de permisos.'); }
    if (!res) { if (v.mr && !v.mu) { step(false, 'La condición <code>aws:MultiFactorAuthPresent</code> falla: sesión sin MFA.'); res = 'DENEGADO (condición MFA)'; } else step(true, v.mr ? 'Condición MFA satisfecha.' : 'Sin condición de MFA.'); }
    if (!res) {
      if (v.xa) { if (v.id && v.rs) { res = 'PERMITIDO'; step(true, 'Entre cuentas se requieren <b>ambos</b> permisos: identidad Y recurso.'); } else { res = 'DENEGADO (implícito)'; step(false, 'Entre cuentas se requieren ambos Allow (identidad Y recurso); falta uno.'); } }
      else if (v.id || v.rs) { res = 'PERMITIDO'; step(true, 'Misma cuenta: basta un Allow (identidad O recurso).'); }
      else { res = 'DENEGADO (implícito)'; step(false, 'Sin ningún Allow: <b>denegación implícita</b> por defecto.'); }
    }
    $('#ie_out', el).innerHTML = S.join('');
    const ok = res.startsWith('PERMITIDO');
    $('#ie_res', el).innerHTML = `<div class="callout ${ok ? 'tip' : 'danger'} m-0"><div class="ttl">Resultado: ${res}</div><p class="small mb-0">Orden lógico: Deny explícito → SCP → límite de permisos → condiciones → Allow.</p></div>`;
  };
  el.addEventListener('change', () => { Snd.play('toggle'); run(); }); run();
};

/* Generic: lista de verificación ponderada con JSON incrustado */
SIMS.checklist = el => {
  const sc = el.querySelector('script[type="application/json"]'); let cfg;
  try { cfg = JSON.parse(sc.textContent); } catch { return; }
  const id = 'ck' + Math.random().toString(36).slice(2, 7), tot = cfg.items.reduce((a, i) => a + i[1], 0);
  el.innerHTML = `<h5><i class="bi ${cfg.icon || 'bi-check2-square'}"></i> ${esc(cfg.title)}</h5>${cfg.items.map((it, k) => `<label class="switch-row"><span>${esc(it[0])}</span><input type="checkbox" class="form-check-input" data-w="${it[1]}"></label>`).join('')}<div class="d-flex justify-content-between small mt-3"><span>Madurez</span><b id="${id}_v">0%</b></div><div class="meter"><i id="${id}_m"></i></div><p class="small mt-2 mb-0" id="${id}_t"></p>`;
  el.addEventListener('change', () => {
    const s = $$('input:checked', el).reduce((a, i) => a + +i.dataset.w, 0), p = Math.round(s / tot * 100);
    $('#' + id + '_v', el).textContent = p + '%'; const m = $('#' + id + '_m', el); m.style.width = p + '%'; m.style.background = p >= 80 ? '#34d399' : p >= 50 ? '#fbbf24' : '#f87171';
    $('#' + id + '_t', el).textContent = p >= 90 ? '¡Excelente! Siga con revisiones periódicas y automatización.' : p >= 80 ? 'Sólido: cierre las brechas restantes y mida con indicadores.' : p >= 50 ? 'En progreso: priorice los controles con mayor peso.' : 'Riesgo alto: comience por lo básico (MFA, registros, mínimo privilegio).';
    Snd.play(p >= 80 ? 'ok' : 'toggle');
  });
};

/* Cap. 5 — SHA-256 y AES-GCM reales con SubtleCrypto */
SIMS.webcrypto = el => {
  el.innerHTML = `<h5>Laboratorio de criptografía real (Web Crypto API)</h5>
  <label class="small text-secondary">Mensaje</label><input class="form-control" id="wc_in" value="Transferir $100 a la cuenta 1234" spellcheck="false">
  <div class="row g-3 mt-1"><div class="col-lg-6"><div class="small text-secondary">SHA-256 del mensaje</div><div class="term" id="wc_h1" style="min-height:0"></div></div>
  <div class="col-lg-6"><div class="small text-secondary">SHA-256 con UN carácter cambiado (efecto avalancha)</div><div class="term" id="wc_h2" style="min-height:0"></div></div></div>
  <p class="small mt-2" id="wc_av"></p><hr style="border-color:var(--line)">
  <div class="d-flex flex-wrap gap-2"><button class="btn-neon" id="wc_enc">Cifrar con AES-256-GCM</button><button class="btn-neon" id="wc_dec" disabled>Descifrar</button><button class="btn-neon" id="wc_tam" disabled>Alterar 1 bit y descifrar</button></div>
  <div class="term mt-2" id="wc_out" style="min-height:90px">// Pulse «Cifrar» para generar una clave aleatoria de 256 bits en este navegador.</div>`;
  if (!(window.crypto && crypto.subtle)) { $('#wc_out', el).innerHTML = '<span class="err">Web Crypto requiere un contexto seguro (https o localhost).</span>'; return; }
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), enc = new TextEncoder(), dec = new TextDecoder();
  const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  const bits = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
  const upd = async () => {
    const m = $('#wc_in', el).value, m2 = m.length ? m.slice(0, -1) + String.fromCharCode(m.charCodeAt(m.length - 1) ^ 1) : 'x';
    const [a, b] = await Promise.all([sha(m), sha(m2)]);
    $('#wc_h1', el).innerHTML = `<span class="ok">${a}</span>`; $('#wc_h2', el).innerHTML = `<span class="wr">${b}</span>`;
    $('#wc_av', el).innerHTML = `Bits distintos: <b>${bits(a, b)}</b> de 256 (≈ 50 % esperado). Un cambio mínimo altera por completo el resumen: por eso los hashes detectan manipulación (integridad).`;
  };
  $('#wc_in', el).addEventListener('input', upd); upd();
  let key, iv, ct; const out = $('#wc_out', el);
  $('#wc_enc', el).onclick = async () => {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); iv = crypto.getRandomValues(new Uint8Array(12));
    ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode($('#wc_in', el).value)));
    out.innerHTML = `<span class="dim">clave (256 bits): </span>${hex(await crypto.subtle.exportKey('raw', key))}\n<span class="dim">IV/nonce (96 bits, único por cifrado): </span>${hex(iv)}\n<span class="dim">texto cifrado + etiqueta GCM: </span><span class="ok">${hex(ct)}</span>`;
    out.style.whiteSpace = 'pre-wrap'; $('#wc_dec', el).disabled = false; $('#wc_tam', el).disabled = false; Snd.play('ok');
  };
  const tryDec = async (c, label) => {
    try { const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, c); out.innerHTML += `\n<span class="ok">✔ ${label}: «${esc(dec.decode(p))}»</span>`; Snd.play('ok'); }
    catch { out.innerHTML += `\n<span class="err">✘ ${label}: la etiqueta de autenticación NO coincide → datos alterados, descifrado rechazado (integridad autenticada).</span>`; Snd.play('bad'); }
  };
  $('#wc_dec', el).onclick = () => tryDec(ct, 'Descifrado correcto');
  $('#wc_tam', el).onclick = () => { const c = ct.slice(); c[0] ^= 1; tryDec(c, 'Texto alterado'); };
};

/* Cap. 5 — Cifrado de sobre (envelope encryption) */
SIMS.envelope = el => {
  const A = [
    ['1 · La app pide una clave de datos', 'App → KMS: <code>GenerateDataKey(CMK)</code>', 'app,kms'],
    ['2 · KMS devuelve dos copias de la DEK', 'KMS → App: DEK en <b>claro</b> + DEK <b>cifrada</b> con la CMK. La CMK nunca sale de KMS/HSM.', 'kms,app'],
    ['3 · La app cifra los datos localmente', 'App usa la DEK en claro (AES-256-GCM) para cifrar el archivo.', 'app'],
    ['4 · Se descarta la DEK en claro', 'La DEK en claro se borra de memoria; solo queda la DEK cifrada.', 'app'],
    ['5 · Se almacena el paquete', 'App → Almacenamiento: datos cifrados + DEK cifrada (metadatos).', 'app,sto'],
    ['6 · Para leer: se descifra la DEK', 'App → KMS: <code>Decrypt(DEK cifrada)</code>. KMS valida IAM + política de la clave y registra en CloudTrail.', 'app,kms'],
    ['7 · Se descifran los datos', 'La app usa la DEK recuperada para descifrar y vuelve a descartarla.', 'app']];
  el.innerHTML = `<h5>Cifrado de sobre paso a paso</h5><div class="env-diag"><div class="env-n" data-n="app"><i class="bi bi-app-indicator"></i>Aplicación</div><div class="env-n" data-n="kms"><i class="bi bi-key"></i>KMS / HSM<small>CMK</small></div><div class="env-n" data-n="sto"><i class="bi bi-database-lock"></i>Almacenamiento<small>datos + DEK cifrada</small></div></div><div class="callout def mt-3 mb-2" id="ev_t"></div><div class="d-flex gap-2"><button class="btn-neon sm" id="ev_p">← Anterior</button><button class="btn-neon sm" id="ev_n">Siguiente →</button><span class="small text-secondary ms-auto align-self-center" id="ev_c"></span></div><p class="small text-secondary mt-2 mb-0"><b>Ventaja:</b> la clave maestra es pequeña y protegida; los datos masivos se cifran localmente (rápido) y rotar la CMK solo reenvuelve las DEK.</p>`;
  let i = 0; const draw = () => { const [t, d, n] = A[i]; $('#ev_t', el).innerHTML = `<div class="ttl">${t}</div>${d}`; $$('.env-n', el).forEach(x => x.classList.toggle('on', n.split(',').includes(x.dataset.n))); $('#ev_c', el).textContent = `${i + 1}/${A.length}`; };
  $('#ev_n', el).onclick = () => { i = (i + 1) % A.length; Snd.play('click'); draw(); }; $('#ev_p', el).onclick = () => { i = (i + A.length - 1) % A.length; Snd.play('click'); draw(); }; draw();
};

/* Cap. 5 — Clasificación de datos */
SIMS.classify = el => {
  const L = ['Público', 'Interno', 'Confidencial', 'Restringido'];
  const C = [['Folleto comercial publicado en el sitio web', 0, 'Sin cifrado obligatorio; integridad y disponibilidad.'], ['Directorio telefónico interno de la empresa', 1, 'Acceso autenticado, cifrado en tránsito.'], ['Contratos con clientes y precios', 2, 'Cifrado en reposo con CMK, acceso por rol y registro de acceso.'], ['Número de tarjeta (PAN) de clientes', 3, 'PCI DSS: cifrado/tokenización, segmentación, HSM, acceso mínimo y registros inmutables.'], ['Expedientes médicos de pacientes', 3, 'Dato sensible (Ley 8968): cifrado con claves propias, DLP, auditoría y minimización.'], ['Código fuente propietario', 2, 'Repositorio privado, escaneo de secretos, acceso por rol.'], ['Claves privadas y secretos de producción', 3, 'Gestor de secretos / HSM, rotación, jamás en repositorios.'], ['Nombre y correo de contacto de clientes (CR)', 2, 'Dato personal: consentimiento, finalidad, cifrado y derechos ARCO.']];
  let i = 0, ok = 0;
  const draw = () => {
    if (i >= C.length) { el.innerHTML = `<h5>Clasificación de datos</h5><p class="q-score">${ok} / ${C.length}</p><button class="btn-neon" id="cl_r">Reintentar</button>`; $('#cl_r', el).onclick = () => { i = 0; ok = 0; draw(); }; Snd.play(ok >= 6 ? 'done' : 'alert'); return; }
    el.innerHTML = `<h5>Clasifique el dato</h5><div class="game-card"><div class="small text-secondary">Dato ${i + 1} de ${C.length}</div><div class="sc">${C[i][0]}</div><div class="game-btns">${L.map((l, k) => `<button class="btn-neon" data-k="${k}">${l}</button>`).join('')}</div><div id="cl_f" class="mt-3 small"></div></div>`;
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b) return; const q = C[i], good = +b.dataset.k === q[1];
    $$('button[data-k]', el).forEach(x => x.disabled = true); if (good) ok++; Snd.play(good ? 'ok' : 'bad');
    $('#cl_f', el).innerHTML = `<span class="${good ? 'text-success' : 'text-danger'}"><b>${good ? '✔ Correcto' : '✘ Era: ' + L[q[1]]}</b></span> — ${q[2]}<div class="mt-2"><button class="btn-neon sm" id="cl_n">Siguiente →</button></div>`;
    $('#cl_n', el).onclick = () => { i++; draw(); };
  });
  draw();
};

/* Cap. 6 — Reglas de firewall (Security Group) */
SIMS.fwtest = el => {
  const R = [['443 desde cualquier origen (HTTPS)', 443, 'any', 0], ['22 (SSH) desde cualquier origen', 22, 'any', 1], ['22 (SSH) solo desde 10.0.0.0/8 (red corporativa)', 22, 'adm', 0], ['3306 (MySQL) solo desde el nivel de aplicación', 3306, 'app', 0], ['Todo el tráfico desde cualquier origen (any/any)', 0, 'any', 1]];
  const SRC = { net: ['Internet (203.0.113.5)', 'any'], adm: ['Administrador (10.0.5.9)', 'adm'], app: ['Servidor de aplicación (10.0.2.20)', 'app'] };
  el.innerHTML = `<h5>Firewall: reglas de entrada y probador de paquetes</h5><div class="row g-3"><div class="col-lg-7">${R.map((r, k) => `<label class="switch-row"><span>${r[0]} ${r[3] ? '<span class="pill bad">peligrosa</span>' : ''}</span><input type="checkbox" class="form-check-input" data-r="${k}" ${k < 1 || k === 3 ? 'checked' : ''}></label>`).join('')}</div>
  <div class="col-lg-5"><label class="small text-secondary">Origen</label><select class="form-select form-select-sm mb-2" id="fw_s">${Object.entries(SRC).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select><label class="small text-secondary">Puerto destino</label><select class="form-select form-select-sm mb-2" id="fw_p">${[22, 443, 3306, 3389].map(p => `<option>${p}</option>`).join('')}</select><button class="btn-neon" id="fw_go">Enviar paquete</button></div></div><div id="fw_o" class="mt-3"></div><div id="fw_w" class="mt-2"></div>`;
  const warn = () => { const on = $$('[data-r]', el).filter(i => i.checked).map(i => +i.dataset.r), w = on.filter(k => R[k][3]).map(k => R[k][0]); $('#fw_w', el).innerHTML = w.length ? `<div class="callout danger m-0"><div class="ttl">Reglas peligrosas activas</div><ul class="small mb-0">${w.map(x => `<li>${x}</li>`).join('')}</ul><p class="small mt-2 mb-0">Exponer SSH/RDP a Internet invita a fuerza bruta; use Session Manager / bastión / VPN.</p></div>` : '<div class="callout tip m-0"><div class="ttl">Sin reglas peligrosas</div><p class="small mb-0">Principio de mínimo privilegio aplicado.</p></div>'; };
  el.addEventListener('change', e => { if (e.target.dataset.r !== undefined) { Snd.play('toggle'); warn(); } });
  $('#fw_go', el).onclick = () => {
    const on = $$('[data-r]', el).filter(i => i.checked).map(i => R[+i.dataset.r]), s = SRC[$('#fw_s', el).value][1], p = +$('#fw_p', el).value;
    const hit = on.find(r => (r[1] === 0 || r[1] === p) && (r[2] === 'any' || r[2] === s || (r[2] === 'adm' && s === 'app' && false)));
    const ok = !!hit; Snd.play(ok ? (hit[3] ? 'alert' : 'ok') : 'bad');
    $('#fw_o', el).innerHTML = ok ? `<div class="callout ${hit[3] ? 'warn' : 'tip'} m-0"><div class="ttl">PERMITIDO por la regla: ${hit[0]}</div><p class="small mb-0">${hit[3] ? 'Permitido, pero la regla es demasiado amplia.' : 'Tráfico legítimo conforme al diseño.'} Los Security Groups son <b>con estado</b>: la respuesta vuelve sin otra regla.</p></div>` : `<div class="callout danger m-0"><div class="ttl">DENEGADO (denegación implícita)</div><p class="small mb-0">Ninguna regla coincide. Por defecto, todo lo no permitido se bloquea.</p></div>`;
  };
  warn();
};

/* Cap. 6 — Caza de eventos sospechosos en CloudTrail */
SIMS.loghunt = el => {
  const E = [['14:02 · ConsoleLogin · usuario: ana.dev · país: Costa Rica · MFA: sí', 0, 'Inicio de sesión habitual con MFA.'], ['02:17 · ConsoleLogin · usuario: contabilidad · país: nuevo país · MFA: no', 1, 'Acceso anómalo (país y hora) sin MFA: posible credencial robada.'], ['02:21 · CreateAccessKey · usuario: contabilidad · para: admin-root-svc', 1, 'Creación de claves para un administrador por un usuario inusual: persistencia/escalada.'], ['09:45 · AssumeRole · principal: pipeline-ci · rol: deploy-staging', 0, 'Automatización legítima con rol temporal.'], ['02:30 · StopLogging · trail: org-trail · usuario: contabilidad', 1, 'Desactivar el registro es evasión de defensa clásica (alerta crítica).'], ['03:05 · PutBucketPolicy · bucket: datos-clientes · Principal: "*"', 1, 'Política pública sobre un bucket sensible: exfiltración probable.'], ['10:12 · ListBuckets · usuario: dev.carlos', 0, 'Lectura de rutina de un desarrollador.'], ['03:40 · RunInstances ×60 · región: ap-southeast-3 (no usada)', 1, 'Cientos de instancias en región sin uso: probable criptominería.']];
  const marked = new Set();
  el.innerHTML = `<h5>Caza de amenazas: marque los eventos sospechosos</h5><p class="small text-secondary">Revise estos registros estilo CloudTrail. Seleccione los que investigaría de inmediato.</p>${E.map((e, k) => `<label class="switch-row"><span class="mono" style="font-family:var(--f-mono);font-size:.78rem">${esc(e[0])}</span><input type="checkbox" class="form-check-input" data-k="${k}"></label>`).join('')}<div class="mt-3"><button class="btn-neon" id="lh_go">Evaluar</button></div><div id="lh_o" class="mt-3"></div>`;
  $('#lh_go', el).onclick = () => {
    let ok = 0, bad = 0; const rows = E.map((e, k) => { const c = $(`[data-k="${k}"]`, el).checked, g = c === !!e[1]; g ? ok++ : bad++; return `<li class="${g ? 'text-success' : 'text-danger'}">${g ? '✔' : '✘'} ${e[1] ? '<b>Sospechoso</b>' : 'Benigno'} — ${e[2]}</li>`; });
    $('#lh_o', el).innerHTML = `<div class="callout ${bad === 0 ? 'tip' : 'warn'} m-0"><div class="ttl">Aciertos: ${ok} / ${E.length}</div><ul class="small mb-0">${rows.join('')}</ul></div>`; Snd.play(bad === 0 ? 'done' : 'alert');
  };
};

/* Cap. 6 — Orden de un plan de respuesta a incidentes */
SIMS.irplaybook = el => {
  const S = ['Triage: confirmar y clasificar el incidente', 'Contener: revocar claves y sesiones, aislar recursos', 'Preservar evidencia: instantáneas y registros', 'Determinar alcance con CloudTrail y registros', 'Erradicar persistencia: roles, claves, funciones', 'Recuperar y rotar todos los secretos expuestos', 'Notificar a legal, dirección y a PRODHAB si hay datos personales', 'Lecciones aprendidas y mejora de controles'];
  const order = S.map((s, i) => [s, i]).sort(() => Math.random() - .5); let pick = [];
  const draw = () => {
    el.innerHTML = `<h5>Respuesta a incidentes: ordene las acciones</h5><p class="small text-secondary">Una clave de acceso de un administrador apareció en un repositorio público. Pulse las acciones en el orden correcto.</p><div class="d-grid gap-2">${order.map(([s, i]) => `<button class="q-opt ${pick.includes(i) ? 'ok' : ''}" data-i="${i}" ${pick.includes(i) ? 'disabled' : ''}>${pick.includes(i) ? (pick.indexOf(i) + 1) + '. ' : ''}${s}</button>`).join('')}</div><div id="ir_o" class="mt-3"></div><button class="btn-neon sm mt-2" id="ir_r">Reiniciar</button>`;
    $('#ir_r', el).onclick = () => { pick = []; order.sort(() => Math.random() - .5); draw(); };
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('.q-opt[data-i]'); if (!b || b.disabled) return; pick.push(+b.dataset.i); Snd.play('click'); draw();
    if (pick.length === S.length) {
      const good = pick.filter((v, k) => v === k).length;
      $('#ir_o', el).innerHTML = `<div class="callout ${good === S.length ? 'tip' : 'warn'} m-0"><div class="ttl">Coincidencias con el orden recomendado: ${good} / ${S.length}</div><ol class="small mb-0">${S.map(s => `<li>${s}</li>`).join('')}</ol><p class="small mt-2 mb-0">Nota: el orden real puede solaparse (p. ej., preservar evidencia mientras se contiene), pero contener antes de investigar a fondo limita el daño.</p></div>`; Snd.play(good >= 6 ? 'done' : 'alert');
    }
  });
  draw();
};

/* Cap. 7 — ¿Qué norma aplica? */
SIMS.applicable = el => {
  const Q = [['cr', 'Trato datos personales de personas en Costa Rica'], ['eu', 'Ofrezco servicios o monitoreo a residentes de la Unión Europea'], ['card', 'Almaceno, proceso o transmito datos de tarjetas de pago'], ['fin', 'Soy entidad financiera supervisada por SUGEF'], ['hlt', 'Manejo información de salud de pacientes en EE. UU.'], ['saas', 'Vendo un servicio SaaS a empresas que piden confianza'], ['fed', 'Quiero vender a agencias del gobierno federal de EE. UU.'], ['pub', 'Soy una institución del sector público costarricense'], ['proc', 'Actúo como procesador de datos personales en nube pública']];
  const N = { cr: [['Ley N.° 8968 y su reglamento (PRODHAB)', 'Consentimiento, medidas de seguridad, transferencias y derechos del titular.']], eu: [['GDPR', 'Alcance extraterritorial; base legal, DPA con proveedores, notificación de brechas en 72 h.']], card: [['PCI DSS v4.0', 'Segmentar el entorno de datos de tarjetas, cifrar/tokenizar, registrar y evaluar.']], fin: [['SUGEF 14-17', 'Gobierno de TI, gestión de riesgos de terceros y de la nube, continuidad.'], ['ISO/IEC 27001 / NIST CSF', 'Marcos de referencia para estructurar el programa.']], hlt: [['HIPAA', 'Acuerdo de socio comercial (BAA) y salvaguardas para información de salud protegida.']], saas: [['SOC 2 Tipo II / ISO/IEC 27001', 'Evidencia independiente que sus clientes solicitarán.'], ['CSA STAR', 'Transparencia específica de nube (CAIQ).']], fed: [['FedRAMP / NIST SP 800-53', 'Autorización y línea base de controles para servicios cloud federales.']], pub: [['Ley N.° 9048 y lineamientos del MICITT', 'Delitos informáticos y gobernanza digital; verifique directrices de contratación.']], proc: [['ISO/IEC 27018 y 27017', 'Protección de datos personales y controles cloud para el proveedor.'], ['ISO/IEC 27701', 'Sistema de gestión de privacidad.']] };
  el.innerHTML = `<h5>Asistente: ¿qué normas le aplican?</h5><div class="row g-1">${Q.map(([k, t]) => `<div class="col-lg-6"><label class="switch-row"><span>${t}</span><input type="checkbox" class="form-check-input" data-k="${k}"></label></div>`).join('')}</div><div id="ap_o" class="mt-3"></div>`;
  const run = () => {
    const sel = $$('input:checked', el).map(i => i.dataset.k), list = sel.flatMap(k => N[k]);
    $('#ap_o', el).innerHTML = list.length ? `<div class="callout norm m-0"><div class="ttl">Normas a revisar (${list.length})</div><ul class="small mb-0">${list.map(([n, d]) => `<li><b>${n}</b> — ${d}</li>`).join('')}</ul></div><p class="small text-secondary mt-2 mb-0">Orientación didáctica; confirme el alcance con su asesor legal y de cumplimiento.</p>` : '<p class="small text-secondary">Marque las condiciones que describen su organización.</p>';
  };
  el.addEventListener('change', () => { Snd.play('toggle'); run(); }); run();
};

/* Cap. 7 — Madurez NIST CSF 2.0 (radar) */
SIMS.maturity = el => {
  const F = ['Gobernar', 'Identificar', 'Proteger', 'Detectar', 'Responder', 'Recuperar'], V = [2, 3, 3, 2, 2, 1];
  el.innerHTML = `<h5>Autodiagnóstico de madurez (NIST CSF 2.0)</h5><div class="row g-3"><div class="col-lg-5">${F.map((f, i) => `<div class="mb-2"><div class="d-flex justify-content-between small"><span>${f}</span><b id="mt_${i}">${V[i]}</b></div><input type="range" class="form-range" min="1" max="5" value="${V[i]}" data-i="${i}"></div>`).join('')}<p class="small text-secondary mb-0">1 = inicial · 3 = definido · 5 = optimizado. La línea punteada es la meta (4).</p></div><div class="col-lg-7"><canvas id="mt_c" height="250"></canvas><div id="mt_o" class="small mt-2"></div></div></div>`;
  const ch = makeChart('mt_c', { type: 'radar', data: { labels: F, datasets: [{ label: 'Actual', data: V.slice(), borderColor: '#22d3ee', backgroundColor: '#22d3ee33', pointBackgroundColor: '#22d3ee' }, { label: 'Meta', data: F.map(() => 4), borderColor: '#34d399', borderDash: [5, 5], pointRadius: 0, backgroundColor: 'transparent' }] }, options: { scales: { r: { min: 0, max: 5, ticks: { stepSize: 1, backdropColor: 'transparent' }, grid: { color: '#1e2d4a' }, angleLines: { color: '#1e2d4a' }, pointLabels: { color: '#c3cfe6' } } } } });
  const run = () => { if (ch) { ch.data.datasets[0].data = V.slice(); ch.update(); } const m = Math.min(...V), w = F.filter((f, i) => V[i] === m); $('#mt_o', el).innerHTML = `Promedio: <b>${(V.reduce((a, b) => a + b, 0) / 6).toFixed(1)}</b>. Mayor brecha: <b>${w.join(', ')}</b> (nivel ${m}) → priorícela en la hoja de ruta.`; };
  el.addEventListener('input', e => { const i = e.target.dataset.i; if (i === undefined) return; V[i] = +e.target.value; $('#mt_' + i, el).textContent = V[i]; run(); }); run();
};

/* Cap. 7 — Registro de riesgos: inherente vs residual */
SIMS.riskreg = el => {
  const R = [['Bucket público con datos personales', 4, 5, 70], ['Credenciales robadas sin MFA', 4, 5, 60], ['Caída regional del proveedor', 2, 4, 30], ['Ransomware sobre respaldos', 3, 5, 40], ['Incumplimiento contractual de un subencargado', 3, 3, 20]];
  const cols = v => v >= 16 ? '#f87171' : v >= 10 ? '#fb923c' : v >= 5 ? '#fbbf24' : '#34d399';
  el.innerHTML = `<h5>Registro de riesgos: inherente → residual</h5><div class="tbl-wrap"><table class="t"><thead><tr><th>Riesgo</th><th>P×I</th><th>Eficacia de controles</th><th>Residual</th><th>Tratamiento</th></tr></thead><tbody>${R.map((r, k) => `<tr data-k="${k}"><td>${r[0]}</td><td>${r[1]}×${r[2]} = <b>${r[1] * r[2]}</b></td><td style="min-width:150px"><input type="range" class="form-range" min="0" max="90" step="5" value="${r[3]}"> <span class="small">${r[3]}%</span></td><td class="res"></td><td class="tr small"></td></tr>`).join('')}</tbody></table></div><div id="rr_o" class="small"></div>`;
  const run = () => {
    let a = 0, b = 0;
    $$('tbody tr', el).forEach(tr => {
      const r = R[+tr.dataset.k], e = +$('input', tr).value; $('span', tr.children[2]).textContent = e + '%';
      const inh = r[1] * r[2], res = Math.round(inh * (1 - e / 100) * 10) / 10; a += inh; b += res;
      const c = $('.res', tr); c.innerHTML = `<b style="color:${cols(res)}">${res}</b>`;
      $('.tr', tr).textContent = res >= 12 ? 'Mitigar más / evitar' : res >= 6 ? 'Mitigar o transferir' : 'Aceptar y monitorear';
    });
    $('#rr_o', el).innerHTML = `Riesgo total inherente: <b>${a}</b> → residual: <b>${b.toFixed(1)}</b> (reducción ${Math.round((1 - b / a) * 100)} %). Un riesgo residual por encima del apetito requiere más controles, transferencia o aprobación formal de la dirección.`;
  };
  el.addEventListener('input', run); run();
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
  ,c4: [
    ['La federación (SAML / OIDC) permite…', ['Compartir la contraseña entre nubes', 'Usar un proveedor de identidad central para acceder a varios servicios sin credenciales propias en cada uno', 'Eliminar la autorización', 'Cifrar discos'], 1, 'El IdP autentica y emite aserciones o tokens que el servicio confía.'],
    ['¿Qué factor resiste mejor el phishing?', ['SMS', 'Código TOTP', 'Notificación push simple', 'Llave FIDO2 / passkey'], 3, 'FIDO2 vincula la credencial al origen legítimo.'],
    ['En la evaluación de políticas, ¿qué prevalece?', ['El Allow más específico', 'El Deny explícito', 'La política más reciente', 'La del recurso'], 1, 'Un Deny explícito siempre gana.'],
    ['Una SCP de una organización…', ['Otorga permisos a usuarios', 'Define el techo máximo de permisos de las cuentas', 'Cifra datos', 'Reemplaza el MFA'], 1, 'Las SCP no otorgan permisos; limitan lo que se puede conceder.'],
    ['Mejor práctica para cargas de trabajo en la nube:', ['Claves de acceso de larga duración en el código', 'Roles con credenciales temporales', 'Compartir un usuario administrador', 'Contraseñas en variables públicas'], 1, 'Los roles emiten credenciales temporales y rotadas automáticamente.'],
    ['El principio de mínimo privilegio significa…', ['Dar acceso total y auditar luego', 'Conceder solo los permisos necesarios y por el tiempo necesario', 'Usar una sola cuenta', 'Desactivar los registros'], 1, 'Reduce el radio de impacto de una credencial comprometida.']
  ],
  c5: [
    ['El cifrado simétrico (p. ej., AES) se caracteriza por…', ['Usar un par de claves pública y privada', 'Usar la misma clave para cifrar y descifrar', 'Ser irreversible', 'No necesitar claves'], 1, 'Es rápido y adecuado para grandes volúmenes de datos.'],
    ['En el cifrado de sobre, la DEK se protege con…', ['Una contraseña de usuario', 'La clave maestra (CMK) de KMS', 'Nada: queda en claro', 'El hash del archivo'], 1, 'La DEK se almacena cifrada ("envuelta") por la CMK.'],
    ['Un hash como SHA-256 sirve principalmente para…', ['Confidencialidad', 'Integridad', 'Anonimato', 'Compresión'], 1, 'Detecta modificaciones; no es reversible.'],
    ['AES-GCM además de cifrar proporciona…', ['Compresión', 'Autenticación de integridad (etiqueta)', 'Firma digital', 'Anonimato de la IP'], 1, 'Si el texto cifrado se altera, el descifrado falla.'],
    ['Con BYOK / CMK propia el cliente…', ['Cede todo control al proveedor', 'Controla la política, rotación y revocación de su clave', 'Elimina la necesidad de IAM', 'Evita el cumplimiento'], 1, 'Mayor control y capacidad de revocar el acceso.'],
    ['Un riesgo de la criptografía poscuántica «cosechar ahora, descifrar después» afecta sobre todo a…', ['Datos de vida corta', 'Datos con confidencialidad de largo plazo', 'Contenido público', 'Nombres de dominio'], 1, 'Por eso se planifica la transición a algoritmos resistentes (FIPS 203/204/205).']
  ],
  c6: [
    ['Los Security Groups de AWS son…', ['Sin estado', 'Con estado y solo de permiso (allow)', 'Un WAF', 'Un IDS'], 1, 'No tienen reglas de denegación; lo no permitido se deniega.'],
    ['Exponer SSH (22) a 0.0.0.0/0 es…', ['Una buena práctica', 'Una configuración riesgosa; use bastión, VPN o Session Manager', 'Obligatorio', 'Irrelevante'], 1, 'Invita a escaneos y fuerza bruta.'],
    ['Para registros de auditoría confiables conviene…', ['Guardarlos en la misma cuenta que los recursos sin protección', 'Centralizarlos en una cuenta separada con inmutabilidad', 'Borrarlos pronto', 'No registrar eventos de gestión'], 1, 'Dificulta que un atacante borre sus huellas.'],
    ['El evento StopLogging inesperado indica…', ['Mantenimiento seguro', 'Posible evasión de defensas', 'Mejor rendimiento', 'Nada'], 1, 'Desactivar el registro es una técnica clásica de evasión.'],
    ['En respuesta a incidentes, tras la detección lo prioritario es…', ['Publicar en redes', 'Contener y preservar evidencia', 'Reiniciar todo', 'Ignorar'], 1, 'Limitar el daño sin destruir pruebas.'],
    ['Un CSPM sirve para…', ['Cifrar tráfico', 'Detectar errores de configuración y desviaciones de la postura', 'Reemplazar el SIEM', 'Facturar'], 1, 'Evalúa continuamente cuentas y recursos contra una línea base.']
  ],
  c7: [
    ['ISO/IEC 27001 es…', ['Una ley de Costa Rica', 'Un estándar certificable de SGSI', 'Un informe SOC', 'Un servicio de AWS'], 1, 'Establece un sistema de gestión de seguridad de la información.'],
    ['SOC 2 Tipo II evalúa…', ['El diseño de controles en un instante', 'La eficacia operativa de controles durante un periodo', 'Solo datos de tarjetas', 'La ley 8968'], 1, 'El Tipo I evalúa el diseño; el II, la operación en el tiempo.'],
    ['La Ley N.° 8968 regula…', ['Delitos informáticos', 'La protección de datos personales', 'Firmas digitales', 'Telecomunicaciones'], 1, 'Protección de la persona frente al tratamiento de sus datos personales.'],
    ['Que su proveedor cloud tenga ISO 27001 implica…', ['Que su aplicación ya cumple', 'Que cubre su infraestructura, pero usted debe cumplir sus propios controles', 'Que no necesita auditoría', 'Que no hay riesgos'], 1, 'El cumplimiento es compartido: lea el alcance y los CUEC.'],
    ['Las cuatro opciones de tratamiento del riesgo son…', ['Ignorar, ocultar, borrar, olvidar', 'Mitigar, transferir, aceptar, evitar', 'Cifrar, firmar, hashear, copiar', 'Detectar, responder, recuperar, ignorar'], 1, 'Se elige según el apetito de riesgo.'],
    ['«Compliance as code» consiste en…', ['Escribir políticas en papel', 'Codificar reglas y evaluarlas continuamente de forma automática', 'Contratar más auditores', 'Cifrar el código'], 1, 'Detecta la deriva de configuración y genera evidencia continua.']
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
  buildTOC(); buildGlossary(); initGeneric(); Snd.paint(); buildPager(); buildIndex();
  const ch0 = $('.chapter'); if (ch0 && PAGE !== 'index') store.set('last', { page: PAGE, file: location.pathname.split('/').pop() || (PAGE + '.html') });
  $$('[data-sim]').forEach(el => { const f = SIMS[el.dataset.sim]; if (f) { el.classList.add('sim'); try { f(el); } catch (err) { console.error(err); } } });
  $$('[data-quiz]').forEach(el => { el.classList.add('quiz'); initQuiz(el); });
  initTTS(); initFX();
  paintProgress(); onScroll();
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
  mermaidSetup(); (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(initMermaid, 50));
  $('#btnReset')?.addEventListener('click', () => { if (confirm('¿Borrar el progreso de lectura y resultados guardados?')) { Object.keys(localStorage).filter(k => k.startsWith('csb_')).forEach(k => localStorage.removeItem(k)); location.reload(); } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
