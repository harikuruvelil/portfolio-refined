/* Iron filings. One swarm of short dashes draws every figure on the site. As a figure scrolls into
   view the same filings leave the last one and fly into place. Positions are in page coordinates, so
   the swarm scrolls with the page. Drawn with WebGL2, or a plain 2D canvas where that is missing. */
{
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = matchMedia('(max-width: 759px)').matches ? 6000 : 15000;
  const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const rnd = (i, k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
  const say = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const F = () => new Float32Array(N);

  // Evenly spread seeds (R2 sequence) and two plain random ones.
  const q1 = F(), q2 = F(), q3 = F(), q4 = F();
  for (let i = 0; i < N; i++) { q1[i] = (0.5 + i * 0.7548776662) % 1; q2[i] = (0.5 + i * 0.5698402910) % 1; q3[i] = rnd(i, 1); q4[i] = rnd(i, 2); }

  const BLUE = [0.33, 0.52, 1], CYAN = [0.12, 0.79, 0.88], PINK = [1, 0.33, 0.67], AMBER = [1, 0.71, 0.18], WHITE = [0.96, 0.97, 0.98], INK = [0.045, 0.05, 0.06], RED = [1, 0.27, 0.16];
  const WHEEL = [[0.88, 0.62, 0], [0.04, 0.65, 0.76], [0.19, 0.35, 0.96], [0.77, 0.2, 0.62]];

  // Fields per filing: x, y, angle, half length, half width, r, g, b, opacity, glow.
  const T = Array.from({ length: 10 }, F), C = Array.from({ length: 10 }, F), S = Array.from({ length: 10 }, F);
  const [tx, ty, ta, tl, tw, tr, tg, tb, to, th] = T;
  const put = (i, x, y, a, l, w, c, o, h) => { tx[i] = x; ty[i] = y; ta[i] = a; tl[i] = l; tw[i] = w; tr[i] = c[0]; tg[i] = c[1]; tb[i] = c[2]; to[i] = o; th[i] = h; };
  const tmp = [0, 0, 0];
  const blend = (a, b, k) => { tmp[0] = mix(a[0], b[0], k); tmp[1] = mix(a[1], b[1], k); tmp[2] = mix(a[2], b[2], k); return tmp; };
  const hue = a => { let k = a / Math.PI; k = (k - Math.floor(k)) * 4; const j = Math.floor(k) % 4; return blend(WHEEL[j], WHEEL[(j + 1) % 4], k - Math.floor(k)); };

  /* ---------- small helpers for the figures ---------- */
  const drag = (el, move, end) => {
    let on = false;
    el.addEventListener('pointerdown', e => { on = true; try { el.setPointerCapture(e.pointerId); } catch {} move(e, true); poke(); });
    el.addEventListener('pointermove', e => { if (on) { move(e, false); poke(); } });
    const stop = () => { if (on) { on = false; if (end) end(); poke(); } };
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };
  const arrows = (el, fn) => el.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); fn(...d); poke(); }
  });
  const seg = (root, fn) => { const b = [...root.querySelectorAll('button')]; b.forEach(o => o.addEventListener('click', () => { b.forEach(p => p.setAttribute('aria-pressed', p === o)); fn(o.value); poke(); })); };
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  const sound = () => { if (!AC) return null; if (!ctx) { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ctx = new AC(); } ctx.resume(); return ctx; };

  /* ---------- figures ---------- */
  const FIG = {
    // Real text, traced in filings that line up with a magnet you can move.
    word(root) {
      const word = root.querySelector('[data-word]'), dark = root.dataset.tone === 'dark';
      let pts = null, room = null, count = 0, key = '', mx = 0, my = 0, gx = null, gy = 0, until = 0, started = false;
      const trace = g => {
        const k = [g.W, g.H, document.fonts.status].join(); if (k === key) return; key = k;
        const c = document.createElement('canvas'), z = 1.5; c.width = Math.ceil(g.W * z); c.height = Math.ceil(g.H * z);
        const x = c.getContext('2d', { willReadFrequently: true }), cs = getComputedStyle(word), base = root.getBoundingClientRect(), range = document.createRange();
        x.scale(z, z); x.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; x.textBaseline = 'alphabetic';
        const walk = document.createTreeWalker(word, NodeFilter.SHOW_TEXT); let n;
        while ((n = walk.nextNode())) for (let j = 0; j < n.data.length; j++) {
          if (!n.data[j].trim()) continue;
          range.setStart(n, j); range.setEnd(n, j + 1); const r = range.getBoundingClientRect(), m = x.measureText('Hg');
          const up = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.95, down = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.25;
          x.fillText(n.data[j], r.left - base.left, r.top - base.top + (r.height - up - down) / 2 + up);
        }
        const d = x.getImageData(0, 0, c.width, c.height).data, hit = [];
        for (let p = 3, j = 0; p < d.length; p += 4, j++) if (d[p] > 130) hit.push(j);
        count = hit.length; pts = new Float32Array(N * 2); room = F(); // room: how long a filing can be here without poking out of the letter
        for (let i = 0; i < N && count; i++) {
          const j = hit[Math.floor(q1[i] * count)]; pts[i * 2] = (j % c.width + q3[i]) / z; pts[i * 2 + 1] = (Math.floor(j / c.width) + q4[i]) / z;
          let n = 0; while (n < 8 && [1, -1, c.width, -c.width].every(k => d[(j + k * (n + 1)) * 4 + 3] > 130)) n++; room[i] = 0.7 + n / z;
        }
      };
      const aim = e => { gx = e.pageX; gy = e.pageY; until = performance.now() + (e.pointerType === 'mouse' ? 1600 : 3500); poke(); };
      root.addEventListener('pointermove', aim); root.addEventListener('pointerdown', aim);
      return {
        fill(t, g, dt) {
          trace(g);
          const free = performance.now() > until || gx === null, A = Math.min(g.W, 760);
          const hx = free ? g.X + g.W * (0.5 + 0.44 * Math.sin(t * 0.42 + 0.6)) : gx, hy = free ? g.Y + g.H * (0.5 + 0.36 * Math.sin(t * 0.63 + 1.9)) : gy;
          const k = started ? 1 - Math.exp(-dt * (free ? 2.2 : 9)) : 1; started = true; mx += (hx - mx) * k; my += (hy - my) * k;
          const mu = t * 0.5, ux = Math.cos(mu), uy = Math.sin(mu), reach = A * 0.2, r2 = reach * reach, letters = Math.floor(N * 0.86), L = clamp(g.W / 150, 2.5, 4.4), base = dark ? WHITE : INK;
          for (let i = 0; i < N; i++) {
            const inside = i < letters && count;
            let x = g.X + (inside ? pts[i * 2] : q1[i] * g.W), y = g.Y + (inside ? pts[i * 2 + 1] : q2[i] * g.H);
            const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy, d = Math.sqrt(d2) + 1e-3, ex = dx / d, ey = dy / d, m = ux * ex + uy * ey;
            const a = Math.atan2(3 * m * ey - uy, 3 * m * ex - ux), near = Math.exp(-d2 / r2);
            if (inside) { const p = near * reach * 0.34; x += ex * p; y += ey * p; put(i, x, y, a, Math.min(L, room[i]) * (1 + near * 0.9), 0.85, blend(base, hue(a), clamp(near * 1.7, 0, 1)), 0.93, dark ? 0.12 + near * 0.7 : 0); }
            else { const far = Math.exp(-d2 / (r2 * 7)); put(i, x, y, a, L * 1.15, 0.8, hue(a), 0.1 + 0.75 * far, dark ? far * 0.5 : 0); }
          }
        }
      };
    },

    // Sound meeting a wall. Blue arrives directly, amber only arrives by bending round the edge.
    wall(root, stage, ctl) {
      const SP = [62, 200], E = [180, 112], HZ = [125, 4000], k0 = (SP[1] - E[1]) / (E[0] - SP[0]);
      stage.insertAdjacentHTML('beforeend', `<div class="grab head" tabindex="0" role="button" aria-label="Listener. Drag, or use the arrow keys"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 29v-5a12 12 0 0 1 24 0v5" fill="none" stroke="currentColor" stroke-width="4"/><rect x="8" y="25" width="8" height="13" rx="3"/><rect x="32" y="25" width="8" height="13" rx="3"/></svg></div>`);
      ctl.innerHTML = `<div class="row"><div class="seg" role="group" aria-label="Pitch"><button type="button" value="0" aria-pressed="true">Bass</button><button type="button" value="1" aria-pressed="false">Treble</button></div><button type="button" class="pill" data-play aria-pressed="false">Play sound</button></div><p data-say aria-live="polite"></p>`;
      const head = stage.querySelector('.head'), note = ctl.querySelector('[data-say]'), btn = ctl.querySelector('[data-play]');
      let L = [286, 222], hi = 0, hk = 0, audio = null, geo = null, wt = 0;
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 40, hidden = () => L[0] > E[0] && L[1] > E[1] - k0 * (L[0] - E[0]);
      const loss = f => { // Kurze-Anderson barrier attenuation, 40 units to the metre
        const n = 2 * (dist(SP, E) + dist(E, L) - dist(SP, L)) * f / 343 * (hidden() ? 1 : -1), q = Math.sqrt(TAU * Math.abs(n));
        if (L[0] <= E[0] || n < -0.19) return 0;
        return q < 1e-3 ? 5 : clamp(5 + 20 * Math.log10(q / (n > 0 ? Math.tanh(q) : Math.tan(q))), 0, 24);
      };
      const tell = () => {
        say(note, hidden() ? `Behind the wall, bass (125 Hz) drops ${loss(HZ[0]).toFixed(0)} dB but treble (4 kHz) drops ${loss(HZ[1]).toFixed(0)} dB. Amber waves only got there by bending.` : 'Clear line to the speaker. Drag the listener behind the wall.');
        if (audio) audio.set();
      };
      const place = (x, y) => {
        const was = L[0]; x = clamp(x, 24, 336); y = clamp(y, 24, 280);
        if (y > 86 && x > 148 && x < 212) x = was > 180 ? 212 : 148;
        if (Math.hypot(x - SP[0], y - SP[1]) < 52) return;
        L = [x, y]; tell();
      };
      drag(head, e => { if (geo) place(...geo.local(e)); }); arrows(head, (a, b) => place(L[0] + a * 14, L[1] + b * 14));
      seg(ctl.querySelector('.seg'), v => { hi = +v; if (audio) audio.set(); });
      const build = () => {
        const A = sound(), r = A.sampleRate, n = r * 4, buf = A.createBuffer(1, n, r), d = buf.getChannelData(0), bass = [110, 110, 165, 110, 131, 131, 196, 147];
        const add = (t0, len, f) => { for (let i = 0, o = Math.floor(t0 * r); i < len * r; i++) d[(o + i) % n] += f(i / r); };
        let prev = 0;
        for (let k = 0; k < 16; k++) {
          const f = bass[(k >> 1) % 8];
          add(k / 4, 0.24, t => 0.34 * Math.exp(-t * 7) * Math.min(1, t * 200) * (Math.sin(TAU * f * t) + 0.4 * Math.sin(2 * TAU * f * t)));
          add(k / 4 + 0.125, 0.07, t => { const w = Math.random() * 2 - 1, h = w - prev; prev = w; return 0.16 * Math.exp(-t * 60) * h; });
          if (k % 4 === 2) add(k / 4, 0.4, t => 0.1 * Math.exp(-t * 6) * (Math.sin(TAU * 523 * t) + Math.sin(TAU * 659 * t) + 0.6 * Math.sin(TAU * 1568 * t)));
        }
        const src = A.createBufferSource(), out = A.createGain(), pan = A.createStereoPanner ? A.createStereoPanner() : null; src.buffer = buf; src.loop = true; out.gain.value = 0;
        if (pan) out.connect(pan).connect(A.destination); else out.connect(A.destination);
        const chain = fs => { let x = src; for (const [type, f] of fs) { const q = A.createBiquadFilter(); q.type = type; q.frequency.value = f; x.connect(q); x = q; } const g = A.createGain(); x.connect(g); g.connect(out); return g; };
        const lo = ['lowpass', 300], b = [chain([lo, lo]), chain([['highpass', 300], ['highpass', 300], ['lowpass', 2000], ['lowpass', 2000]]), chain([['highpass', 2000], ['highpass', 2000]])];
        src.start();
        return { set() { const t = A.currentTime; [180, 750, 4000].forEach((f, i) => b[i].gain.setTargetAtTime(10 ** (-loss(f) / 20), t, 0.04)); if (pan) pan.pan.setTargetAtTime(clamp((SP[0] - L[0]) / 260, -0.8, 0.8), t, 0.05); }, on(v) { sound(); out.gain.setTargetAtTime(v ? 0.9 : 0, A.currentTime, 0.03); } };
      };
      const playing = () => btn.getAttribute('aria-pressed') === 'true';
      const play = v => { btn.setAttribute('aria-pressed', v); btn.textContent = v ? 'Stop sound' : 'Play sound'; if (v && !audio) audio = build(); if (audio) { audio.set(); audio.on(v); } };
      if (AC) btn.addEventListener('click', () => play(!playing())); else btn.hidden = true;
      new IntersectionObserver(([e]) => { if (!e.isIntersecting && playing()) play(false); }).observe(stage);
      document.addEventListener('visibilitychange', () => { if (document.hidden && playing()) play(false); });
      tell();
      return {
        w: 360, h: 300,
        fill(t, g, dt) {
          geo = g; hk += (hi - hk) * (still ? 1 : 1 - Math.exp(-dt * 6)); wt += dt * 0.62;
          head.style.transform = `translate(${g.lx(L[0])}px,${g.ly(L[1])}px)`;
          const lam = mix(46, 17, hk), z = g.s, nw = Math.floor(N * 0.05), ns = Math.floor(N * 0.03), low = (g.Y + g.H - g.oy) / z - 8, side = innerWidth > 859 ? 60 : 0;
          for (let i = 0; i < N; i++) {
            if (i < nw) { put(i, g.ox + (E[0] - 4 + q3[i] * 8) * z, g.oy + mix(E[1], low, q1[i]) * z, Math.PI / 2, 5, 0.9, WHITE, 0.95, 0.25); continue; }
            if (i < nw + ns) { const a = q1[i] * TAU, r = 13 * Math.sqrt(q2[i]) * (1 + 0.14 * Math.sin(wt * TAU)); put(i, g.ox + (SP[0] + Math.cos(a) * r) * z, g.oy + (SP[1] + Math.sin(a) * r) * z, a + Math.PI / 2, 3, 1, WHITE, 1, 0.6); continue; }
            const X = g.X + q1[i] * g.W, Y = g.Y + q2[i] * g.H, x = (X - g.ox) / z, y = (Y - g.oy) / z, edge = smooth(0, 36, Y - g.Y) * smooth(0, 36, g.Y + g.H - Y) * (side ? smooth(0, side, X - g.X) : 1);
            const ax = x - SP[0], ay = y - SP[1], r = Math.hypot(ax, ay) + 1e-3, bx = x - E[0], by = y - E[1], rb = Math.hypot(bx, by) + 1e-3;
            const w = x > E[0] ? smooth(-16, 16, (by + k0 * bx) / Math.hypot(1, k0)) : 0;
            const path = mix(r, 147.2 + rb, w), amp = mix(1.15 / Math.sqrt(1 + r / 70), mix(1.25, 0.34, hk) / Math.sqrt(1 + rb / 34), w);
            const c = 0.5 + 0.5 * Math.cos(TAU * (path / lam - wt)), c3 = c * c * c * amp, dx = mix(ax / r, bx / rb, w), dy = mix(ay / r, by / rb, w);
            put(i, X, Y, Math.atan2(dy, dx) + Math.PI / 2, 1 + 4.6 * c3, 0.7 + 0.5 * c3, blend(BLUE, AMBER, w), (0.1 + 0.95 * c3) * edge, c3 * 0.55 * edge);
          }
        }
      };
    },

    // Half-bridge gate timing. Where both transistors conduct, it sparks.
    weld(root, stage, ctl) {
      stage.insertAdjacentHTML('beforeend', '<span class="tag" data-a>High-side MOSFET</span><span class="tag" data-b>Low-side MOSFET</span>');
      ctl.innerHTML = `<label>Dead time <output></output><input type="range" min="0" max="500" step="10" value="60"></label><div class="seg" role="group" aria-label="Gate resistor"><button type="button" value="360" aria-pressed="true">10 Ω gate resistor</button><button type="button" value="100" aria-pressed="false">1 Ω</button></div><p data-say aria-live="polite"></p>`;
      const input = ctl.querySelector('input'), out = ctl.querySelector('output'), note = ctl.querySelector('[data-say]'), la = stage.querySelector('[data-a]'), lb = stage.querySelector('[data-b]');
      const PX = 0.12, PER = 220, H = 58; let tail = 360, d = 60 * PX, w = tail * PX, heat = 1, sh = 0;
      const tell = () => { const v = +input.value, over = tail - v; out.textContent = v + ' ns'; say(note, over > 0 ? `Both MOSFETs conduct for ${over} ns, so the supply is shorted straight through them.` : 'Safe. One is fully off before the other turns on.'); };
      input.addEventListener('input', () => { tell(); poke(); }); seg(ctl.querySelector('.seg'), v => { tail = +v; tell(); });
      tell();
      // Walk a filing along one gate waveform: rise, on, turn-off tail, off.
      let ox = 0, oy = 0, oa = 0;
      const along = (q, top) => {
        const tl_ = Math.hypot(w, H), off = Math.max(4, PER - top - w), tot = H + top + tl_ + off; let k = q * tot;
        if (k < H) { ox = 0; oy = H - k; oa = Math.PI / 2; return; } k -= H;
        if (k < top) { ox = k; oy = 0; oa = 0; return; } k -= top;
        if (k < tl_) { const u = k / tl_; ox = top + u * w; oy = H * u ** 1.7; oa = Math.atan2(H * 1.7 * u ** 0.7, w); return; } k -= tl_;
        ox = top + w + k; oy = H; oa = 0;
      };
      return {
        w: 360, h: 290,
        fill(t, g, dt) {
          const ease = still ? 1 : 1 - Math.exp(-dt * 9); d += (+input.value * PX - d) * ease; w += (tail * PX - w) * ease;
          const over = w - d, z = g.s, left = (g.X - g.ox) / z, span = g.W / z, nP = Math.ceil(span / PER) + 2, wide = nP * PER, Y1 = 34, Y2 = 168;
          heat += ((over > 0 ? clamp(over / 40, 0.18, 1) : 0) - heat) * ease; sh = (sh + dt * 42) % wide;
          la.style.transform = `translate(${g.lx(left) + 20}px,${g.ly(Y1 - 30)}px)`; lb.style.transform = `translate(${g.lx(left) + 20}px,${g.ly(Y2 + H + 7)}px)`;
          const nT = Math.floor(N * 0.31), wrap = x => { x = (x - sh) % wide; return (x < 0 ? x + wide : x) - PER + left; };
          const fade = x => smooth(left, left + 24, x) * smooth(left + span, left + span - 24, x);
          for (let i = 0; i < N; i++) {
            if (i < nT * 2) {
              const lo = i >= nT; along(q1[i], lo ? Math.max(20, 130 - 2 * d) : 90);
              const x = wrap(ox + (lo ? 90 + d : 0) + Math.floor(q2[i] * nP) * PER), j = (q3[i] - 0.5) * 4.4, on = oy < H * 0.92;
              put(i, g.ox + (x + (oa > 1 ? j : 0)) * z, g.oy + ((lo ? Y2 : Y1) + oy + (oa > 1 ? 0 : j)) * z, oa, 4.2, 0.95, lo ? CYAN : BLUE, (on ? 1 : 0.42) * fade(x), on ? 0.4 : 0); continue;
            }
            if (q3[i] < heat && over > 0) {
              const c = t * (0.75 + q4[i] * 0.6) + q1[i], n = Math.floor(c), u = c - n, a = -Math.PI / 2 + (rnd(i, n + 11.3) - 0.5) * 2.7, v = 46 + 150 * rnd(i, n + 11.8) ** 2;
              const x0 = wrap((rnd(i, n + 11.5) < 0.5 ? 90 + d : PER) + rnd(i, n + 11.9) * over + Math.floor(q2[i] * nP) * PER), vx = Math.cos(a) * v, vy = Math.sin(a) * v + 230 * u;
              const col = u < 0.35 ? blend(WHITE, AMBER, u / 0.35) : blend(AMBER, RED, (u - 0.35) / 0.65);
              put(i, g.ox + (x0 + vx * u) * z, g.oy + (Y2 - 22 + Math.sin(a) * v * u + 115 * u * u) * z, Math.atan2(vy, vx), 1.4 + Math.hypot(vx, vy) * 0.03, 0.95, col, (1 - u) * fade(x0), 1 - u);
            } else put(i, g.X + q1[i] * g.W, g.oy + (Y2 + H + 34 + (q2[i] ** 3) * 16) * z, q4[i] * Math.PI, 2.2, 0.8, AMBER, 0.2 + 0.2 * q3[i], 0);
          }
        }
      };
    },

    // 9-slot, 12-pole outrunner. Slot pitch is 240 electrical degrees, so the teeth run A, C, B.
    motor(root, stage, ctl) {
      stage.insertAdjacentHTML('beforeend', '<div class="grab spin" tabindex="0" role="button" aria-label="Rotor. Swipe sideways, or use the arrow keys, to spin it"></div>');
      ctl.innerHTML = '<p><b data-rpm></b> Swipe the motor to spin it. Pink and blue are opposite magnetic poles, and the filings between them follow the field.</p>';
      const hit = stage.querySelector('.spin'), rpm = ctl.querySelector('[data-rpm]'), PH = [0, 2, 1];
      let th = 0.2, w = still ? 0 : 4, held = false, last = 0, t0 = 0, geo = null;
      const ang = e => { const [x, y] = geo.local(e); return Math.atan2(y - 160, x - 160); };
      drag(hit, (e, first) => {
        if (!geo) return; const a = ang(e), n = performance.now();
        if (first) { held = true; w = 0; } else { let d_ = a - last; d_ -= TAU * Math.round(d_ / TAU); th += d_; w = clamp(w * 0.55 + d_ / Math.max(0.004, (n - t0) / 1000) * 0.45, -46, 46); }
        last = a; t0 = n;
      }, () => { held = false; if (performance.now() - t0 > 90) w = 0; });
      arrows(hit, x => { if (still) th += x * 0.12; else w = clamp(w + x * 6, -46, 46); });
      return {
        w: 320, h: 320,
        fill(t, g, dt) {
          geo = g; const z = g.s; hit.style.cssText = `width:${300 * z}px;height:${300 * z}px;transform:translate(${g.lx(160)}px,${g.ly(160)}px) translate(-50%,-50%)`;
          if (!held) { th += w * dt; const rest = still ? 0 : 1.1 * (Math.sign(w) || 1); w += (rest - w) * (1 - Math.exp(-dt / 2.4)); } else if (performance.now() - t0 > 90) w = 0;
          say(rpm, Math.round(Math.abs(w) * 60 / TAU) + ' rpm.');
          const fast = Math.min(1, Math.abs(w) / 30), nM = Math.floor(N * 0.33), nR = Math.floor(N * 0.42), nC = Math.floor(N * 0.68), nA = Math.floor(N * 0.93);
          for (let i = 0; i < N; i++) {
            let r, a, dir, l = 3.4, c, o = 0.95, h = 0.35;
            if (i < nM) { const m = Math.floor(q1[i] * 12); r = 111 + 20 * q2[i]; a = (m + 0.07 + 0.86 * (q1[i] * 12 - m)) / 12 * TAU + th; dir = a + fast * 1.45; l = 3 + fast * 7; c = m % 2 ? PINK : BLUE; }
            else if (i < nR) { r = 137 + 5 * q2[i]; a = q1[i] * TAU + th; dir = a + Math.PI / 2; l = 4 + fast * 9; c = WHITE; o = 0.85; h = 0.15; }
            else if (i < nC) { // coils: brightness follows the voltage in that phase
              const k = Math.floor(q1[i] * 9), e = Math.sin(6 * th - PH[k % 3] * TAU / 3), b = k / 9 * TAU, u = 46 + 36 * q2[i], v = (q3[i] - 0.5) * 34;
              const x = Math.cos(b) * u - Math.sin(b) * v, y = Math.sin(b) * u + Math.cos(b) * v, p = Math.abs(e);
              put(i, g.ox + (160 + x) * z, g.oy + (160 + y) * z, b + Math.PI / 2, 3.6, 0.95, blend(WHITE, e > 0 ? PINK : BLUE, clamp(p * 1.6, 0, 1)), 0.22 + 0.76 * p, p * 0.6); continue;
            } else if (i < nA) { r = 34 + 74 * Math.sqrt(q2[i]); a = q1[i] * TAU; const p = 6 * (a - th) - Math.PI / 2; dir = a + Math.atan2(Math.cos(p), Math.sin(p)); const f = (r / 108) ** 4; l = 2 + 3 * f; c = blend(WHITE, Math.sin(p) > 0 ? BLUE : PINK, 0.55); o = 0.07 + 0.7 * f; h = 0; }
            else { const u = (q2[i] + t * (0.05 + fast * 0.5)) % 1; r = 146 + (14 + 90 * fast) * u; a = q1[i] * TAU + th * 0.6; dir = a + Math.PI / 2 - 0.5 * fast; l = 2.5 + fast * 6; c = hue(a * 2); o = (1 - u) * (0.12 + 0.8 * fast); h = fast * 0.6; }
            put(i, g.ox + (160 + Math.cos(a) * r) * z, g.oy + (160 + Math.sin(a) * r) * z, dir, l, 0.95, c, o, h);
          }
        }
      };
    },

    // Power flowing down a line. Solved PowerWorld cases; falling sparks are losses in true proportion.
    grid(root, stage, ctl) {
      const D = [[100, 1.026, -50, 0.9], [200, 1.025, -40, 2.7], [300, 1.020, -18, 5.6], [400, 1.012, 15, 9.9], [500, 1.001, 62, 15.7], [600, 0.984, 125, 23.2], [700, 0.962, 208, 33.0]];
      stage.insertAdjacentHTML('beforeend', '<span class="tag" data-g>Generator</span><span class="tag big" data-v></span><span class="tag" data-i>Rest of the grid</span>');
      ctl.innerHTML = `<label>Generator output <output></output><input type="range" min="0" max="6" step="1" value="6"></label><dl class="read"><div><dt data-ql></dt><dd data-q></dd></div><div><dt>lost as heat in the line</dt><dd data-p></dd></div></dl>`;
      const c$ = s => ctl.querySelector(s), s$ = s => stage.querySelector(s), input = c$('input');
      let mw = 700, dv = 0.038, ls = 33, ph = 0;
      const tell = () => { const [m, v, r, l] = D[+input.value]; c$('output').textContent = m + ' MW'; input.setAttribute('aria-valuetext', m + ' megawatts'); s$('[data-v]').textContent = v.toFixed(3) + ' p.u.'; c$('[data-q]').textContent = Math.abs(r) + ' Mvar'; c$('[data-ql]').textContent = r < 0 ? 'absorbed by the generator' : 'supplied by the generator'; c$('[data-p]').textContent = l.toFixed(1) + ' MW'; };
      input.addEventListener('input', () => { tell(); poke(); }); tell();
      const X0 = 66, X1 = 294, Y0 = 92, GY = 246;
      return {
        w: 360, h: 270,
        fill(t, g, dt) {
          const e = still ? 1 : 1 - Math.exp(-dt * 7), [m, v, , l] = D[+input.value]; mw += (m - mw) * e; dv += (1 - v - dv) * e; ls += (l - ls) * e; ph += dt * (0.1 + mw / 2600);
          const z = g.s, sag = dv * 1750, yy = x => { const k = clamp((x - X0) / (X1 - X0), 0, 1); return Y0 + 4 * sag * k * (1 - k); };
          const P = (el, x, y) => { el.style.transform = `translate(${g.lx(x)}px,${g.ly(y)}px) translate(-50%,0)`; };
          P(s$('[data-g]'), 40, GY + 8); s$('[data-i]').style.transform = `translate(${g.lx(354)}px,${g.ly(GY + 8)}px) translate(-100%,0)`; P(s$('[data-v]'), 180, Math.min(Y0, Y0 + sag) - 50);
          const nT = Math.floor(N * 0.17), nR = nT + Math.floor(N * 0.03), nG = nR + Math.floor(N * 0.07), nF = N - nG, active = mw / 700, lost = ls / mw;
          for (let i = 0; i < N; i++) {
            if (i < nT) { // three lattice towers
              const k = Math.floor(q1[i] * 3), cx = [X0, 180, X1][k], top = yy(cx) - 2, u = q2[i], y = mix(top, GY, u), half = 2 + 13 * u * u, m_ = q3[i], a = (GY - top) / 2 / 26;
              if (m_ < 0.5) { const sd = m_ < 0.25 ? -1 : 1; put(i, g.ox + (cx + sd * half) * z, g.oy + y * z, Math.atan2(GY - top, sd * 13), 3.6, 0.8, WHITE, 0.75, 0); }
              else if (m_ < 0.86) { const c = (u * 6) % 1, sd = Math.floor(u * 6) % 2 ? 1 : -1; put(i, g.ox + (cx + sd * half * (2 * c - 1)) * z, g.oy + y * z, Math.atan2((GY - top) / 6, sd * half * 2), 3, 0.7, WHITE, 0.4, 0); }
              else put(i, g.ox + (cx + (q4[i] - 0.5) * 34) * z, g.oy + (top + 13) * z, 0, 3.4, 0.9, WHITE, 0.75, 0); continue;
            }
            if (i < nR) { const k = Math.floor(q1[i] * 40) / 40; put(i, g.X + (k + q3[i] * 0.008) * g.W, g.oy + Y0 * z, 0, 2.6, 0.7, WHITE, 0.32, 0); continue; }
            if (i < nG) { const a = q1[i] * TAU + ph * 9, r = 24 * Math.sqrt(q2[i]), arm = 0.5 + 0.5 * Math.cos(3 * (a - ph * 9) + 0); put(i, g.ox + (24 + Math.cos(a) * r) * z, g.oy + (Y0 + Math.sin(a) * r) * z, a + Math.PI / 2, 3.6, 0.9, blend(CYAN, WHITE, arm), 0.35 + 0.65 * arm, 0.35); continue; }
            const s = (i - nG) / nF;
            if (q3[i] > active) { put(i, g.X + q1[i] * g.W, g.oy + (GY + q2[i] ** 2 * 5) * z, 0, 2.4, 0.7, WHITE, 0.16, 0); continue; }
            const left = (g.X - g.ox) / z, wide = g.W / z, start = Math.max(left, 48), run = left + wide - start;
            if (q4[i] < lost) { // heat: drops off somewhere along the span
              const c = ph * 1.5 + q1[i], n = Math.floor(c), u = c - n, x = mix(X0, X1, rnd(i, n + 11.3)) + (rnd(i, n + 11.7) - 0.5) * 30 * u;
              put(i, g.ox + x * z, g.oy + mix(yy(x), GY, u * u) * z, Math.PI / 2 + (rnd(i, n + 11.7) - 0.5) * 0.4, 2 + 5 * u, 1.15, blend(AMBER, RED, u), 1 - u * u * 0.75, 1); continue;
            }
            const x = start + ((s * 7.13 + q1[i] + ph) % 1) * run, y = yy(x), sl = (yy(x + 1) - yy(x - 1)) / 2;
            put(i, g.ox + x * z, g.oy + (y + (q2[i] - 0.5) * (1.5 + 9 * active)) * z, Math.atan2(sl, 1), 3 + 4 * active, 0.9, blend(CYAN, BLUE, clamp((x - 60) / 240, 0, 1)), 0.95 * smooth(left + wide, left + wide - 20, x), 0.45);
          }
        }
      };
    },

    // Ball held up by air. Simulated PID loop with the same gains and the same turbulence at both rates.
    ball(root, stage, ctl) {
      stage.insertAdjacentHTML('beforeend', '<div class="grab target" tabindex="0" role="slider" aria-label="Requested height" aria-valuemin="0" aria-valuemax="100"><i></i></div><span class="tag" data-h>height over the last few seconds</span>');
      ctl.innerHTML = `<div class="seg" role="group" aria-label="Update rate"><button type="button" value="0.2" aria-pressed="false">5 Hz, before</button><button type="button" value="0.05" aria-pressed="true">20 Hz, after</button></div><p data-say aria-live="polite"></p>`;
      const mark = stage.querySelector('.target'), tag = stage.querySelector('[data-h]'), note = ctl.querySelector('[data-say]'), M = 170, hist = Array(M).fill(0.3), goal = Array(M).fill(0.3), BX = 82, RB = 37;
      let x = 0.3, v = 0, a = 0, u = 0, I = 0, last = 0.3, sp = 0.3, Ts = 0.05, wait = 0, tick = 0, auto = 1.4, mine = false, gust = 0, air = 0, roll = 0, geo = null;
      const Yh = h => 262 - h * 206;
      const one = dt => {
        if ((wait -= dt) <= 0) { const e = sp - x; I = clamp(I + e * Ts * 0.3, -1, 1); u = clamp(2.6 * e + I - (x - last) / Ts, -1, 1.2); last = x; wait += Ts; }
        a += (u - a) * dt / 0.10; gust += (Math.random() - 0.5) * 15 * Math.sqrt(dt) - gust * dt * 3; v += (a * 4 - 0.9 * v + gust * 0.12) * dt; x += v * dt;
        if (x < 0) { x = 0; v = 0; } if (x > 1) { x = 1; v = 0; }
      };
      const run = dt => { for (let k = 0; k < 4; k++) one(dt / 4); if ((tick += dt) > 0.034) { tick %= 0.034; hist.push(x); hist.shift(); goal.push(sp); goal.shift(); } air += dt * (0.55 + 0.32 * u); roll += dt * (0.5 + v); };
      const settle = () => { for (let k = 0; k < 360; k++) run(1 / 60); };
      const tell = () => say(note, Ts > 0.1 ? 'Five corrections a second is too slow for these gains, so the ball keeps bouncing past the target.' : 'Four times as many corrections, same gains, and the ball settles. Drag the marker to move the target.');
      const move = s => { mine = true; sp = clamp(s, 0.05, 0.95); mark.setAttribute('aria-valuenow', Math.round(sp * 100)); if (still) settle(); };
      drag(mark, e => { if (geo) move((262 - geo.local(e)[1]) / 206); }); arrows(mark, (p, q) => move(sp + (p - q) * 0.05));
      seg(ctl.querySelector('.seg'), s => { Ts = +s; wait = 0; v -= 0.7; auto = Math.min(auto, 0.3); tell(); if (still) settle(); });
      if (still) { sp = 0.66; settle(); } tell();
      return {
        w: 360, h: 300,
        fill(t, g, dt) {
          geo = g; if (!still) { if (!mine && (auto -= dt) <= 0) { sp = sp > 0.5 ? 0.26 : 0.76; auto = 4.8; } run(dt); }
          const z = g.s, by = Yh(x), nA = Math.floor(N * 0.46), nB = Math.floor(N * 0.76), nW = Math.floor(N * 0.84), nP = Math.floor(N * 0.97), cr = Math.cos(roll), sr = Math.sin(roll), right = (g.X + g.W - g.ox) / z - 18;
          mark.style.transform = `translate(${g.lx(BX + 58)}px,${g.ly(Yh(sp))}px)`; tag.style.transform = `translate(${g.lx(right)}px,${g.ly(278)}px) translate(-100%,0)`;
          for (let i = 0; i < N; i++) {
            if (i < nA) { // air: streamlines of flow past a cylinder
              const y = 296 - ((q2[i] + air * (0.8 + 0.4 * q3[i])) % 1) * 300, x0 = (q1[i] - 0.5) * 98, dy = y - by, sg = x0 < 0 ? -1 : 1; let X = Math.abs(x0), Z = Math.max(X, 1);
              if (Math.abs(dy) < 130) { Z = Math.sqrt(X * X * 0.25 + RB * RB * Math.exp(-dy * dy / 1500)) + X * 0.5; Z = Math.min(Z, 53); }
              const push = clamp(1 - Math.abs(dy) / 80, 0, 1), lean = dy > 0 ? 1 : -1;
              put(i, g.ox + (BX + sg * Z) * z, g.oy + y * z, Math.PI / 2 + sg * lean * push * 0.55 * (1 - X / 60), 3 + 3 * push, 0.75, blend(CYAN, WHITE, push * 0.6), (0.28 + 0.55 * push) * smooth(300, 268, y) * smooth(-4, 26, y), push * 0.4); continue;
            }
            if (i < nB) { // ball: points on a turning sphere
              const k = (i - nA) / (nB - nA), Zs = 1 - 2 * k, r = Math.sqrt(1 - Zs * Zs), p = i * 2.399963, sx = r * Math.cos(p), sy0 = Zs, sz0 = r * Math.sin(p), sy = sy0 * cr - sz0 * sr, sz = sy0 * sr + sz0 * cr;
              const lit = clamp(0.35 + 0.65 * (sz * 0.7 - sx * 0.35 - sy * 0.55), 0, 1);
              put(i, g.ox + (BX + sx * RB) * z, g.oy + (by + sy * RB) * z, Math.atan2(sy, sx) + Math.PI / 2, 3.2, 0.9, blend(PINK, WHITE, lit), sz > 0 ? 0.35 + 0.65 * lit : 0.08, sz > 0 ? lit * 0.4 : 0); continue;
            }
            if (i < nW) { put(i, g.ox + (BX + (q3[i] < 0.5 ? -56 : 56) + (q4[i] - 0.5) * 3) * z, g.oy + (6 + q1[i] * 290) * z, Math.PI / 2, 4, 0.85, WHITE, 0.85, 0.1); continue; }
            const k = i < nP ? q1[i] : (Math.floor(q1[i] * 26) + 0.4 * q3[i]) / 26, f = k * (M - 1), j = Math.floor(f), src = i < nP ? hist : goal, val = mix(src[j], src[Math.min(M - 1, j + 1)], f - j), px = mix(170, right, k), sl = (src[Math.min(M - 1, j + 1)] - src[j]) * -206 / ((right - 170) / M);
            put(i, g.ox + px * z, g.oy + (Yh(val) + (i < nP ? (q2[i] - 0.5) * 2.6 : 0)) * z, i < nP ? Math.atan(sl) : 0, 3.4, 0.9, i < nP ? PINK : AMBER, (i < nP ? 0.95 : 0.7) * (0.15 + 0.85 * k), i < nP ? 0.4 * k : 0);
          }
        }
      };
    },

    // The LCD wiring fault on the home-monitor board: it came back on A3 and A4, and needs A4 and A5.
    board(root, stage, ctl) {
      const px = i => 40 + i * 56, END = [{ n: 'SDA', x: 140, c: AMBER, pin: 3, want: 4 }, { n: 'SCL', x: 220, c: CYAN, pin: 4, want: 5 }], pos = END.map(e => [px(e.pin), 42]);
      stage.insertAdjacentHTML('beforeend', [0, 1, 2, 3, 4, 5].map(i => `<span class="tag" data-p="${i}">A${i}</span>`).join('') + END.map((e, i) => `<span class="tag" data-t="${i}">${e.n}</span><div class="grab plug" data-e="${i}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="5" aria-label="${e.n} wire. Drag it, or use the arrow keys, to choose a pin"><i></i></div>`).join(''));
      ctl.innerHTML = '<p data-say aria-live="polite"></p>';
      const note = ctl.querySelector('[data-say]'), G = { H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], ',': [0, 0, 0, 0, 6, 4, 8], '’': [6, 4, 8, 0, 0, 0, 0], M: [17, 27, 21, 21, 17, 17, 17], A: [14, 17, 17, 31, 17, 17, 17], R: [30, 17, 17, 30, 20, 18, 17], ' ': [0, 0, 0, 0, 0, 0, 0] };
      const TXT = 'HI, I’M HARI', COL = TXT.length * 6 - 1, lit = (c, r) => c % 6 < 5 && (G[TXT[Math.floor(c / 6)]][r] >> (4 - c % 6)) & 1;
      const WAYS = [[[-40, 104], [22, 104], [58, 140], [58, 196]], [[-40, 124], [14, 124], [40, 150], [40, 196]], [[400, 92], [336, 92], [300, 128], [300, 196]], [[400, 112], [344, 112], [320, 136], [320, 196]]];
      const LEN = WAYS.map(w => w.slice(1).reduce((s, p, j) => s + Math.hypot(p[0] - w[j][0], p[1] - w[j][1]), 0)), SUM = LEN.reduce((a, b) => a + b);
      let geo = null, held = -1, shown = still ? 0 : 0, ok = false;
      const check = () => {
        ok = END.every(e => e.pin === e.want); if (!ok) shown = 0; else if (still) shown = COL + 1;
        END.forEach((e, i) => { const h = stage.querySelector(`[data-e="${i}"]`); h.setAttribute('aria-valuenow', e.pin); h.setAttribute('aria-valuetext', 'pin A' + e.pin); });
        say(note, ok ? 'It’s alive. On the real board I made this fix by hand.' : 'This is how the board came back: the LCD on A3 and A4. The Uno’s I²C pins are A4 (SDA) and A5 (SCL). Drag the wires to fix it.');
      };
      const plug = (i, pin) => { pin = clamp(pin, 0, 5); const o = END[1 - i]; if (o.pin === pin) o.pin = END[i].pin; END[i].pin = pin; check(); };
      END.forEach((e, i) => { const h = stage.querySelector(`[data-e="${i}"]`); drag(h, ev => { if (geo) { held = i; const p = geo.local(ev); pos[i] = [clamp(p[0], 12, 348), clamp(p[1], 30, 170)]; } }, () => { held = -1; plug(i, Math.round((pos[i][0] - 40) / 56)); }); arrows(h, x => x && plug(i, e.pin + x)); });
      check();
      return {
        w: 360, h: 306,
        fill(t, g, dt) {
          geo = g; const z = g.s, k = still ? 1 : 1 - Math.exp(-dt * 14); END.forEach((e, i) => { if (held !== i) { pos[i][0] += (px(e.pin) - pos[i][0]) * k; pos[i][1] += (42 - pos[i][1]) * k; } });
          if (ok && !still) shown = Math.min(COL + 1, shown + dt * 60);
          const at = (el, x, y) => { el.style.transform = `translate(${g.lx(x)}px,${g.ly(y)}px) translate(-50%,-50%)`; };
          stage.querySelectorAll('[data-p]').forEach((el, i) => at(el, px(i), 12)); END.forEach((e, i) => { at(stage.querySelector(`[data-e="${i}"]`), ...pos[i]); at(stage.querySelector(`[data-t="${i}"]`), e.x + (i ? 24 : -24), 186); });
          const nL = Math.floor(N * 0.46), nE = Math.floor(N * 0.54), nW = Math.floor(N * 0.78), nP = Math.floor(N * 0.83), cw = 292 / COL, blink = Math.floor(t * 4);
          for (let i = 0; i < N; i++) {
            if (i < nL) { // LCD cells
              const c = Math.min(COL - 1, Math.floor(q1[i] * COL)), r = Math.min(6, Math.floor(q2[i] * 7)), on = ok && c < shown && lit(c, r), fresh = ok ? clamp(1 - (shown - c) / 10, 0, 1) : 0, junk = !ok && rnd(c * 7 + r, blink) > 0.93;
              put(i, g.ox + (34 + (c + 0.2 + 0.6 * q3[i]) * cw) * z, g.oy + (222 + (r + 0.15 + 0.7 * q4[i]) * 8) * z, on ? 0 : Math.PI / 2, on ? 1.7 : 1.1, on ? 1.15 : 0.7, on ? blend(WHITE, CYAN, 0.25 + fresh * 0.6) : BLUE, on ? 1 : junk ? 0.75 : 0.17, on ? 0.45 + fresh * 0.5 : 0); continue;
            }
            if (i < nE) { const p = q1[i] * 2 * (316 + 82), h = p < 316 || (p >= 398 && p < 714), x = p < 316 ? 22 + p : p < 398 ? 338 : p < 714 ? 338 - (p - 398) : 22, y = p < 316 ? 208 : p < 398 ? 208 + p - 316 : p < 714 ? 290 : 290 - (p - 714); put(i, g.ox + x * z, g.oy + y * z, h ? 0 : Math.PI / 2, 4, 0.85, WHITE, 0.7, 0.1); continue; }
            if (i < nW) { // the two wires
              const j = i % 2, e = END[j], [ex, ey] = pos[j], u = ok ? (q1[i] + t * 0.45 * (j ? 1 : -1) + 10) % 1 : q1[i], m = 1 - u, bend = 70;
              const x = m * m * m * e.x + 3 * m * m * u * e.x + 3 * m * u * u * ex + u * u * u * ex, y = m * m * m * 206 + 3 * m * m * u * (206 - bend) + 3 * m * u * u * (ey + bend) + u * u * u * ey;
              const dx = 6 * m * u * (ex - e.x), dy = -3 * m * m * bend + 6 * m * u * (ey + 2 * bend - 206) - 3 * u * u * bend, ps = ok ? 0.5 + 0.5 * Math.cos((u * 3) * TAU) : 0, jit = (q2[i] - 0.5) * 5;
              put(i, g.ox + (x + jit) * z, g.oy + y * z, Math.atan2(dy, dx), 4, 0.95, ok ? blend(e.c, WHITE, ps * 0.6) : e.c, ok ? 0.55 + 0.45 * ps : 0.6, ok ? 0.3 + ps * 0.6 : 0.05); continue;
            }
            if (i < nP) { const p = Math.floor(q1[i] * 6), a = q2[i] * TAU; put(i, g.ox + (px(p) + Math.cos(a) * 11) * z, g.oy + (42 + Math.sin(a) * 11) * z, a + Math.PI / 2, 2.8, 0.9, WHITE, 0.85, 0.15); continue; }
            let p = (q1[i] + q2[i] * 0.37) % 1 * SUM, n = 0; while (p > LEN[n]) p -= LEN[n++]; // signals on the copper
            const way = WAYS[n]; let s = 1, r = p; for (;;) { const l = Math.hypot(way[s][0] - way[s - 1][0], way[s][1] - way[s - 1][1]); if (r <= l || s === way.length - 1) { const f = Math.min(1, r / l), beat = Math.max(0, Math.cos((p / 90 - t * 0.7 + n * 0.31) * TAU)) ** 6, a = Math.atan2(way[s][1] - way[s - 1][1], way[s][0] - way[s - 1][0]); put(i, g.ox + (mix(way[s - 1][0], way[s][0], f) + (q3[i] - 0.5) * 2.4) * z, g.oy + (mix(way[s - 1][1], way[s][1], f) + (q4[i] - 0.5) * 2.4) * z, a, 3.4, 0.8, blend(BLUE, WHITE, beat), 0.32 + 0.68 * beat, beat * 0.7); break; } r -= l; s++; }
          }
        }
      };
    },

    // Six guitar strings, E A D G B E. Swipe across them.
    strings(root, stage, ctl) {
      const HZ = [82.41, 110, 146.83, 196, 246.94, 329.63], K = 6, amp = Array(K).fill(0), at = Array(K).fill(0), pick = Array(K).fill(0.3), buf = []; let geo = null, lx = null, first = 0.5, mine = false;
      const X = k => (k + 0.5) / K;
      const note = (k, vol) => {
        const A = ctx; if (!A || A.state !== 'running') return;
        if (!buf[k]) { const r = A.sampleRate, n = Math.floor(r * 2.4), b = A.createBuffer(1, n, r), d = b.getChannelData(0), p = Math.round(r / HZ[k]); let lp = 0; for (let i = 0; i < p; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.55; d[i] = lp; } for (let i = p; i < n; i++) d[i] = 0.4985 * (d[i - p] + d[Math.max(0, i - p - 1)]); for (let i = 0; i < 900; i++) d[n - 1 - i] *= i / 900; buf[k] = b; }
        const s = A.createBufferSource(), g = A.createGain(); s.buffer = buf[k]; g.gain.value = vol; s.connect(g).connect(A.destination); s.start();
      };
      const pluck = (k, y, v) => { mine = true; amp[k] = clamp(v, 0.35, 1); at[k] = 0; pick[k] = clamp(y, 0.12, 0.88); note(k, 0.55 * amp[k]); poke(); };
      const cross = e => { if (!geo) return; const x = (e.pageX - geo.X) / geo.W, y = (e.pageY - geo.Y) / geo.H; if (lx !== null) for (let k = 0; k < K; k++) if ((lx - X(k)) * (x - X(k)) <= 0 && lx !== x) pluck(k, y, 0.4 + Math.abs(x - lx) * 9); lx = x; };
      stage.addEventListener('pointerdown', e => { sound(); lx = null; cross(e); const k = clamp(Math.floor(lx * K), 0, K - 1); if (Math.abs(lx - X(k)) < 0.06) pluck(k, (e.pageY - geo.Y) / geo.H, 0.8); });
      stage.addEventListener('pointermove', cross); stage.addEventListener('pointerleave', () => { lx = null; }); stage.addEventListener('pointerup', () => { sound(); });
      stage.tabIndex = 0; stage.setAttribute('role', 'button'); stage.setAttribute('aria-label', 'Six guitar strings. Press Enter to strum');
      stage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sound(); for (let k = 0; k < K; k++) setTimeout(() => pluck(k, 0.3, 0.8), k * 45); } });
      return {
        start() { if (!mine) first = 1.5; },
        fill(t, g, dt) {
          geo = g; if (!still && !mine && (first -= dt) <= 0) { first = 5.5; for (let k = 0; k < K; k++) setTimeout(() => { if (!mine) { amp[k] = 0.85; at[k] = 0; pick[k] = 0.3; } }, k * 90); }
          for (let k = 0; k < K; k++) { at[k] += dt; amp[k] *= Math.exp(-dt * (0.45 + k * 0.08)); }
          const A = still ? 0 : Math.min(g.W / K * 0.42, 46);
          for (let i = 0; i < N; i++) {
            const k = i % K, y = q1[i], th_ = 1.9 - k * 0.22, w = TAU * (2.1 + k * 0.42); let s = 0, ds = 0;
            for (let n = 1; n < 6; n++) { const c = Math.sin(n * Math.PI * pick[k]) / (n * n) * Math.cos(n * w * at[k]) * Math.exp(-at[k] * n * 0.35); s += c * Math.sin(n * Math.PI * y); ds += c * n * Math.PI * Math.cos(n * Math.PI * y); }
            const D = s * amp[k] * A * 1.2, live = clamp(amp[k] * 1.6, 0, 1), slope = ds * amp[k] * A * 1.2 / g.H;
            put(i, g.X + X(k) * g.W + D + (q2[i] - 0.5) * 2 * th_, g.Y + y * g.H, Math.PI / 2 - Math.atan(slope), 4.2, 0.8, blend(INK, hue(k * 0.53 + y * 1.6 + at[k] * 0.5), live), 0.9, 0);
          }
        }
      };
    }
  };

  /* ---------- drawing ---------- */
  const cv = document.createElement('canvas'); cv.className = 'field'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }), c2 = gl ? null : cv.getContext('2d');
  const V = new Float32Array(N * 10); let vw = 0, vh = 0, dpr = 1, U = null, dirty = true;
  const setup = () => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec2 b; layout(location=3) in vec4 c;
      uniform vec3 view; uniform float soft; out vec2 p; out vec2 s; out vec4 col;
      void main(){ float h=a.w, w=b.x, pad=soft>0.? 11.*b.y+w : 1.; vec2 d=vec2(cos(a.z),sin(a.z)), n=vec2(-d.y,d.x);
        p=q*vec2(h+w+pad,w+pad); s=vec2(h,w); col=vec4(c.rgb, soft>0.? c.a*b.y : c.a);
        vec2 at=a.xy-vec2(0.,view.z)+d*p.x+n*p.y; if(col.a<.004) at=vec2(-99.); gl_Position=vec4(at.x/view.x*2.-1.,1.-at.y/view.y*2.,0.,1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 p; in vec2 s; in vec4 col; uniform float soft, scale, add; out vec4 o;
      void main(){ float d=length(vec2(max(abs(p.x)-s.x,0.),p.y))-s.y;
        if(soft>0.){ float g=exp(-d*d*.045)*.17*col.a; o=vec4(col.rgb*g,0.); } else { float k=clamp(.5-d*scale,0.,1.)*col.a; o=vec4(col.rgb*k,k*(1.-add)); } }`));
    gl.linkProgram(p); gl.useProgram(p); U = n => gl.getUniformLocation(p, n); U = { view: U('view'), soft: U('soft'), scale: U('scale'), add: U('add') };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, V.byteLength, gl.DYNAMIC_DRAW);
    [[1, 4, 0], [2, 2, 16], [3, 4, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(l, 1); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  if (gl) { setup(); cv.addEventListener('webglcontextlost', e => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => { setup(); size(); }); }
  const size = () => { vw = cv.clientWidth; vh = cv.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); if (gl) gl.viewport(0, 0, cv.width, cv.height); };
  let night = 0;
  const wipe = () => { if (gl) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else c2.clearRect(0, 0, cv.width, cv.height); dirty = false; };
  const paint = () => {
    const [x, y, a, l, w, r, g, b, o, h] = C, top = scrollY;
    if (gl) {
      for (let i = 0, k = 0; i < N; i++, k += 10) { V[k] = x[i]; V[k + 1] = y[i]; V[k + 2] = a[i]; V[k + 3] = l[i]; V[k + 4] = w[i]; V[k + 5] = h[i]; V[k + 6] = r[i]; V[k + 7] = g[i]; V[k + 8] = b[i]; V[k + 9] = o[i]; }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, V); wipe(); gl.uniform3f(U.view, vw, vh, top); gl.uniform1f(U.scale, dpr); gl.uniform1f(U.add, night * 0.55);
      if (night > 0.02) { gl.uniform1f(U.soft, night); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); }
      gl.uniform1f(U.soft, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
    } else {
      wipe(); c2.setTransform(dpr, 0, 0, dpr, 0, -top * dpr); c2.lineCap = 'round';
      for (let i = 0; i < N; i++) { if (y[i] < top - 9 || y[i] > top + vh + 9 || o[i] < 0.02) continue; const p = Math.cos(a[i]) * l[i], q = Math.sin(a[i]) * l[i]; c2.lineWidth = w[i] * 2; c2.strokeStyle = `rgba(${r[i] * 255 | 0},${g[i] * 255 | 0},${b[i] * 255 | 0},${o[i].toFixed(2)})`; c2.beginPath(); c2.moveTo(x[i] - p, y[i] - q); c2.lineTo(x[i] + p, y[i] + q); c2.stroke(); }
      c2.setTransform(1, 0, 0, 1, 0, 0);
    }
    dirty = true;
  };

  /* ---------- which figure, and the flight between them ---------- */
  const acts = [...document.querySelectorAll('[data-fig]')].map(root => {
    const name = root.dataset.fig; let stage = root, ctl = null;
    if (name !== 'word') { stage = root.querySelector('.stage'); ctl = root.querySelector('.ctl'); }
    return { stage, fig: FIG[name](root, stage, ctl), g: null };
  });
  const themed = [...document.querySelectorAll('[data-theme]')], page = document.documentElement;
  const geometry = a => {
    const r = a.stage.getBoundingClientRect(), f = a.fig, w = f.w || r.width, h = f.h || r.height, s = Math.min(r.width / w, r.height / h), X = r.left + scrollX, Y = r.top + scrollY, dx = (r.width - w * s) / 2, dy = (r.height - h * s) / 2;
    return a.g = { X, Y, W: r.width, H: r.height, s, ox: X + dx, oy: Y + dy, top: r.top, bottom: r.bottom, lx: x => dx + x * s, ly: y => dy + y * s, local: e => [(e.pageX - X - dx) / s, (e.pageY - Y - dy) / s] };
  };
  let cur = null, t0 = 0, dur = 1, clock = 2, prev = 0, paused = false, wake = 0, id = 0;
  const poke = () => { wake = 2; if (!id) id = requestAnimationFrame(frame); };
  const fly = (a, now, len) => { cur = a; for (let k = 0; k < 10; k++) S[k].set(C[k]);
    const top = scrollY - 40, low = scrollY + innerHeight + 40; // filings left far behind start from the edge of the screen
    for (let i = 0; i < N; i++) { const y = S[1][i]; if (y < top - 120) S[1][i] = top - q3[i] * 120; else if (y > low + 120) S[1][i] = low + q3[i] * 120; }
    t0 = now; dur = still ? 0 : len; if (a.fig.start) a.fig.start(); };
  function frame(now) {
    id = 0; let dt = clamp((now - prev) / 1000, 0, 0.05); prev = now;
    const mid = innerHeight * 0.52; let best = null, gap = 1e9;
    for (const a of acts) { const r = a.stage.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid) - (a === cur ? 40 : 0); if (d < gap) { gap = d; best = a; } }
    let dark = false; for (const el of themed) if (el.getBoundingClientRect().top < innerHeight * 0.55) dark = el.dataset.theme === 'dark';
    page.classList.toggle('dark', dark); night += ((dark ? 1 : 0) - night) * (still ? 1 : 1 - Math.exp(-dt * 7));
    if (best !== cur) fly(best, now, cur ? 1150 : 1500);
    const g = geometry(cur), seen = g.bottom > -160 && g.top < innerHeight + 160, moving = !still && !paused;
    if (seen || now - t0 < dur * 1.6) {
      if (!moving) dt = still ? 1 / 60 : 0;
      clock += moving ? dt : 0; cur.fig.fill(clock, g, dt);
      const el = now - t0;
      if (el >= dur * 1.45 || !dur) for (let k = 0; k < 10; k++) C[k].set(T[k]);
      else for (let i = 0; i < N; i++) {
        const u = clamp((el - q4[i] * dur * 0.45) / dur, 0, 1), e = u < 0.5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2, up = Math.sin(Math.PI * u), dx = tx[i] - S[0][i], dy = ty[i] - S[1][i], bow = (q3[i] - 0.5) * 0.5 * up;
        C[0][i] = S[0][i] + dx * e - dy * bow; C[1][i] = S[1][i] + dy * e + dx * bow;
        let a0 = S[2][i], a1 = u < 0.8 ? Math.atan2(dy, dx) : ta[i], k = u < 0.8 ? smooth(0, 0.25, u) : smooth(0.8, 1, u); if (u >= 0.8) a0 = Math.atan2(dy, dx);
        let da = a1 - a0; da -= Math.PI * Math.round(da / Math.PI); C[2][i] = u >= 1 ? ta[i] : a0 + da * k;
        C[3][i] = mix(S[3][i], tl[i], e) + up * 5; for (let n = 4; n < 10; n++) C[n][i] = mix(S[n][i], T[n][i], e);
      }
      paint();
    } else if (dirty) wipe();
    const busy = (moving && (seen || dirty)) || now - t0 < dur * 1.6 || Math.abs((dark ? 1 : 0) - night) > 0.01;
    if (busy || wake-- > 0) id = requestAnimationFrame(frame);
  }
  const boot = () => {
    size(); const w = innerWidth, h = innerHeight, y0 = scrollY;
    for (let i = 0; i < N; i++) { C[0][i] = q1[i] * w; C[1][i] = y0 + q2[i] * h; C[2][i] = q3[i] * Math.PI; C[3][i] = 3; C[4][i] = 0.8; const c = hue(q3[i] * Math.PI); C[5][i] = c[0]; C[6][i] = c[1]; C[7][i] = c[2]; C[8][i] = 0; }
    page.classList.add('live'); prev = performance.now(); poke();
  };
  addEventListener('scroll', poke, { passive: true });
  new ResizeObserver(() => { size(); poke(); }).observe(cv);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { prev = performance.now(); poke(); } });
  const pause = document.querySelector('[data-pause]');
  if (pause) { if (still) pause.hidden = true; pause.addEventListener('click', () => { paused = !paused; pause.textContent = paused ? 'Play' : 'Pause'; poke(); }); }
  Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]).then(boot);
}
