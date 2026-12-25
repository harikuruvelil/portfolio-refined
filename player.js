/* The CD player and what it drives: the music, one working figure per project, the mixer and the speaker.
   The teardown is plain CSS (position: sticky), so it moves exactly as smoothly as the page scrolls.
   Figures are drawn only while on screen, and hold still under reduced motion until touched. */
{
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, T = Math.PI * 2;
  const HERE = document.currentScript.src.replace(/[^/]*$/, '');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = k => 1 - (1 - clamp(k, 0, 1)) ** 3, toward = (a, b, dt, tau) => b + (a - b) * Math.exp(-dt / tau);
  const say = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const make = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  /* ---------- one clock for the whole page ---------- */
  const jobs = new Set(); let raf = 0, last = 0;
  const tick = now => { const dt = clamp((now - last) / 1000, 0, 0.05); last = now; for (const j of jobs) j(dt); raf = jobs.size ? requestAnimationFrame(tick) : 0; };
  const start = j => { jobs.add(j); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const whileSeen = (el, step, leave) => new IntersectionObserver(es => { if (es[es.length - 1].isIntersecting) start(step); else { jobs.delete(step); if (leave) leave(); } }, { rootMargin: '60px' }).observe(el);

  /* Something that turns. While its speed changes it is stepped by hand; at a steady speed the browser's compositor turns it,
     which stays smooth even when scripts are held to 30 frames a second, as in Low Power Mode. */
  const spinner = els => {
    let th = 0, v = 0, run = null;
    const angle = () => run ? th + (run[0].currentTime || 0) / 1000 * v : th, put = () => els.forEach(e => { e.style.transform = `rotate(${th % 1}turn)`; });
    const hold = () => { if (run) { th = angle() % 1; run.forEach(a => a.cancel()); run = null; } };
    return {
      angle, get v() { return v; },
      step(dt, speed) { hold(); v = speed; th += v * dt; put(); }, turn(d) { hold(); th += d; put(); },
      cruise() { if (run || Math.abs(v) < 0.002) return; run = els.map(e => { const a = e.animate([{ transform: `rotate(${th}turn)` }, { transform: `rotate(${th + Math.sign(v)}turn)` }], { duration: 1000 / Math.abs(v), iterations: Infinity }); a.startTime = document.timeline.currentTime; return a; }); }
    };
  };

  /* ---------- the music: four stems, mixed live. Each figure can bend it while it is on screen ---------- */
  const music = (() => {
    const AC = window.AudioContext || window.webkitAudioContext, LOOP = 20.869569, NAMES = ['drums', 'bass', 'keys', 'lead'];
    let ctx = null, kit = null, loading = null, on = false, rest = 0, time = 0, now = 1; const vol = [0.9, 0.9, 0.9, 0.9], fx = new Map(), fans = [], buf = new Float32Array(1024);
    const level = a => { a.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < 1024; i++) s += buf[i] * buf[i]; return Math.sqrt(s / 1024); };
    const apply = (tau = 0.05) => {
      let speed = on ? 1 : 0, gate = 1, pan = 0; const eq = [0, 0, 0];
      for (const f of fx.values()) { speed *= f.speed ?? 1; gate *= f.gate ?? 1; pan += f.pan ?? 0; if (f.eq) f.eq.forEach((v, i) => { eq[i] -= v; }); }
      now = speed; if (!kit) return; const t = ctx.currentTime;
      kit.src.forEach(s => s.playbackRate.setTargetAtTime(clamp(speed, 0.02, 2.2), t, tau)); kit.gate.gain.setTargetAtTime(gate, t, 0.008); kit.out.gain.setTargetAtTime(1.5 * clamp(speed * 3, 0, 1), t, tau);
      kit.eq.forEach((q, i) => q.gain.setTargetAtTime(eq[i], t, 0.05)); if (kit.pan) kit.pan.pan.setTargetAtTime(clamp(pan, -0.8, 0.8), t, 0.05);
    };
    const build = bufs => {
      const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; }, scope = n => { const a = ctx.createAnalyser(); a.fftSize = n; a.smoothingTimeConstant = 0; return a; }, bus = gain(1), gate = gain(1), out = gain(0), low = scope(1024), lp = ctx.createBiquadFilter(), lim = ctx.createDynamicsCompressor();
      const eq = [['lowshelf', 260], ['peaking', 900], ['highshelf', 2400]].map(([type, f]) => { const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.6; return q; }), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const fader = vol.map(v => gain(v * v)), meter = NAMES.map(() => scope(1024)); lp.type = 'lowpass'; lp.frequency.value = 110; lim.threshold.value = -8; lim.ratio.value = 6;
      const src = bufs.map((b, i) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.15; s.loopEnd = 0.15 + LOOP; s.playbackRate.value = 0.02; s.connect(fader[i]); fader[i].connect(meter[i]); fader[i].connect(bus); return s; });
      let x = bus; for (const n of [...eq, pan, gate, lim, out, ctx.destination]) if (n) { x.connect(n); x = n; } out.connect(lp); lp.connect(low);
      const t = ctx.currentTime + 0.03; src.forEach(s => s.start(t, 0.15)); kit = { src, fader, meter, eq, pan, gate, out, low };
    };
    const set = v => {
      if (!AC || v === on) return; on = v; clearTimeout(rest);
      if (v) {
        if (!ctx) { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ctx = new AC(); } // iPhone: play even with the silent switch on
        ctx.resume(); loading = loading || Promise.all(NAMES.map(n => fetch(`${HERE}assets/music/${n}.m4a`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)))).then(build);
        loading.then(() => { if (on) apply(0.14); }, () => { loading = null; on = false; fans.forEach(f => f(false)); });
      } else { apply(0.12); rest = setTimeout(() => { if (!on && ctx) ctx.suspend(); }, 700); }
      fans.forEach(f => f(v));
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) set(false); });
    return {
      can: !!AC, get on() { return on; }, get ready() { return !!kit; }, toggle: () => set(!on), watch(f) { fans.push(f); f(on); },
      bend(who, f) { if (f) fx.set(who, f); else if (!fx.delete(who)) return; apply(f && f.tau); },
      vol(i, v) { if (v !== undefined) { vol[i] = v; if (kit) kit.fader[i].gain.setTargetAtTime(v * v, ctx.currentTime, 0.02); } return vol[i]; },
      stem: i => on && kit ? level(kit.meter[i]) : 0, low: () => on && kit ? level(kit.low) : 0, speed: () => now, clock(dt) { if (on && kit) time += dt * now; return time; }
    };
  })();
  for (const b of document.querySelectorAll('[data-play]')) {
    if (!music.can) { if (b.className === 'go-play') b.disabled = true; else b.hidden = true; continue; }
    b.addEventListener('click', () => music.toggle()); const t = b.querySelector('[data-word]');
    music.watch(v => { b.setAttribute('aria-pressed', v); if (t) say(t, v ? 'Pause' : 'Play'); });
  }

  /* ---------- controls ---------- */
  const ICON = { play: '<path d="M-6-9.500L10 0L-6 9.500Z"/>', pause: '<path d="M-8-9H-2.500V9H-8ZM2.500-9H8V9H2.500Z"/>', power: '<path d="M0-11V0M-6.500-6.500A9.500 9.500 0 1 0 6.500-6.500" fill="none" stroke-width="3.400" stroke-linecap="round"/>', bolt: '<path d="M3-12L-8 2H-1L-3 12L8-2H1Z"/>' };
  const push = (box, label, icon, on, fn) => {
    const b = make(`<button type="button" class="push"${on === null ? '' : ` aria-pressed="${on}"`}><span class="face"><img src="${HERE}assets/button.webp" alt="" width="560" height="560" draggable="false"><svg viewBox="-20 -20 40 40" aria-hidden="true">${ICON[icon]}</svg></span><span class="lab">${label}</span></button>`);
    b.set = v => { b.setAttribute('aria-pressed', v); }; b.icon = n => { b.querySelector('svg').innerHTML = ICON[n]; }; b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; if (on !== null) b.set(v); fn(v); }); box.append(b); return b;
  };
  const fader = (box, o) => {
    const f = make(`<label class="fader"><span class="lab">${o.label}</span><output></output><input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}"></label>`), i = f.querySelector('input'), out = f.querySelector('output');
    const show = () => { i.style.setProperty('--f', (i.value - o.min) / (o.max - o.min)); say(out, o.text(+i.value)); i.setAttribute('aria-valuetext', o.text(+i.value)); };
    i.addEventListener('input', () => { show(); o.on(+i.value); }); show(); box.append(f); return { set(v) { i.value = v; show(); } };
  };
  const choice = (box, name, list, fn) => {
    const s = make(`<div class="seg" role="group" aria-label="${name}">${list.map(([v, t], i) => `<button type="button" value="${v}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`), b = [...s.children];
    b.forEach(o => o.addEventListener('click', () => { b.forEach(p => p.setAttribute('aria-pressed', p === o)); fn(+o.value); })); box.append(s);
  };

  /* ---------- a drawing surface, 360 units wide ---------- */
  const fine = s => Math.min(1, 1.25 / s.unit); // keeps labels near body size when a figure is drawn large
  const FONT = '"Mona Sans", system-ui, sans-serif', MONO = 'ui-monospace, Menlo, Consolas, monospace';
  const stage = (root, h, label, paint) => {
    root.innerHTML = `<div class="stage" style="--r:${360 / h}"><canvas role="img" aria-label="${label}"></canvas></div><div class="ctl"></div><p data-say aria-live="polite"></p>`;
    const box = root.firstChild, cv = box.firstChild, g = cv.getContext('2d'), C = {}, grips = [], ink = () => { const css = getComputedStyle(root); for (const k of 'ctade') C[k] = css.getPropertyValue('--' + k).trim(); return C.t; };
    const s = { box, C, h, ctl: root.children[1], note: root.children[2], unit: 1, draw() { if (!C.t) return; const k = cv.width / 360; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 360, h); g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round'; paint(g, C); } };
    s.grip = (label, size, move, end, keys) => {
      const b = make(`<div class="grip" tabindex="0" role="button" aria-label="${label}"></div>`); let on = false, x = 0, y = 0; box.append(b);
      const at = e => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / s.unit, (e.clientY - r.top) / s.unit]; };
      b.addEventListener('pointerdown', e => { on = true; b.setPointerCapture(e.pointerId); move(...at(e), true); }); b.addEventListener('pointermove', e => { if (on) move(...at(e), false); });
      const stop = () => { if (on) { on = false; if (end) end(); } }; b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop);
      b.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); keys(...d); } });
      const o = { el: b, at(nx, ny) { x = nx; y = ny; const q = size * s.unit; b.style.width = b.style.height = q + 'px'; b.style.transform = `translate(${x * s.unit - q / 2}px, ${y * s.unit - q / 2}px)`; }, again() { o.at(x, y); } }; grips.push(o); return o;
    };
    const fit = () => { const w = box.clientWidth, d = Math.min(devicePixelRatio || 1, 3); if (!w || !ink()) return; cv.width = Math.round(w * d); cv.height = Math.round(w * h / 360 * d); s.unit = w / 360; grips.forEach(p => p.again()); if (s.sized) s.sized(d); s.draw(); };
    new ResizeObserver(fit).observe(box); addEventListener('load', fit); document.fonts.ready.then(() => s.draw()); return s; // Safari can run this before the stylesheet has arrived, so colours are read when sizing
  };
  const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, T); g.fill(); };
  const slab = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const pen = (g, c, w) => { g.strokeStyle = c; g.lineWidth = w; };
  const path = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  const word = (g, s, x, y, size, c, align = 'left', weight = 600, font = FONT) => { g.fillStyle = c; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.fillText(s, x, y); };

  const TOYS = {
    /* 1. Sound meeting a wall. Kurze-Anderson barrier formula, 40 units = 1 metre. */
    wall(root) {
      const S = [62, 196], E = [180, 104], HZ = [125, 250, 500, 1000, 2000, 4000], LAM = 34, SE = Math.hypot(118, 92), slope = 92 / 118, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 40;
      let L = [282, 214], P = [...L], bar = HZ.map(() => 1), ph = 0.3, beat = 0;
      const hidden = () => L[0] > E[0] && L[1] > E[1] - slope * (L[0] - E[0]);
      const loss = f => { const n = 2 * (dist(S, E) + dist(E, L) - dist(S, L)) * f / 343 * (hidden() ? 1 : -1), q = Math.sqrt(T * Math.abs(n)); if (L[0] <= E[0] || n < -0.19) return 0; return q < 1e-3 ? 5 : clamp(5 + 20 * Math.log10(q / (n > 0 ? Math.tanh(q) : Math.tan(q))), 0, 24); };
      const poly = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
      const s = stage(root, 408, 'Room seen from above: a speaker, a wall, and a listener you can move', (g, C) => {
        g.save(); g.beginPath(); g.roundRect(0, 0, 360, 290, 18); g.clip();
        poly(g, [180, 104], [313.4, 0], [360, 0], [360, 290], [180, 290]); g.fillStyle = C.d; g.fill();
        const rings = (c, o, off, reach) => { for (let k = 0; k < 13; k++) { const r = (k + ph % 1) * LAM, q = r - off; if (q <= 1) continue; g.globalAlpha = clamp(1 - q / reach, 0, 1) * clamp((r - 20) / 24, 0, 1); pen(g, c, 3 + beat * 3.5 * clamp(1 - r / 300, 0, 1)); g.beginPath(); g.arc(...o, q, 0, T); g.stroke(); } g.globalAlpha = 1; };
        g.save(); poly(g, [0, 0], [313.4, 0], [180, 104], [180, 290], [0, 290]); g.clip(); rings(C.t, S, 0, 370); g.restore();
        g.save(); poly(g, [180, 104], [313.4, 0], [360, 0], [360, 290], [180, 290]); g.clip(); rings(C.a, E, SE, 290); g.restore(); g.restore();
        slab(g, 174, 104, 12, 186, 3, C.t);
        slab(g, S[0] - 23, S[1] - 27, 46, 54, 8, C.t); dot(g, S[0], S[1] - 16, 5, C.c); dot(g, S[0], S[1] + 7, 14.5 + beat * 1.5, C.c); dot(g, S[0], S[1] + 7, 6 + beat * 2.2, C.t);
        dot(g, ...P, 26, C.a); pen(g, C.c, 4); g.beginPath(); g.arc(P[0], P[1] - 1, 12, Math.PI, 0); g.stroke(); slab(g, P[0] - 16, P[1] + 1, 8, 13, 3, C.c); slab(g, P[0] + 8, P[1] + 1, 8, 13, 3, C.c);
        HZ.forEach((f, i) => { const x = i * 61 + 3; g.globalAlpha = 0.16; slab(g, x, 312, 49, 72, 8, C.t); g.globalAlpha = 1; g.save(); g.beginPath(); g.roundRect(x, 312, 49, 72, 8); g.clip(); g.fillStyle = C.a; g.fillRect(x, 384 - 72 * bar[i], 49, 72); g.restore(); word(g, (f < 1000 ? f : f / 1000 + 'k') + (i ? '' : ' Hz'), x + 24.5, 402, 13, C.t, 'center'); });
      });
      const goal = () => HZ.map(f => 1 - loss(f) / 26);
      const place = (x, y) => {
        const was = L[0]; x = clamp(x, 28, 332); y = clamp(y, 28, 262); if (y > 76 && x > 144 && x < 216) x = was > 180 ? 216 : 144; if (Math.hypot(x - S[0], y - S[1]) < 58) return;
        L = [x, y]; grip.at(x, y); tell(); if (still) { P = [...L]; bar = goal(); s.draw(); }
      };
      const tell = () => { const a = HZ.map(loss); say(s.note, hidden() ? `Behind the wall, 125 Hz drops ${a[0].toFixed(0)} dB but 4 kHz drops ${a[5].toFixed(0)} dB. The pink waves only got there by bending around the edge.` : 'Clear line to the speaker. Drag the listener behind the wall.'); if (seen) music.bend('wall', { eq: [0, 1, 2].map(i => (a[2 * i] + a[2 * i + 1]) / 2), pan: (S[0] - L[0]) / 260 }); };
      let seen = false; const grip = s.grip('Listener. Drag, or use the arrow keys', 74, (x, y) => place(x, y), null, (a, b) => place(L[0] + a * 14, L[1] + b * 14)); grip.at(...L);
      if (music.can) { const b = push(s.ctl, 'Play', 'play', false, () => music.toggle()); music.watch(v => { b.set(v); b.icon(v ? 'pause' : 'play'); say(b.querySelector('.lab'), v ? 'Pause' : 'Play'); }); } s.ctl.append(s.note);
      bar = goal(); tell(); new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) tell(); else music.bend('wall', null); }, { threshold: 0.35 }).observe(s.box);
      if (!still) whileSeen(s.box, dt => { beat = toward(beat, clamp(music.low() * 5.5, 0, 1), dt, 0.045); ph += dt * (music.on ? 1.53 : 0.75); P = P.map((v, i) => toward(v, L[i], dt, 0.045)); const b = goal(); bar = bar.map((v, i) => toward(v, b[i], dt, 0.09)); s.draw(); });
    },

    /* 2. Half-bridge dead time, and a weld that only works when it is long enough. Turn-off tails are illustrative. */
    deadtime(root) {
      const PX = 0.16, a = 112, b = 246, Y0 = 142; let tail = 360, dead = 60, D = 60, W = 360, t = -1, good = false, done = 0, adv = 0, va = 0, sparks = [], auto = 1.1;
      const glow = (g, x, y, r, k) => { if (k <= 0) return; const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(255,255,255,${k})`); f.addColorStop(0.32, `rgba(255,244,205,${0.85 * k})`); f.addColorStop(1, 'rgba(255,240,201,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
      const s = stage(root, 368, 'Two welding electrodes over a battery, above the on and off timing of the high-side and low-side MOSFETs', (g, C) => {
        const hot = t > 0.16 && t < 0.56 ? Math.sin(Math.PI * clamp((t - 0.16) / 0.4, 0, 1)) ** 0.5 * (0.86 + 0.14 * Math.sin(t * 90)) : 0, bad = !good && t > 0.16 ? 6 * Math.exp(-(t - 0.16) * 8) : 0;
        g.save(); g.translate(bad * Math.sin(t * 88), bad * 0.6 * Math.cos(t * 71));
        g.save(); g.beginPath(); g.roundRect(-6, 0, 372, 132, 14); g.clip(); g.translate(-adv * 110, 0);
        for (let n = Math.floor(adv) - 2; n < adv + 4; n++) { const x = 180 + n * 110; slab(g, x - 48, 101, 96, 60, 9, C.d); g.globalAlpha = 0.35; slab(g, x - 26, 101, 52, 7, 2, C.t); g.globalAlpha = 1; } g.fillStyle = C.t; g.fillRect(adv * 110 - 10, 92, 380, 9);
        for (let n = Math.max(0, Math.floor(adv) - 2); n < done; n++) { const x = 180 + n * 110; dot(g, x - 24, 96, 7, C.a); dot(g, x + 24, 96, 7, C.a); } g.restore();
        const down = t < 0 ? 0 : t < 0.16 ? (t / 0.16) ** 2 : t < 0.56 ? 1 : 1 - ease((t - 0.56) / 0.34), y = down * 20; g.fillStyle = C.t; for (const x of [156, 204]) { g.beginPath(); g.moveTo(x - 10, -4); g.lineTo(x + 10, -4); g.lineTo(x + 10, 57 + y); g.lineTo(x + 4.5, 73 + y); g.lineTo(x - 4.5, 73 + y); g.lineTo(x - 10, 57 + y); g.closePath(); g.fill(); }
        if (good) { glow(g, 156, 94, 46, hot); glow(g, 204, 94, 46, hot); }
        g.translate(0, Y0); const d = D * PX, w = W * PX, over = Math.max(0, W - D) * PX, curve = (x, y, h) => { for (let k = 1; k <= 14; k++) g.lineTo(x + w * k / 14, y + h * (k / 14) ** 1.7); };
        if (over > 0.5) { g.globalAlpha = good || t < 0 ? 0.92 : 0.45 + 0.55 * hot; for (const x of [a, b]) slab(g, x + d, 26, over, 174, 5, C.a); g.globalAlpha = 1; if (!good) for (const x of [a, b]) glow(g, x + d + over / 2, 113, 78, hot); }
        word(g, 'High side', 0, 15, 15.5 * fine(s), C.t); word(g, 'Low side', 0, 131, 15.5 * fine(s), C.t); pen(g, C.t, 5);
        g.beginPath(); g.moveTo(3, 84); g.lineTo(18, 84); g.lineTo(18, 26); g.lineTo(a, 26); curve(a, 26, 58); g.lineTo(b + d, 84); g.lineTo(b + d, 26); g.lineTo(357, 26); g.stroke();
        g.beginPath(); g.moveTo(3, 142); g.lineTo(12, 142); g.lineTo(20, 200); g.lineTo(a + d, 200); g.lineTo(a + d, 142); g.lineTo(b, 142); curve(b, 142, 58); g.lineTo(357, 200); g.stroke(); g.restore();
        for (const p of sparks) { g.globalAlpha = clamp(p.life * 3, 0, 1); pen(g, C.a, 3.2 * clamp(p.life * 2.5, 0.25, 1)); path(g, [p.x, p.y], [p.x - p.vx * 0.035, p.y - p.vy * 0.035]); } g.globalAlpha = 1;
      });
      const burst = (x, y, n, wide) => { for (let i = 0; i < n; i++) { const q = -Math.PI / 2 + (Math.random() - 0.5) * wide, v = 90 + Math.random() * 270; sparks.push({ x, y, vx: Math.cos(q) * v, vy: Math.sin(q) * v, life: 0.35 + Math.random() * 0.55, floor: y + 2 }); } };
      const tell = () => say(s.note, tail > dead ? `Both MOSFETs conduct for ${tail - dead} ns, so the supply is shorted straight through them. Turn up the dead time.` : 'Safe. One is fully off before the other turns on. Now press Weld.');
      const result = () => { if (good) { done++; say(s.note, 'Clean weld. All the current went through the strip.'); } else say(s.note, 'Bang. The current went through the MOSFETs instead of the weld. Turn up the dead time and try again.'); };
      const fire = () => { if (t >= 0 && t < 0.56) return; auto = 0; good = dead >= tail; if (still) { result(); adv = done; s.draw(); } else t = 0; }, snap = () => { if (still) { D = dead; W = tail; s.draw(); } };
      fader(s.ctl, { label: 'Dead time', min: 0, max: 500, step: 10, value: 60, text: v => v + ' ns', on: v => { dead = v; tell(); snap(); } }); push(s.ctl, 'Weld', 'bolt', null, fire);
      choice(s.ctl, 'Gate resistor', [[360, '10 Ω gate resistor'], [100, '1 Ω']], v => { tail = v; tell(); snap(); }); s.ctl.append(s.note); tell();
      if (!still) whileSeen(s.box, dt => {
        if (auto > 0 && (auto -= dt) <= 0) fire(); D = toward(D, dead, dt, 0.05); W = toward(W, tail, dt, 0.09);
        if (t >= 0) { const was = t; t += dt; if (was <= 0.16 && t > 0.16) { if (good) { burst(156, 92, 22, 2.5); burst(204, 92, 22, 2.5); } else { const c = (dead + tail) / 2 * PX; burst(a + c, 255, 26, 5.6); burst(b + c, 255, 26, 5.6); } } if (was <= 0.56 && t > 0.56) result(); if (t > 0.95) t = -1; }
        va += ((done - adv) * 90 - va * 19) * dt; adv += va * dt;
        for (const p of sparks) { p.life -= dt; p.vy += 640 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (good && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.42; p.vx *= 0.7; } } sparks = sparks.filter(p => p.life > 0); s.draw();
      });
    },

    /* 3. 9-slot, 12-pole outrunner. Slot pitch is 240 electrical degrees, so the teeth run A, C, B. */
    motor(root) {
      const X = 180, Y = 146, PH = [0, 2, 1], NAME = 'ABC', BASE = 1.6; let gas = 40, on = true, held = false, amp = 0.4, cyc = 3, psi = 0, touched = false, la = 0, lt = 0, vel = 0, bent = 1, turn = null;
      const arc = (g, r0, r1, a0, a1) => { g.beginPath(); g.arc(0, 0, r1, a0, a1); g.arc(0, 0, r0, a1, a0, true); g.closePath(); g.fill(); };
      const s = stage(root, 392, 'Motor seen from the end, with twelve magnets turning around nine coils, above the voltage in each coil', (g, C) => {
        const th = turn ? turn.angle() * T : 0, line = [C.t, C.a, C.d], v = p => Math.sin(6 * th - p * T / 3) * clamp(0.35 + amp, 0, 1);
        g.save(); g.translate(X, Y);
        for (let i = 0; i < 9; i++) { const p = PH[i % 3], e = v(p); g.save(); g.rotate(i * T / 9); g.fillStyle = C.t; g.fillRect(30, -7, 62, 14); arc(g, 90, 100, -0.27, 0.27); slab(g, 46, -18, 38, 36, 9, C.c); g.globalAlpha = Math.abs(e); slab(g, 46, -18, 38, 36, 9, e > 0 ? C.a : C.d); g.globalAlpha = 1; pen(g, C.t, 2.5); g.beginPath(); g.roundRect(46, -18, 38, 36, 9); g.stroke(); g.translate(65, 0); g.rotate(-i * T / 9); word(g, NAME[p], 0, 6, 17, C.t, 'center'); g.restore(); }
        dot(g, 0, 0, 34, C.t); dot(g, 0, 0, 9, C.a); g.restore();
        for (const p of [0, 1, 2]) { pen(g, line[p], 4.6); g.beginPath(); for (let x = 0; x <= 354; x += 2) g.lineTo(x + 3, 346 - 37 * amp * Math.sin(T * (cyc * x / 354 - psi) - p * T / 3)); g.stroke(); }
      });
      const wheel = make('<div class="wheel" aria-hidden="true"><canvas></canvas><canvas></canvas></div>'), [sharp, soft] = wheel.children; s.box.prepend(wheel); turn = spinner([sharp]); turn.step(0.1, still ? 0 : 0.3);
      s.sized = d => [sharp, soft].forEach((c, k) => {
        const w = Math.round(s.unit * 300 * d), g = c.getContext('2d'), C = s.C; c.width = c.height = w; g.scale(w / 300, w / 300); g.translate(150, 150); pen(g, C.t, 14); g.beginPath(); g.arc(0, 0, 133, 0, T); g.stroke();
        if (k) { pen(g, C.d, 20); g.globalAlpha = 0.62; g.beginPath(); g.arc(0, 0, 115, 0, T); g.stroke(); } else { for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? C.d : C.a; arc(g, 105, 125, (i + 0.05) / 12 * T, (i + 0.95) / 12 * T); } dot(g, 0, -133, 4.2, C.a); }
      });
      const rpm = make('<b></b>'), goal = () => on ? gas / 100 * 4 * (turn.v < 0 ? -1 : 1) : 0, pos = (x, y) => Math.atan2(y - Y, x - X) / T;
      s.note.removeAttribute('aria-live'); s.note.append(rpm, ' Swipe the rotor, or turn up the speed. The faster it spins, the more voltage each coil makes. With the music on, it drives the disc too.');
      const grip = s.grip('Rotor. Swipe sideways, or use the arrow keys, to spin it', 284, (x, y, first) => {
        const a = pos(x, y), t = performance.now(); touched = true; if (first) { held = true; vel = 0; } else { let d = a - la; d -= Math.round(d); turn.turn(d); vel = clamp(vel * 0.6 + d / Math.max(0.004, (t - lt) / 1000) * 0.4, -5, 5); } la = a; lt = t; if (still) s.draw();
      }, () => { held = false; turn.step(0, performance.now() - lt > 90 ? 0 : vel); }, dx => { touched = true; turn.step(0, clamp(turn.v + dx, -5, 5)); }); grip.el.style.touchAction = 'pan-y'; grip.at(X, Y);
      fader(s.ctl, { label: 'Speed', min: 0, max: 100, step: 5, value: gas, text: v => v + '%', on: v => { gas = v; touched = true; } }); push(s.ctl, 'Power', 'power', true, v => { on = v; touched = true; }); s.ctl.append(s.note); say(rpm, '0 rpm.');
      whileSeen(s.box, dt => {
        if (still && !touched) return; const g = goal(); let v = turn.v;
        if (held) { if (performance.now() - lt > 90) vel = 0; v = vel; } else if (Math.abs(g - v) > 0.004) { v = toward(v, g, dt, on ? 0.7 : 1.3); if (Math.abs(g - v) <= 0.004) v = g; turn.step(dt, v); } else turn.cruise();
        const sp = Math.abs(v), fast = clamp((sp - 1.7) / 1.6, 0, 1); soft.style.opacity = fast; sharp.style.opacity = 1 - fast * 0.75; amp = toward(amp, sp < 0.01 ? 0 : clamp(0.1 + sp / 3.5, 0, 1), dt, 0.06); cyc = toward(cyc, 1.2 + sp * 1.3, dt, 0.12); psi = (psi + dt * Math.min(0.42, sp * 0.4)) % 1; say(rpm, Math.round(sp * 60) + ' rpm.');
        const b = clamp(sp / BASE, 0, 2.1); if (Math.abs(b - bent) > 0.012 || (b === 1 && bent !== 1)) { bent = b; music.bend('motor', { speed: b, tau: 0.03 }); } s.draw();
      }, () => { bent = 1; music.bend('motor', null); });
    },

    /* 4. Line voltage. Every stop is a solved PowerWorld case from the project's results table. */
    line(root) {
      const D = [[100, 1.026, -50, 0.9], [200, 1.025, -40, 2.7], [300, 1.020, -18, 5.6], [400, 1.012, 15, 9.9], [500, 1.001, 62, 15.7], [600, 0.984, 125, 23.2], [700, 0.962, 208, 33.0]];
      const WIN = [[307, 176], [317, 176], [307, 190], [317, 190], [307, 204], [317, 204], [307, 218], [336, 200], [347, 200], [336, 214], [347, 214], [336, 228], [347, 228], [317, 218]], G = 126, lit = WIN.map(() => 1), puffs = [...Array(15)].map((_, n) => [n / 15, 0.33 + 0.6 * ((n * 0.618) % 1)]);
      let i = 6, on = true, y = 0, vy = 0, mw = 700, ls = 33, ph = 0, sp = 0; const at = x => { const k = clamp((x - 72) / 216, 0, 1); return G + 4 * y * k * (1 - k); };
      const s = stage(root, 252, 'Transmission line from a generator to a town, whose height shows voltage along its length', (g, C) => {
        pen(g, C.t, 4); path(g, [2, 246], [358, 246]); g.setLineDash([2, 8]); pen(g, C.t, 2.5); path(g, [72, G], [288, G]); g.setLineDash([]); word(g, '1.0 p.u.', 82, G - 9, 14.5 * fine(s), C.t);
        for (const [x, t] of [[72, G], [180, G + y], [288, G]]) { pen(g, C.t, 4); path(g, [x, t], [x, 244]); path(g, [x - 13, t + 16], [x + 13, t + 16]); path(g, [x - 10, 244], [x, t + 42], [x + 10, 244]); }
        const wire = () => { g.beginPath(); g.moveTo(58, G); g.lineTo(72, G); g.quadraticCurveTo(180, G + 2 * y, 288, G); g.lineTo(314, G); g.lineTo(314, 168); g.stroke(); }; pen(g, C.t, 3 + mw / 80); wire(); if (mw > 4) { pen(g, C.a, 1 + mw / 170); g.setLineDash([4, 22]); g.lineDashOffset = -ph; wire(); g.setLineDash([]); }
        pen(g, C.a, 3.6); for (const [k, u] of puffs) { const f = Math.sin(Math.PI * k) * clamp(ls / 33, 0, 1); if (f < 0.03) continue; g.globalAlpha = f; const x = 72 + 216 * u, b = at(x) - 12 - k * 30; g.beginPath(); for (let q = 0; q <= 12; q += 2) g.lineTo(x + 3.2 * Math.sin(q * 0.5 + k * 9 + u * 40), b - q); g.stroke(); } g.globalAlpha = 1;
        pen(g, C.t, 4); path(g, [30, 156], [30, 244]); dot(g, 30, G, 28, C.d); g.beginPath(); g.arc(30, G, 28, 0, T); g.stroke(); g.fillStyle = C.a; for (let b = 0; b < 3; b++) { g.save(); g.translate(30, G); g.rotate(sp + b * T / 3); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(10, -4, 12, -16, 3, -23); g.bezierCurveTo(-3, -18, -5, -8, 0, 0); g.fill(); g.restore(); }
        slab(g, 300, 168, 26, 78, 3, C.t); slab(g, 328, 192, 32, 54, 3, C.t); WIN.forEach(([x, w], n) => { slab(g, x, w, 6, 8, 1, C.d); g.globalAlpha = lit[n]; slab(g, x, w, 6, 8, 1, C.a); g.globalAlpha = 1; });
        dot(g, 180, G + y, 9, C.t); word(g, on ? D[i][1].toFixed(3) + ' p.u.' : 'Off', 0, 32, 38, C.t, 'left', 700); word(g, 'halfway down the line', 0, 54, 14, C.t);
      });
      const goal = () => on ? (1 - D[i][1]) * 1650 : 0, snap = () => { y = goal(); mw = on ? D[i][0] : 0; ls = on ? D[i][3] : 0; WIN.forEach((_, n) => { lit[n] = on && n < D[i][0] / 50 ? 1 : 0; }); s.draw(); };
      const read = make('<dl class="read"><div><dt data-ql></dt><dd data-q></dd></div><div><dt>lost as heat in the line</dt><dd data-p></dd></div></dl>'), q = n => read.querySelector(n);
      const tell = () => { const [, , r, l] = D[i]; say(q('[data-q]'), on ? Math.abs(r) + ' Mvar' : '0 Mvar'); say(q('[data-ql]'), r < 0 ? 'absorbed by the generator' : 'supplied by the generator'); say(q('[data-p]'), on ? l.toFixed(1) + ' MW' : '0 MW'); if (still) snap(); };
      fader(s.ctl, { label: 'Generator output', min: 0, max: 6, step: 1, value: 6, text: v => D[v][0] + ' MW', on: v => { i = v; tell(); } }); push(s.ctl, 'Breaker', 'power', true, v => { on = v; music.bend('line', v ? null : { speed: 0, tau: 0.22 }); tell(); }); s.ctl.append(read); s.note.remove(); tell(); mw = 0; ls = 0; if (still) snap();
      if (!still) whileSeen(s.box, dt => { for (let k = 0; k < 4; k++) { vy += ((goal() - y) * 85 - vy * 8) * dt / 4; y += vy * dt / 4; } mw = toward(mw, on ? D[i][0] : 0, dt, 0.18); ls = toward(ls, on ? D[i][3] : 0, dt, 0.3); ph += dt * (30 + mw * 0.2); sp += dt * (on ? 4.2 : 1.1); lit.forEach((v, n) => { lit[n] = toward(v, on && n < D[i][0] / 50 ? 1 : 0, dt, 0.05 + n * 0.02); }); for (const p of puffs) p[0] = (p[0] + dt * 0.55) % 1; s.draw(); }, () => music.bend('line', null));
      new IntersectionObserver(([e]) => { if (e.isIntersecting && !on) music.bend('line', { speed: 0, tau: 0.22 }); }).observe(s.box);
    },

    /* 5. Ball in a tube: simulated PID loop, same gains and turbulence, two update rates. */
    ball(root) {
      const Y = h => 268 - h * 224, N = 184, h = Array(N).fill(0.3), tg = Array(N).fill(0.3); let x = 0.3, v = 0, a = 0, u = 0, I = 0, was = 0.3, sp = 0.3, show = 0.3, Ts = 0.05, wait = 0, clock = 0, left = 0, auto = 1.2, mine = false, spin = 0, gust = 0, on = true, air = 0, wind = 1, squash = 0, sq = 0, skip = false;
      const s = stage(root, 324, 'A ball held up by a fan in a tube, with a plot of its height', (g, C) => {
        for (let n = 0; n < 15; n++) { const k = (n * 0.618 + air * (0.8 + (n % 3) * 0.22)) % 1, px = 27 + (n * 37) % 59; g.globalAlpha = Math.sin(Math.PI * k) * 0.75 * wind; pen(g, C.d, 4.6); path(g, [px, 292 - k * 270], [px, 292 - k * 270 - 7 - 16 * wind]); } g.globalAlpha = 1;
        pen(g, C.t, 6); path(g, [14, 10], [14, 304]); path(g, [98, 10], [98, 304]); g.fillStyle = C.t; g.globalAlpha = 0.3 * wind; g.beginPath(); g.ellipse(56, 304, 35, 4.5, 0, 0, T); g.fill(); g.globalAlpha = 1; for (let b = 0; b < 3; b++) { const e = 34 * Math.cos(spin + b * T / 3); slab(g, Math.min(56, 56 + e), 301.4, Math.abs(e), 5.2, Math.min(2.6, Math.abs(e) / 2), C.t); } slab(g, 47, 298, 18, 18, 5, C.t);
        const k = clamp(Math.abs(v) * 0.14, 0, 0.17) - squash; g.save(); g.translate(56, Y(x) + Math.max(0, squash) * 33); g.scale(1 - k, 1 + k); dot(g, 0, 0, 33, C.a); pen(g, C.c, 5); g.beginPath(); g.arc(0, 0, 21.5, 3.6, 4.35); g.stroke(); g.restore();
        const off = left / 0.0333, px = i => 166 + i - off; pen(g, C.t, 4); g.globalAlpha = 0.75; g.setLineDash([1, 8]); g.lineDashOffset = off + clock % 9; g.beginPath(); tg.forEach((q, i) => g.lineTo(px(i), Y(q))); g.lineTo(166 + N, Y(sp)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.save(); g.beginPath(); g.rect(163, 0, 200, 324); g.clip(); pen(g, C.a, 5); g.beginPath(); h.forEach((q, i) => g.lineTo(px(i), Y(q))); g.lineTo(166 + N, Y(x)); g.stroke(); g.restore(); dot(g, 350, Y(x), 8, C.a);
        g.fillStyle = C.t; const m = Y(show); g.beginPath(); g.moveTo(106, m); g.lineTo(122, m - 14); g.lineTo(146, m - 14); g.quadraticCurveTo(151, m - 14, 151, m - 9); g.lineTo(151, m + 9); g.quadraticCurveTo(151, m + 14, 146, m + 14); g.lineTo(122, m + 14); g.closePath(); g.fill(); word(g, 'Height, last 6 seconds', 166, 316, 14.5 * fine(s), C.t);
      });
      const step = dt => {
        if ((wait -= dt) <= 0) { const e = sp - x; I = clamp(I + e * Ts * 0.3, -1, 1); u = clamp(2.6 * e + I - (x - was) / Ts, -1, 1.2); was = x; wait += Ts; } if (!on) { u = -1; I = 0; }
        a += (u - a) * dt / 0.10; gust += (Math.random() - 0.5) * 15 * Math.sqrt(dt) - gust * dt * 3; v += (a * 4 - 0.9 * v + gust * 0.12) * dt; x += v * dt; if (x < 0) { if (v < -0.4) sq = 2.6; x = 0; v = on ? 0 : -v * 0.45; } if (x > 1) { x = 1; v = 0; }
        sq += (-squash * 420 - sq * 24) * dt; squash += sq * dt; if ((left += dt) >= 0.0333) { left -= 0.0333; clock++; h.push(x); h.shift(); tg.push(sp); tg.shift(); }
      }; let acc = 0; const run = dt => { acc += dt; while (acc > 1 / 240) { step(1 / 240); acc -= 1 / 240; } }, settle = () => { run(5.5); show = sp; s.draw(); };
      const tell = () => say(s.note, !on ? 'Fan off, so the ball drops.' : Ts > 0.1 ? 'Five corrections a second is too slow for these gains, so the ball keeps bouncing past the target. A CD lens that drifts like this makes the music skip.' : 'Four times as many corrections, same gains, and the ball settles.');
      const move = q => { mine = true; sp = clamp(q, 0.05, 0.95); f.set(Math.round(sp * 100)); grip.at(128, Y(sp)); if (still) settle(); };
      const f = fader(s.ctl, { label: 'Target height', min: 5, max: 95, step: 1, value: 30, text: n => n + '%', on: n => { mine = true; sp = n / 100; grip.at(128, Y(sp)); if (still) settle(); } }); push(s.ctl, 'Fan', 'power', true, n => { on = n; wait = 0; tell(); if (still) settle(); });
      choice(s.ctl, 'Update rate', [[0.05, '20 Hz, after'], [0.2, '5 Hz, before']], q => { Ts = q; wait = 0; v -= 0.7; auto = Math.min(auto, 0.3); tell(); if (still) move(sp > 0.5 ? 0.3 : 0.7); }); s.ctl.append(s.note);
      const grip = s.grip('Requested height. Drag, or use the arrow keys', 78, (px, y) => move((268 - y) / 224), null, (dx, dy) => move(sp + (dx - dy) * 0.05)); grip.at(128, Y(sp)); tell(); if (still) { sp = 0.7; f.set(70); grip.at(128, Y(sp)); settle(); }
      if (!still) whileSeen(s.box, dt => {
        if (!mine && on && (auto -= dt) <= 0) { sp = sp > 0.5 ? 0.28 : 0.74; f.set(Math.round(sp * 100)); grip.at(128, Y(sp)); auto = 4.6; } run(dt); show = toward(show, sp, dt, 0.05); wind = toward(wind, on ? clamp(0.55 + 0.4 * u, 0.15, 1) : 0, dt, 0.2); spin += dt * 17 * wind; air += dt * (0.35 + 0.75 * wind);
        const bad = Math.abs(x - sp) > 0.2 && (Ts > 0.1 || !on); if (bad !== skip) { skip = bad; music.bend('ball', bad ? { gate: 0 } : null); } s.draw();
      }, () => { skip = false; music.bend('ball', null); });
    },

    /* 6. The LCD wiring fault from the fabricated board: routed to A3 and A4, needs A4 and A5. */
    wires(root) {
      const px = i => 36 + i * 57.6, END = [{ n: 'SDA', x: 138, c: 'a', pin: 3, want: 4 }, { n: 'SCL', x: 222, c: 'e', pin: 4, want: 5 }], TEXT = ['HELLO, I’M HARI', 'SDA:A4 SCL:A5'], W = END.map(e => ({ x: px(e.pin), y: 52, bx: px(e.pin), by: 126, vx: 0, vy: 0 })); let held = -1, on = true, ok = false, typed = 0, ph = 0, life = 0, bright = 0;
      const s = stage(root, 320, 'Arduino pins A0 to A5 at the top and an LCD below, joined by two wires', (g, C) => {
        slab(g, 0, 26, 360, 52, 10, C.t); for (let i = 0; i < 6; i++) { slab(g, px(i) - 10, 42, 20, 20, 4, C.c); word(g, 'A' + i, px(i), 16, 16, C.t, 'center'); }
        slab(g, 8, 196, 344, 120, 14, C.t); slab(g, 26, 226, 308, 76, 6, C.d); g.globalAlpha = bright; slab(g, 26, 226, 308, 76, 6, C.a); g.globalAlpha = 1; END.forEach((e, i) => word(g, e.n, e.x + (i ? 15 : -15), 216, 14, C.c, i ? 'left' : 'right'));
        const n = Math.floor(typed), cur = ok && on && life % 0.9 < 0.5 ? '█' : ''; word(g, TEXT[0].slice(0, n) + (n <= 15 ? cur : ''), 42, 257, 25, C.t, 'left', 600, MONO); if (n > 15) word(g, TEXT[1].slice(0, n - 15) + (n < 28 ? cur : ''), 42, 288, 25, C.t, 'left', 600, MONO);
        W.forEach((w, i) => { const e = END[i], run = () => { g.beginPath(); g.moveTo(e.x, 206); g.bezierCurveTo(e.x, 150, w.bx, w.by, w.x, w.y); g.stroke(); }; pen(g, C[e.c], 10); run(); if (bright > 0.02) { g.globalAlpha = bright; pen(g, C.t, 4); g.setLineDash([2, 16]); g.lineDashOffset = (i ? -1 : 1) * ph; run(); g.setLineDash([]); g.globalAlpha = 1; } dot(g, e.x, 206, 9, C[e.c]); }); W.forEach((w, i) => { dot(g, w.x, w.y, 18, C[END[i].c]); dot(g, w.x, w.y, 7, C.t); });
      });
      const settle = () => {
        ok = END.every(e => e.pin === e.want); typed = still && ok && on ? 40 : 0; END.forEach((e, i) => { grips[i].at(px(e.pin), 52); grips[i].el.setAttribute('aria-label', `${e.n} wire, on pin A${e.pin}. Drag it, or use the arrow keys, to choose a pin`); if (still) Object.assign(W[i], { x: px(e.pin), y: 52, bx: px(e.pin), by: 126 }); });
        say(s.note, ok ? (on ? 'It’s alive. On the real board I made this fix by hand.' : 'Wired right. Now switch the power back on.') : 'This is how the board came back: the LCD on A3 and A4. The Uno’s I²C pins are A4 (SDA) and A5 (SCL). Drag the wires to fix it.'); if (still) { bright = ok && on ? 1 : 0; s.draw(); }
      };
      const plug = (i, pin) => { const o = END[1 - i]; pin = clamp(pin, 0, 5); if (o.pin === pin) o.pin = END[i].pin; END[i].pin = pin; settle(); };
      const grips = END.map((e, i) => s.grip(e.n, 62, (x, y) => { held = i; W[i].x = clamp(x, 10, 350); W[i].y = clamp(y, 40, 170); if (still) { W[i].bx = W[i].x; W[i].by = W[i].y + 74; s.draw(); } }, () => { held = -1; plug(i, Math.round((W[i].x - 36) / 57.6)); }, dx => dx && plug(i, e.pin + dx)));
      push(s.ctl, 'Power', 'power', true, v => { on = v; settle(); }); s.ctl.append(s.note); settle();
      if (!still) whileSeen(s.box, dt => {
        W.forEach((w, i) => { if (held !== i) { w.x = toward(w.x, px(END[i].pin), dt, 0.06); w.y = toward(w.y, 52, dt, 0.06); } for (let n = 0; n < 4; n++) { const q = dt / 4; w.vx += ((w.x - w.bx) * 190 - w.vx * 7) * q; w.vy += ((w.y + 74 - w.by) * 190 - w.vy * 7) * q; w.bx += w.vx * q; w.by += w.vy * q; } });
        life += dt; ph += dt * 60; bright = toward(bright, ok && on ? 1 : 0, dt, 0.09); if (ok && on) typed = Math.min(40, typed + dt * 16); s.draw();
      });
    },

    /* The mixer: one fader and one meter per stem. */
    mixer(root) {
      const NAME = ['Drums', 'Bass', 'Keys', 'Lead'], TINT = ['#ff7a5c', '#8f6bea', '#0f7a5a', '#f0648f'], lv = [0, 0, 0, 0];
      root.innerHTML = `<div class="desk"><div class="strips">${NAME.map((n, i) => `<div class="strip" style="--k:${TINT[i]}"><div class="run"><span class="vu"><i></i></span><span class="slot"><b></b></span></div><input type="range" min="0" max="100" value="90" aria-label="${n} level"><span class="lab">${n}</span></div>`).join('')}</div><div class="ctl"></div></div>`;
      const ctl = root.querySelector('.ctl'), note = make('<p>This loop was made for the site. Push the faders to mix it.</p>');
      if (music.can) { const b = push(ctl, 'Play', 'play', false, () => music.toggle()); music.watch(v => { b.set(v); b.icon(v ? 'pause' : 'play'); say(b.querySelector('.lab'), v ? 'Pause' : 'Play'); }); } ctl.append(note);
      const strips = [...root.querySelectorAll('.strip')].map((el, i) => {
        const cap = el.querySelector('b'), slot = el.querySelector('.slot'), input = el.querySelector('input'); let on = false, y0 = 0, v0 = 0;
        const put = v => { v = clamp(v, 0, 1); music.vol(i, v); input.value = Math.round(v * 100); slot.style.setProperty('--v', v); }, span = () => slot.clientHeight - cap.offsetHeight;
        cap.addEventListener('pointerdown', e => { e.preventDefault(); on = true; y0 = e.clientY; v0 = music.vol(i); cap.setPointerCapture(e.pointerId); }); cap.addEventListener('pointermove', e => { if (on) put(v0 - (e.clientY - y0) / span()); }); for (const n of ['pointerup', 'pointercancel']) cap.addEventListener(n, () => { on = false; });
        slot.addEventListener('click', e => { if (e.target !== cap) { const r = slot.getBoundingClientRect(); put(1 - (e.clientY - r.top - cap.offsetHeight / 2) / span()); } }); input.addEventListener('input', () => put(input.value / 100)); put(0.9); return el.querySelector('.vu i');
      });
      whileSeen(root, dt => strips.forEach((m, i) => { const v = clamp(music.stem(i) * [5.2, 5.6, 8.5, 11][i], 0, 1); lv[i] = v > lv[i] ? toward(lv[i], v, dt, 0.015) : toward(lv[i], v, dt, 0.16); m.style.transform = `translateY(${(1 - lv[i]) * 100}%)`; }));
    }
  };
  for (const el of document.querySelectorAll('[data-toy]')) TOYS[el.dataset.toy](el);

  /* ---------- the player on the home page ---------- */
  const deck = document.querySelector('.deck');
  if (deck) {
    const lays = [...deck.querySelectorAll('.lay')], base = lays[lays.length - 1], lcd = deck.querySelector('.lcd'), disc = spinner([deck.querySelector('.print')]); let v = 0;
    const mark = () => { const line = base.getBoundingClientRect().top, u = base.firstElementChild.offsetWidth / 2.63; lays.forEach(l => l.classList.toggle('out', line - l.getBoundingClientRect().top > u * (1.02 + +l.dataset.c))); }; // a part gets its name once it is clear of the case
    addEventListener('scroll', mark, { passive: true }); addEventListener('resize', mark); addEventListener('load', mark); new ResizeObserver(mark).observe(deck);
    const lit = () => { const t = Math.floor(music.clock(0)); say(lcd, music.on && !music.ready ? 'LOADING' : music.on ? `PLAY  ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : music.can ? 'PRESS PLAY' : 'HELLO'); }; music.watch(lit);
    whileSeen(deck, dt => { music.clock(dt); if (music.on) lit(); if (still) return; const g = music.on ? 0.55 * clamp(music.speed(), 0, 2) : 0.1; if (Math.abs(g - v) > 0.002) { v = toward(v, g, dt, 0.5); if (Math.abs(g - v) <= 0.002) v = g; disc.step(dt, v); } else disc.cruise(); });
  }
  const badge = document.querySelector('.spin i');
  if (badge && !still) { const s = spinner([badge]); let v = 0; const turn = dt => { const g = music.on ? 0.55 : 0; v = toward(v, g, dt, 0.4); if (Math.abs(g - v) <= 0.004) { v = g; s.step(dt, v); s.cruise(); jobs.delete(turn); } else s.step(dt, v); }; music.watch(() => start(turn)); }

  /* ---------- the speaker: beads that hop when the cone kicks ---------- */
  const spk = document.querySelector('.speaker');
  if (spk) {
    spk.innerHTML = `<img src="${HERE}assets/driver.webp" alt="" width="1200" height="1200" draggable="false"><img class="cone" src="${HERE}assets/cone.webp" alt="" width="1200" height="1200" draggable="false"><canvas></canvas>`;
    const cone = spk.children[1], cv = spk.children[2], g = cv.getContext('2d'), INKS = ['#1d2a5c', '#ff7a5c', '#d9c8ff', '#0f4a3a', '#ffb3cb', '#dfe86a'], RAD = 0.027; let c = 0, vc = 0, next = 0.7, slow = 0, gap = 0, acc = 0;
    const B = [...Array(84)].map((_, i) => { const a = i * 2.39996, r = 0.33 + 0.28 * Math.sqrt((i + 0.5) / 84); return { x: r * Math.cos(a), y: r * Math.sin(a), z: 0, vx: 0, vy: 0, vz: 0, c: INKS[i % 6] }; });
    const kick = p => { vc += 34 * p; for (const b of B) if (b.z < 0.02) { b.vz = p * (1.1 + Math.random() * 1.5); b.vx += (Math.random() - 0.5) * 1.1 * p; b.vy += (Math.random() - 0.5) * 1.1 * p; } };
    const step = dt => {
      vc += (-c * 900 - vc * 26) * dt; c += vc * dt;
      for (const b of B) { const r = Math.hypot(b.x, b.y) || 1e-3, nx = b.x / r, ny = b.y / r; if (b.z > 0 || b.vz > 0) { b.vz -= 9 * dt; b.z += b.vz * dt; if (b.z <= 0) { b.z = 0; b.vz = b.vz < -0.7 ? -b.vz * 0.34 : 0; b.vx *= 0.6; b.vy *= 0.6; } } else { const f = r < 0.31 ? 2.4 : -0.42; b.vx += (nx * f - b.vx * 3) * dt; b.vy += (ny * f - b.vy * 3) * dt; } if (r > 0.62) { const o = b.vx * nx + b.vy * ny; if (o > 0) { b.vx -= 1.6 * o * nx; b.vy -= 1.6 * o * ny; } b.x -= nx * (r - 0.62); b.y -= ny * (r - 0.62); } b.x += b.vx * dt; b.y += b.vy * dt; }
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const p = B[i], q = B[j], dx = q.x - p.x, dy = q.y - p.y; if (Math.abs(dx) > 2 * RAD || Math.abs(dy) > 2 * RAD || Math.abs(p.z - q.z) > 2 * RAD) continue; const d = Math.hypot(dx, dy) || 1e-4, o = 2 * RAD - d; if (o > 0) { const k = o / d * 0.35; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k; } }
    };
    const draw = () => {
      const k = cv.width / 2.16; g.setTransform(k, 0, 0, k, cv.width / 2, cv.width / 2); g.clearRect(-1.1, -1.1, 2.2, 2.2); for (const b of B) { g.globalAlpha = 0.26 / (1 + b.z * 3); dot(g, b.x + 0.012 + b.z * 0.16, b.y + 0.018 + b.z * 0.24, RAD * (1 + b.z * 0.5), '#061028'); } g.globalAlpha = 1;
      for (const b of B) { const r = RAD * (1 + b.z * 0.75); dot(g, b.x, b.y, r, b.c); g.globalAlpha = 0.75; dot(g, b.x - r * 0.32, b.y - r * 0.36, r * 0.26, '#fff'); g.globalAlpha = 1; } cone.style.transform = `scale(${(1 + clamp(c, -1.2, 1.2) * 0.03).toFixed(4)})`;
    };
    new ResizeObserver(() => { const w = spk.clientWidth; if (w) { cv.width = cv.height = Math.round(w * Math.min(devicePixelRatio || 1, 3)); draw(); } }).observe(spk); for (let k = 0; k < 90; k++) step(1 / 120); draw();
    if (!still) { spk.addEventListener('pointerdown', () => kick(1.15)); whileSeen(spk, dt => { gap += dt; if (music.on) { const l = music.low(); if (l > 0.07 && l > slow * 1.45 && gap > 0.2) { kick(clamp(l * 4.4, 0.35, 1)); gap = 0; } slow = toward(slow, l, dt, 0.09); } else if ((next -= dt) <= 0) { kick(0.62); next = 1.9; } acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; } draw(); }); }
  }
}
