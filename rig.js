/* Everything that moves: the cable between pedals, the knobs and footswitches, and one toy per project.
   Things only animate while they are on screen, and hold still under reduced motion until touched. */
{
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, T = Math.PI * 2;
  const HERE = document.currentScript.src.replace(/[^/]*$/, '');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = k => 1 - (1 - clamp(k, 0, 1)) ** 3;
  const at = (svg, e) => { const m = svg.getScreenCTM(); return [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d]; };
  const say = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const make = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  const whileSeen = (el, step, first) => {
    let id = 0, last = 0;
    const f = t => { const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; step(dt); id = requestAnimationFrame(f); };
    new IntersectionObserver(([e]) => { cancelAnimationFrame(id); if (e.isIntersecting) { if (first) { first(); first = null; } last = performance.now(); id = requestAnimationFrame(f); } }).observe(el);
  };
  const drag = (handle, svg, move, end) => {
    let on = false;
    handle.addEventListener('pointerdown', e => { on = true; handle.setPointerCapture(e.pointerId); move(at(svg, e), true); });
    handle.addEventListener('pointermove', e => { if (on) move(at(svg, e), false); });
    const stop = () => { if (on) { on = false; if (end) end(); } };
    handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
  };
  const arrows = (el, fn) => el.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); fn(...d); }
  });

  /* ---------- pedal hardware ---------- */
  // Twist it, or slide sideways or up and down from its centre. The hidden range input does the keyboard and screen reader work.
  const knob = (box, o) => {
    const N = 11, k = make(`<div class="knob"><span class="cap"><svg viewBox="-60 -60 120 120" aria-hidden="true">${[...Array(N)].map((_, i) => `<path d="M0-55V-47" transform="rotate(${-135 + i * 27})"/>`).join('')}</svg><img src="${HERE}assets/knob.webp" alt="" width="560" height="560" draggable="false"><i></i></span><span class="lab">${o.label}<output></output></span><input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}" aria-label="${o.label}"></div>`);
    const cap = k.querySelector('.cap'), input = k.querySelector('input'), out = k.querySelector('output'), hand = k.querySelector('i'), ticks = [...k.querySelectorAll('path')];
    const show = () => { const f = (input.value - o.min) / (o.max - o.min); hand.style.transform = `rotate(${-135 + 270 * f}deg)`; ticks.forEach((t, i) => t.classList.toggle('on', i / (N - 1) <= f + 0.01)); say(out, o.text(+input.value)); input.setAttribute('aria-valuetext', o.text(+input.value)); };
    input.addEventListener('input', () => { show(); o.on(+input.value); });
    let f = 0, x = 0, y = 0, turn = false, on = false;
    cap.addEventListener('pointerdown', e => {
      const r = cap.getBoundingClientRect(); e.preventDefault(); on = true; cap.setPointerCapture(e.pointerId); x = e.clientX; y = e.clientY; f = (input.value - o.min) / (o.max - o.min);
      turn = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) > r.width * 0.27; k.classList.add('held');
    });
    cap.addEventListener('pointermove', e => {
      if (!on) return; const r = cap.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (turn) { let d = Math.atan2(e.clientY - cy, e.clientX - cx) - Math.atan2(y - cy, x - cx); d -= T * Math.round(d / T); f += d / (T * 0.75); } else f += (e.clientX - x - (e.clientY - y)) / 190;
      f = clamp(f, 0, 1); x = e.clientX; y = e.clientY; const was = input.value; input.value = o.min + f * (o.max - o.min); if (input.value !== was) { show(); o.on(+input.value); }
    });
    const stop = () => { on = false; k.classList.remove('held'); };
    cap.addEventListener('pointerup', stop); cap.addEventListener('pointercancel', stop);
    new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { k.classList.add('hey'); ob.disconnect(); } }, { threshold: 1 }).observe(cap);
    show(); box.append(k);
    return { set(v) { input.value = v; show(); } };
  };
  const stomp = (box, label, on, fn) => {
    const b = make(`<button type="button" class="stomp"${on === null ? '' : ` aria-pressed="${on}"`}><span class="sw"><img src="${HERE}assets/stomp.webp" alt="" width="560" height="560" draggable="false"></span><i class="led"></i><span class="lab">${label}</span></button>`);
    b.lit = v => { if (on === null) b.classList.toggle('lit', v); else b.setAttribute('aria-pressed', v); };
    b.addEventListener('click', () => fn(b.getAttribute('aria-pressed') !== 'true', b)); box.append(b); return b;
  };
  const choice = (box, name, list, fn) => {
    const s = make(`<div class="seg" role="group" aria-label="${name}">${list.map(([v, t], i) => `<button type="button" value="${v}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`), b = [...s.children];
    b.forEach(o => o.addEventListener('click', () => { b.forEach(p => p.setAttribute('aria-pressed', p === o)); fn(+o.value); })); box.append(s);
  };
  const shell = (root, svg) => { root.innerHTML = svg + '<div class="ctl"><div class="rig"></div><p data-say aria-live="polite"></p></div>'; const s = root.querySelector('svg'); s.setAttribute('preserveAspectRatio', 'xMinYMid meet'); return [s, root.querySelector('.rig'), root.querySelector('[data-say]')]; };

  /* ---------- sound ---------- */
  const AC = window.AudioContext || window.webkitAudioContext; let ctx = null;
  const sound = () => { if (!ctx) { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ctx = new AC(); } return ctx.resume().then(() => ctx); }; // iPhone: play even with the silent switch on

  const TOYS = {
    /* 1. Sound meeting a wall. Kurze-Anderson barrier formula, 40 units = 1 metre. */
    wall(root) {
      const S = [62, 196], E = [180, 104], HZ = [125, 250, 500, 1000, 2000, 4000], K = 12, LAM = 34, SE = Math.hypot(118, 92), rings = (c, p) => [...Array(K)].map(() => `<circle cx="${p[0]}" cy="${p[1]}"/>`).join('');
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 408" role="group" aria-label="Room seen from above: a speaker, a wall, and a listener you can move">
        <defs><clipPath id="lit"><path d="M0 0H313.4L180 104V290H0Z"/></clipPath><clipPath id="dim"><path d="M180 104L313.4 0H360V290H180Z"/></clipPath></defs>
        <path class="fd" d="M180 104L313.4 0H360V290H180Z"/>
        <g clip-path="url(#lit)" class="st" fill="none" data-a>${rings(0, S)}</g><g clip-path="url(#dim)" class="sa" fill="none" data-b>${rings(1, E)}</g>
        <rect x="174" y="104" width="12" height="186" rx="3" class="ft"/>
        <g data-spk class="ft"><rect x="-23" y="-27" width="46" height="54" rx="7"/><circle cy="6" r="15" class="fc"/><circle cy="6" r="6"/><circle cy="-17" r="5" class="fc"/></g>
        <g data-head tabindex="0" role="button" aria-label="Listener. Drag, or use the arrow keys" style="touch-action:none;cursor:grab"><circle r="36" fill="transparent"/><circle r="26" class="fa"/><path d="M-12 5V-1a12 12 0 0 1 24 0V5" fill="none" class="sc" stroke-width="4"/><rect x="-16" y="1" width="8" height="13" rx="3" class="fc"/><rect x="8" y="1" width="8" height="13" rx="3" class="fc"/></g>
        <g font-size="13" text-anchor="middle" class="ft">${HZ.map((h, i) => `<rect x="${i * 61 + 3}" y="312" width="49" height="72" rx="6" opacity=".16"/><rect data-bar x="${i * 61 + 3}" width="49" rx="6" class="fa"/><text x="${i * 61 + 27.5}" y="402">${h < 1000 ? h : h / 1000 + 'k'}${i ? '' : ' Hz'}</text>`).join('')}</g></svg>`);
      const head = svg.querySelector('[data-head]'), spk = svg.querySelector('[data-spk]'), bars = [...svg.querySelectorAll('[data-bar]')], A = [...svg.querySelectorAll('[data-a] circle')], B = [...svg.querySelectorAll('[data-b] circle')];
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 40, slope = 92 / 118;
      let L = [282, 214], audio = null, on = false, ph = 0.3, beat = 0;
      const hidden = () => L[0] > E[0] && L[1] > E[1] - slope * (L[0] - E[0]);
      const loss = f => {
        const n = 2 * (dist(S, E) + dist(E, L) - dist(S, L)) * f / 343 * (hidden() ? 1 : -1), q = Math.sqrt(T * Math.abs(n));
        if (L[0] <= E[0] || n < -0.19) return 0;
        return q < 1e-3 ? 5 : clamp(5 + 20 * Math.log10(q / (n > 0 ? Math.tanh(q) : Math.tan(q))), 0, 24);
      };
      const draw = () => {
        const a = HZ.map(loss); head.setAttribute('transform', `translate(${L})`);
        bars.forEach((b, i) => { const h = 72 * (1 - a[i] / 26); b.setAttribute('y', 384 - h); b.setAttribute('height', h); });
        say(note, hidden() ? `Behind the wall, 125 Hz drops ${a[0].toFixed(0)} dB but 4 kHz drops ${a[5].toFixed(0)} dB. The pink waves only got there by bending around the edge.` : 'Clear line to the speaker. Drag the listener behind the wall.');
        if (audio) audio.set(a);
      };
      const wave = () => {
        for (let k = 0; k < K; k++) { const r = (k + ph % 1) * LAM, q = r - SE, w = 3.2 + beat * 3; A[k].setAttribute('r', r); A[k].setAttribute('stroke-width', w); A[k].setAttribute('opacity', clamp(0.95 - r / 380, 0, 1)); B[k].setAttribute('r', Math.max(0, q)); B[k].setAttribute('stroke-width', q > 0 ? w : 0); B[k].setAttribute('opacity', clamp(1 - q / 300, 0, 1)); }
        spk.setAttribute('transform', `translate(${S}) scale(${1 + beat * 0.13})`);
      };
      const place = (x, y) => {
        const was = L[0]; x = clamp(x, 28, 332); y = clamp(y, 28, 262); if (y > 76 && x > 144 && x < 216) x = was > 180 ? 216 : 144;
        if (Math.hypot(x - S[0], y - S[1]) < 58) return; L = [x, y]; draw();
      };
      drag(head, svg, ([x, y]) => place(x, y)); arrows(head, (a, b) => place(L[0] + a * 14, L[1] + b * 14));
      const build = C => {
        const r = C.sampleRate, n = r * 4, buf = C.createBuffer(1, n, r), d = buf.getChannelData(0), bass = [110, 110, 165, 110, 131, 131, 196, 147]; let prev = 0;
        const add = (t0, len, f) => { for (let i = 0, o = Math.floor(t0 * r); i < len * r; i++) d[(o + i) % n] += f(i / r); };
        for (let k = 0; k < 16; k++) {
          const f = bass[(k >> 1) % 8];
          add(k / 4, 0.24, t => 0.34 * Math.exp(-t * 7) * Math.min(1, t * 200) * (Math.sin(T * f * t) + 0.4 * Math.sin(2 * T * f * t)));
          add(k / 4 + 0.125, 0.07, t => { const w = Math.random() * 2 - 1, h = w - prev; prev = w; return 0.16 * Math.exp(-t * 60) * h; });
          if (k % 4 === 2) add(k / 4, 0.4, t => 0.1 * Math.exp(-t * 6) * (Math.sin(T * 523 * t) + Math.sin(T * 659 * t) + Math.sin(T * 1568 * t) * 0.6));
        }
        const src = C.createBufferSource(), out = C.createGain(), pan = C.createStereoPanner ? C.createStereoPanner() : null; src.buffer = buf; src.loop = true; out.gain.value = 0;
        if (pan) out.connect(pan).connect(C.destination); else out.connect(C.destination);
        const chain = fs => { let x = src; for (const [type, f] of fs) { const q = C.createBiquadFilter(); q.type = type; q.frequency.value = f; x.connect(q); x = q; } const g = C.createGain(); x.connect(g); g.connect(out); return g; };
        const lo = ['lowpass', 300], G = [chain([lo, lo]), chain([['highpass', 300], ['highpass', 300], ['lowpass', 2000], ['lowpass', 2000]]), chain([['highpass', 2000], ['highpass', 2000]])];
        src.start(); const t0 = C.currentTime;
        return { beat: () => Math.exp(-(((C.currentTime - t0) * 4) % 1) * 4), on: v => out.gain.setTargetAtTime(v ? 0.9 : 0, C.currentTime, 0.03), set(a) { const t = C.currentTime; [(a[0] + a[1]) / 2, (a[2] + a[3]) / 2, (a[4] + a[5]) / 2].forEach((v, i) => G[i].gain.setTargetAtTime(10 ** (-v / 20), t, 0.04)); if (pan) pan.pan.setTargetAtTime(clamp((S[0] - L[0]) / 260, -0.8, 0.8), t, 0.05); } };
      };
      const play = v => { on = v; btn.lit(v); if (v) sound().then(C => { audio = audio || build(C); audio.on(on); draw(); }); else if (audio) audio.on(false); };
      const btn = stomp(rig, 'Play sound', false, v => play(v)); rig.append(note); if (!AC) btn.hidden = true;
      new IntersectionObserver(([e]) => { if (!e.isIntersecting && on) play(false); }).observe(root);
      document.addEventListener('visibilitychange', () => { if (document.hidden && on) play(false); });
      draw(); wave(); if (!still) whileSeen(svg, dt => { beat = on && audio ? audio.beat() : 0; ph += dt * (on ? 1.6 : 0.75); wave(); });
    },

    /* 2. Half-bridge dead time, and a weld that only works when it is long enough. Turn-off tails are illustrative. */
    deadtime(root) {
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 368" role="img" aria-label="Two welding electrodes over a battery, above the on and off timing of the high-side and low-side MOSFETs">
        <defs><clipPath id="weld"><rect x="-6" y="-2" width="372" height="134"/></clipPath></defs>
        <g data-shake><g clip-path="url(#weld)"><g data-belt></g><g data-rods class="ft"><path d="M146-60H166V58L160 74H152L146 58ZM194-60H214V58L208 74H200L194 58Z"/></g><g data-flash opacity="0"><circle cx="156" cy="96" r="24" class="fa"/><circle cx="204" cy="96" r="24" class="fa"/></g></g>
        <g transform="translate(0 142)"><g data-hit class="fa"></g><g class="ft" font-size="15"><text x="0" y="16">High-side MOSFET</text><text x="0" y="132">Low-side MOSFET</text></g><g fill="none" class="st" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path data-h/><path data-l/></g></g></g>
        <path data-sparks fill="none" class="sa" stroke-width="3.5" stroke-linecap="round"/></svg>`);
      const q = s => root.querySelector(s), P = 0.16, a = 112, b = 246; let tail = 360, dead = 60, t = -1, good = false, done = 0, adv = 0, sparks = [];
      const curve = (x, y, w, h) => { let s = ''; for (let k = 1; k <= 10; k++) s += `L${(x + w * k / 10).toFixed(1)} ${(y + h * (k / 10) ** 1.7).toFixed(1)}`; return s; };
      const draw = () => {
        const d = dead * P, w = tail * P, H = 26, h = 58, over = tail - dead;
        q('[data-h]').setAttribute('d', `M3 ${H + h}H18V${H}H${a}${curve(a, H, w, h)}H${b + d}V${H}H357`); q('[data-l]').setAttribute('d', `M3 142H12${curve(12, 142, 6, h)}H${a + d}V142H${b}${curve(b, 142, w, h)}H357`);
        q('[data-hit]').innerHTML = over > 0 ? [a, b].map(x => `<rect x="${x + d}" y="${H}" width="${over * P}" height="174" rx="4"/>`).join('') : '';
        say(note, over > 0 ? `Both MOSFETs conduct for ${over} ns, so the supply is shorted straight through them. Turn up the dead time.` : 'Safe. One is fully off before the other turns on. Now stomp to weld.');
      };
      const belt = () => { let s = `<rect x="${done * 110 - 160}" y="92" width="720" height="9" rx="2" class="ft"/>`; for (let n = done - 3; n < done + 4; n++) { const x = 180 + n * 110; s += `<rect x="${x - 48}" y="101" width="96" height="60" rx="9" class="fd"/><rect x="${x - 26}" y="101" width="52" height="7" class="ft" opacity=".35"/>`; if (n < done) s += `<circle cx="${x - 24}" cy="96" r="7" class="fa"/><circle cx="${x + 24}" cy="96" r="7" class="fa"/>`; } q('[data-belt]').innerHTML = s; };
      const burst = (x, y, n, up) => { for (let i = 0; i < n; i++) { const g = -Math.PI / 2 + (Math.random() - 0.5) * up, v = 90 + Math.random() * 260; sparks.push([x, y, Math.cos(g) * v, Math.sin(g) * v, 0.35 + Math.random() * 0.5]); } };
      const result = () => { if (good) { done++; belt(); say(note, 'Clean weld. All the current went through the strip.'); } else say(note, 'Bang. The current went through the MOSFETs instead of the weld. Turn up the dead time and try again.'); };
      const fire = () => { if (t >= 0) return; good = dead >= tail; if (still) { result(); adv = done; pose(0, 0); return; } t = 0; btn.lit(true); };
      const pose = (down, flash) => { q('[data-rods]').setAttribute('transform', `translate(0 ${down * 20})`); q('[data-flash]').setAttribute('opacity', flash); q('[data-belt]').setAttribute('transform', `translate(${-adv * 110} 0)`); };
      knob(rig, { label: 'Dead time', min: 0, max: 500, step: 10, value: 60, text: v => v + ' ns', on: v => { dead = v; draw(); } });
      const btn = stomp(rig, 'Weld', null, fire); choice(q('.ctl'), 'Gate resistor', [[360, '10 Ω gate resistor'], [100, '1 Ω']], v => { tail = v; draw(); }); q('.ctl').append(note);
      draw(); belt(); pose(0, 0); let auto = 1.1;
      if (!still) whileSeen(svg, dt => {
        if (auto > 0 && (auto -= dt) <= 0) fire();
        if (t >= 0) {
          const was = t; t += dt; const hot = t > 0.14 && t < 0.5, k = hot ? 0.55 + 0.45 * Math.random() : 0;
          if (was <= 0.14 && t > 0.14) { if (good) { burst(156, 94, 20, 2.6); burst(204, 94, 20, 2.6); } else { const d = dead * P + (tail - dead) * P / 2; burst(a + d, 252, 26, 5); burst(b + d, 252, 26, 5); } }
          if (was <= 0.5 && t > 0.5) { result(); btn.lit(false); }
          pose(t < 0.14 ? t / 0.14 : t < 0.5 ? 1 : 1 - ease((t - 0.5) / 0.2), good ? k : 0);
          q('[data-shake]').setAttribute('transform', hot && !good ? `translate(${(Math.random() - 0.5) * 9} ${(Math.random() - 0.5) * 9})` : ''); q('[data-hit]').setAttribute('opacity', hot && !good ? k : 1);
          if (t > 0.75) t = -1;
        } else if (Math.abs(done - adv) > 0.002) { adv += (done - adv) * (1 - Math.exp(-dt * 7)); pose(0, 0); }
        if (sparks.length) { let s = ''; sparks = sparks.filter(p => (p[4] -= dt) > 0); for (const p of sparks) { p[3] += 620 * dt; p[0] += p[2] * dt; p[1] += p[3] * dt; s += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}l${(-p[2] * 0.03).toFixed(1)} ${(-p[3] * 0.03).toFixed(1)}`; } q('[data-sparks]').setAttribute('d', s || 'M0 0'); if (!s) q('[data-sparks]').removeAttribute('d'); }
      });
    },

    /* 3. 9-slot, 12-pole outrunner. Slot pitch is 240 electrical degrees, so the teeth run A, C, B. */
    motor(root) {
      const C = [180, 146], pol = (r, a) => [(C[0] + r * Math.cos(a)).toFixed(2), (C[1] + r * Math.sin(a)).toFixed(2)], PH = [0, 2, 1], NAME = ['A', 'B', 'C'], LINE = ['st', 'sa', 'sd'], N = 130;
      const sector = (r0, r1, a0, a1) => `M${pol(r1, a0)}A${r1} ${r1} 0 0 1 ${pol(r1, a1)}L${pol(r0, a1)}A${r0} ${r0} 0 0 0 ${pol(r0, a0)}Z`;
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 392" role="group" aria-label="Motor seen from the end, with twelve magnets turning around nine coils">
        <g data-rotor tabindex="0" role="button" aria-label="Rotor. Swipe sideways, or use the arrow keys, to spin it" style="touch-action:pan-y;cursor:grab"><circle cx="180" cy="146" r="142" fill="transparent"/>
          <circle cx="180" cy="146" r="115" fill="none" class="sd" stroke-width="20" data-blur opacity="0"/>
          <g data-spin><circle cx="180" cy="146" r="133" fill="none" class="st" stroke-width="14"/><circle cx="180" cy="13" r="4" class="fa"/><g data-mag>${[...Array(12)].map((_, i) => `<path d="${sector(105, 125, (i + 0.06) / 12 * T, (i + 0.94) / 12 * T)}" class="${i % 2 ? 'fd' : 'fa'}"/>`).join('')}</g></g>
          <g>${[...Array(9)].map((_, i) => `<g transform="rotate(${i * 40} 180 146)"><rect x="210" y="139" width="62" height="14" class="ft"/><path d="${sector(90, 100, -0.27, 0.27)}" class="ft"/><rect x="226" y="128" width="38" height="36" rx="8" class="fc st" stroke-width="2.5"/><rect data-coil="${PH[i % 3]}" x="226" y="128" width="38" height="36" rx="8"/><text class="ft" transform="translate(245 146) rotate(${-i * 40})" text-anchor="middle" dy="6" font-size="17">${NAME[PH[i % 3]]}</text></g>`).join('')}<circle cx="180" cy="146" r="34" class="ft"/><circle cx="180" cy="146" r="9" class="fa"/></g></g>
        <g fill="none" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">${LINE.map(c => `<polyline data-t class="${c}"/>`).join('')}</g></svg>`);
      const q = s => svg.querySelector(s), all = s => [...svg.querySelectorAll(s)], spin = q('[data-spin]'), rotor = q('[data-rotor]'), coils = all('[data-coil]'), lines = all('[data-t]'), hist = [0, 1, 2].map(() => Array(N).fill(0));
      note.innerHTML = '<b data-rpm></b> Turn it up, or swipe the rotor. The faster it spins, the more voltage each coil makes.'; note.removeAttribute('aria-live'); const rpm = note.querySelector('b');
      let th = 0.2, w = still ? 0 : 1, gas = 25, on = true, held = false, last = 0, t0 = 0, touched = false;
      const emf = p => Math.sin(6 * th - p * T / 3);
      const paint = () => {
        const fast = clamp((Math.abs(w) - 9) / 16, 0, 1); spin.setAttribute('transform', `rotate(${(th * 360 / T) % 360} 180 146)`); q('[data-mag]').setAttribute('opacity', 1 - fast * 0.8); q('[data-blur]').setAttribute('opacity', fast * 0.7);
        const e = [0, 1, 2].map(p => emf(p) * clamp(Math.abs(w) / 4, 0.35, 1)); coils.forEach(c => { const v = e[c.dataset.coil]; c.setAttribute('class', v > 0 ? 'fa' : 'fd'); c.setAttribute('opacity', Math.abs(v)); });
        lines.forEach((l, p) => l.setAttribute('points', hist[p].map((v, i) => `${(i * 354 / (N - 1) + 3).toFixed(1)},${(346 - v * 38).toFixed(1)}`).join(' '))); say(rpm, Math.round(Math.abs(w) * 60 / T) + ' rpm.');
      };
      const push = () => { const g = clamp(w / 14, -1, 1); hist.forEach((h, p) => { h.push(emf(p) * g); h.shift(); }); }, ang = ([x, y]) => Math.atan2(y - C[1], x - C[0]);
      drag(rotor, svg, (p, first) => {
        const a = ang(p), t = performance.now(); touched = true;
        if (first) { held = true; w = 0; } else { let d = a - last; d -= T * Math.round(d / T); th += d; w = clamp(w * 0.6 + d / Math.max(0.004, (t - t0) / 1000) * 0.4, -30, 30); }
        last = a; t0 = t; if (still) paint();
      }, () => { held = false; if (performance.now() - t0 > 90) w = 0; });
      arrows(rotor, dx => { touched = true; w = clamp(w + dx * 5, -30, 30); });
      knob(rig, { label: 'Speed', min: 0, max: 100, step: 5, value: 25, text: v => v + '%', on: v => { gas = v; touched = true; } }); stomp(rig, 'Power', true, (v, b) => { on = v; touched = true; b.lit(v); });
      paint();
      whileSeen(svg, dt => {
        if (still && !touched) return;
        if (!held) { const goal = on ? gas * 0.26 * (Math.sign(w) || 1) : 0; w += (goal - w) * (1 - Math.exp(-dt / (on ? 0.9 : 1.6))); th += w * dt; } else if (performance.now() - t0 > 90) w = 0;
        push(); paint();
      });
    },

    /* 4. Line voltage. Every stop is a solved PowerWorld case from the project's results table. */
    line(root) {
      const D = [[100, 1.026, -50, 0.9], [200, 1.025, -40, 2.7], [300, 1.020, -18, 5.6], [400, 1.012, 15, 9.9], [500, 1.001, 62, 15.7], [600, 0.984, 125, 23.2], [700, 0.962, 208, 33.0]], TOWN = [[300, 134, 26], [328, 158, 32]];
      const win = [[307, 142], [317, 142], [307, 156], [317, 156], [307, 170], [317, 170], [307, 184], [336, 166], [347, 166], [336, 180], [347, 180], [336, 194], [347, 194], [317, 184]];
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 236" role="img" aria-label="Transmission line from a generator to a town, whose height shows voltage along its length">
        <path d="M0 212H360" class="st" stroke-width="4" stroke-linecap="round"/><path d="M72 92H288" class="st" stroke-width="2" stroke-dasharray="3 7"/><text data-ref x="80" font-size="14" class="ft">1.0 p.u.</text>
        <g data-poles class="st" stroke-width="4" fill="none" stroke-linecap="round"></g><path data-wire fill="none" class="st" stroke-linecap="round"/><path data-flow fill="none" class="sa" stroke-linecap="round" stroke-dasharray="4 22"/>
        <path data-heat fill="none" class="sa" stroke-width="4" stroke-linecap="round"/>
        <g transform="translate(30 92)"><circle r="28" class="fd st" stroke-width="4"/><g data-turb class="fa">${[0, 120, 240].map(a => `<path d="M0 0C10-4 12-16 3-23C-3-18-5-8 0 0Z" transform="rotate(${a})"/>`).join('')}</g></g><path d="M30 122V210" class="st" stroke-width="4"/>
        ${TOWN.map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${212 - y}" rx="3" class="ft"/>`).join('')}${win.map(([x, y]) => `<rect data-win x="${x}" y="${y}" width="6" height="8" rx="1" class="fd"/>`).join('')}
        <g data-mid><circle r="9" class="ft"/><text y="34" text-anchor="middle" font-size="27" class="ft big" data-v></text></g></svg>`);
      const q = s => root.querySelector(s), wins = [...svg.querySelectorAll('[data-win]')], pole = (x, t) => `M${x} ${t}V210M${x - 13} ${t + 16}H${x + 13}M${x - 10} 210L${x} ${t + 42}L${x + 10} 210`;
      let i = 6, on = true, y = null, mw = 700, ls = 33, ph = 0, sp = 0, puffs = [...Array(16)].map((_, n) => [n / 16, 0.36 + 0.56 * ((n * 0.618) % 1)]);
      const read = make('<dl class="read"><div><dt data-ql></dt><dd data-q></dd></div><div><dt>lost as heat in the line</dt><dd data-p></dd></div></dl>'); q('.ctl').append(read); note.remove();
      const goal = () => on ? (1 - D[i][1]) * 1650 : 0;
      const paint = () => {
        const Y = x => 92 + 4 * y * clamp((x - 72) / 216, 0, 1) * (1 - clamp((x - 72) / 216, 0, 1)), d = `M58 92H72Q180 ${92 + 2 * y} 288 92H314V134`;
        q('[data-poles]').innerHTML = `<path d="${pole(72, 92)}${pole(180, 92 + y)}${pole(288, 92)}"/>`; q('[data-wire]').setAttribute('d', d); q('[data-flow]').setAttribute('d', d); q('[data-wire]').setAttribute('stroke-width', 3 + mw / 80); q('[data-flow]').setAttribute('stroke-width', on ? 1 + mw / 170 : 0); q('[data-flow]').setAttribute('stroke-dashoffset', -ph);
        q('[data-mid]').setAttribute('transform', `translate(180 ${92 + y})`); q('[data-v]').setAttribute('y', Math.min(0, -y) - 34); q('[data-ref]').setAttribute('y', y < -4 ? 109 : 85); q('[data-turb]').setAttribute('transform', `rotate(${sp})`);
        const n = Math.round(ls / 33 * 16); q('[data-heat]').setAttribute('d', puffs.slice(0, n).map(([k, u]) => { const x = 72 + 216 * u, up = k * 36, s = 5 * Math.sin(k * 9 + u * 40), len = 9 * (1 - k); return `M${(x + s).toFixed(1)} ${(Y(x) - 10 - up).toFixed(1)}v${(-len).toFixed(1)}`; }).join('') || 'M-99-99');
      };
      const tell = () => { const [m, v, r, l] = D[i]; say(q('[data-v]'), on ? v.toFixed(3) + ' p.u.' : 'Off'); say(q('[data-q]'), on ? Math.abs(r) + ' Mvar' : '0 Mvar'); say(q('[data-ql]'), r < 0 ? 'absorbed by the generator' : 'supplied by the generator'); say(q('[data-p]'), on ? l.toFixed(1) + ' MW' : '0 MW'); wins.forEach((w, n) => w.setAttribute('class', on && n < m / 50 ? 'fa' : 'fd')); if (still) { snap(); paint(); } };
      const snap = () => { y = goal(); mw = on ? D[i][0] : 0; ls = on ? D[i][3] : 0; };
      knob(rig, { label: 'Generator output', min: 0, max: 6, step: 1, value: 6, text: v => D[v][0] + ' MW', on: v => { i = v; tell(); } }); stomp(rig, 'Breaker', true, (v, b) => { on = v; b.lit(v); tell(); });
      snap(); if (!still) y = 0; tell(); paint();
      if (!still) whileSeen(svg, dt => { const k = 1 - Math.exp(-dt * 6); y += (goal() - y) * k; mw += ((on ? D[i][0] : 0) - mw) * k; ls += ((on ? D[i][3] : 0) - ls) * k; ph += dt * (30 + mw * 0.22); sp += dt * 260; for (const p of puffs) p[0] = (p[0] + dt * 0.8) % 1; paint(); });
    },

    /* 5. Ball in a tube: simulated PID loop, same gains and turbulence, two update rates. */
    ball(root) {
      const Y = h => 268 - h * 224, HN = 184;
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 324" role="group" aria-label="A ball held up by a fan in a tube, with a plot of its height">
        <path data-air fill="none" class="sd" stroke-width="5" stroke-linecap="round"/><path d="M14 10V304M98 10V304" class="st" stroke-width="6" stroke-linecap="round"/><g transform="translate(56 306)"><path data-fan d="M-34 0Q-17-13 0 0T34 0" fill="none" class="st" stroke-width="6" stroke-linecap="round"/></g>
        <g data-ball><circle r="33" class="fa"/><path d="M-19-10A22 22 0 0 1-8-20" fill="none" class="sc" stroke-width="5" stroke-linecap="round"/></g>
        <path data-target fill="none" class="st" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round" opacity=".75"/><polyline data-plot fill="none" class="sa" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><circle data-tip r="8" class="fa"/>
        <g data-set tabindex="0" role="slider" aria-label="Requested height" aria-valuemin="0" aria-valuemax="100" style="touch-action:none;cursor:grab"><rect x="88" y="-28" width="76" height="56" fill="transparent"/><path d="M106 0L122-14H146A5 5 0 0 1 151-9V9A5 5 0 0 1 146 14H122Z" class="ft"/></g><text x="166" y="320" font-size="13" class="ft">height over the last few seconds</text></svg>`);
      const q = s => svg.querySelector(s), handle = q('[data-set]'), h = Array(HN).fill(0.3), g = Array(HN).fill(0.3);
      let x = 0.3, v = 0, a = 0, u = 0, I = 0, last = 0.3, sp = 0.3, Ts = 0.05, wait = 0, tick = 0, auto = 1.2, mine = false, spin = 0, gust = 0, on = true, air = 0, wind = 1, squash = 0;
      const step = dt => {
        if ((wait -= dt) <= 0) { const e = sp - x; I = clamp(I + e * Ts * 0.3, -1, 1); u = clamp(2.6 * e + I - (x - last) / Ts, -1, 1.2); last = x; wait += Ts; } if (!on) { u = -1; I = 0; }
        a += (u - a) * dt / 0.10; gust += (Math.random() - 0.5) * 15 * Math.sqrt(dt) - gust * dt * 3; v += (a * 4 - 0.9 * v + gust * 0.12) * dt; x += v * dt;
        if (x < 0) { if (v < -0.4) squash = 1; x = 0; v = on ? 0 : -v * 0.45; } if (x > 1) { x = 1; v = 0; }
      };
      const paint = () => {
        const s = clamp(Math.abs(v) * 0.16, 0, 0.2) - squash * 0.22; q('[data-ball]').setAttribute('transform', `translate(56 ${Y(x) + squash * 7}) scale(${1 - s} ${1 + s})`); handle.setAttribute('transform', `translate(0 ${Y(sp)})`); handle.setAttribute('aria-valuenow', Math.round(sp * 100));
        const pts = r => r.map((k, i) => `${166 + i},${Y(k).toFixed(1)}`).join(' '); q('[data-plot]').setAttribute('points', pts(h)); q('[data-target]').setAttribute('d', 'M' + pts(g).replace(/ /g, 'L')); q('[data-tip]').setAttribute('cx', 165 + HN); q('[data-tip]').setAttribute('cy', Y(h[HN - 1]));
        q('[data-fan]').setAttribute('transform', `scale(${Math.cos(spin).toFixed(2)} 1)`); let d = ''; if (wind > 0.04) for (let n = 0; n < 14; n++) { const k = (n * 0.618 + air * (0.8 + (n % 3) * 0.25)) % 1, yy = 296 - k * 280, side = 26 + (n * 37) % 61; d += `M${side} ${yy.toFixed(1)}v${(-8 - 16 * wind).toFixed(1)}`; } q('[data-air]').setAttribute('d', d || 'M-99-99'); q('[data-air]').setAttribute('opacity', wind * 0.6);
      };
      const tell = () => say(note, !on ? 'Fan off, so the ball drops.' : Ts > 0.1 ? 'Five corrections a second is too slow for these gains, so the ball keeps bouncing past the target.' : 'Four times as many corrections, same gains, and the ball settles.');
      const run = dt => { for (let k = 0; k < 4; k++) step(dt / 4); if ((tick += dt) > 0.033) { tick %= 0.033; h.push(x); h.shift(); g.push(sp); g.shift(); } wind += ((on ? clamp(0.55 + 0.4 * u, 0.15, 1) : 0) - wind) * (1 - Math.exp(-dt * 5)); spin += dt * 26 * wind; air += dt * (0.4 + wind); squash *= Math.exp(-dt * 9); }, settle = () => { for (let k = 0; k < 330; k++) run(1 / 60); };
      const move = s => { mine = true; sp = clamp(s, 0.05, 0.95); kn.set(Math.round(sp * 100)); if (still) settle(); paint(); };
      const kn = knob(rig, { label: 'Target height', min: 5, max: 95, step: 1, value: 30, text: n => n + '%', on: n => { mine = true; sp = n / 100; if (still) settle(); paint(); } });
      stomp(rig, 'Fan', true, (n, b) => { on = n; b.lit(n); wait = 0; tell(); if (still) { settle(); paint(); } }); choice(root.querySelector('.ctl'), 'Update rate', [[0.05, '20 Hz, after'], [0.2, '5 Hz, before']], s => { Ts = s; wait = 0; v -= 0.7; auto = Math.min(auto, 0.3); tell(); if (still) move(sp > 0.5 ? 0.3 : 0.7); }); root.querySelector('.ctl').append(note);
      drag(handle, svg, ([, y]) => move((268 - y) / 224)); arrows(handle, (dx, dy) => move(sp + (dx - dy) * 0.05));
      if (still) { sp = 0.7; settle(); } paint(); tell();
      if (!still) whileSeen(svg, dt => { if (!mine && on && (auto -= dt) <= 0) { sp = sp > 0.5 ? 0.28 : 0.74; kn.set(Math.round(sp * 100)); auto = 4.6; } run(dt); paint(); });
    },

    /* 6. The LCD wiring fault from the fabricated board: routed to A3 and A4, needs A4 and A5. */
    wires(root) {
      const px = i => 36 + i * 57.6, END = [{ n: 'SDA', x: 138, c: 'a', pin: 3, want: 4 }, { n: 'SCL', x: 222, c: 'e', pin: 4, want: 5 }], TEXT = ['HELLO, I’M HARI', 'SDA:A4 SCL:A5'];
      const [svg, rig, note] = shell(root, `<svg viewBox="0 0 360 320" role="group" aria-label="Arduino pins A0 to A5 at the top and an LCD below, joined by two wires">
        <rect x="0" y="26" width="360" height="52" rx="8" class="ft"/>${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${px(i) - 10}" y="42" width="20" height="20" rx="3" class="fc"/><text x="${px(i)}" y="16" font-size="16" class="ft" text-anchor="middle">A${i}</text>`).join('')}
        <rect x="8" y="196" width="344" height="120" rx="12" class="ft"/><rect data-lcd x="26" y="226" width="308" height="76" rx="5" class="fd"/><g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="25" font-weight="600" class="ft"><text x="42" y="257" xml:space="preserve" data-t0></text><text x="42" y="288" xml:space="preserve" data-t1></text></g>
        ${END.map((e, i) => `<text x="${e.x + (i ? 15 : -15)}" y="216" font-size="14" class="fc" text-anchor="${i ? 'start' : 'end'}">${e.n}</text>`).join('')}
        ${END.map((e, i) => `<path data-w="${i}" fill="none" class="s${e.c}" stroke-width="10" stroke-linecap="round"/><path data-p="${i}" fill="none" class="st" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 16" opacity="0"/><circle cx="${e.x}" cy="206" r="9" class="f${e.c}"/>`).join('')}
        ${END.map((e, i) => `<g data-e="${i}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="5" aria-label="${e.n} wire. Drag it, or use the arrow keys, to choose a pin" style="touch-action:none;cursor:grab"><circle r="32" fill="transparent"/><circle r="18" class="f${e.c}"/><circle r="7" class="ft"/></g>`).join('')}</svg>`);
      const q = s => svg.querySelector(s), W = END.map(e => ({ x: px(e.pin), y: 52, bx: px(e.pin), by: 126, vx: 0, vy: 0 })); let held = -1, on = true, ok = false, typed = 0, ph = 0, life = 0;
      const paint = () => {
        W.forEach((w, i) => { const e = END[i], d = `M${e.x} 206C${e.x} 150 ${w.bx.toFixed(1)} ${w.by.toFixed(1)} ${w.x.toFixed(1)} ${w.y.toFixed(1)}`; q(`[data-w="${i}"]`).setAttribute('d', d); q(`[data-p="${i}"]`).setAttribute('d', d); q(`[data-p="${i}"]`).setAttribute('stroke-dashoffset', (i ? -1 : 1) * ph); q(`[data-p="${i}"]`).setAttribute('opacity', ok && on ? 1 : 0); q(`[data-e="${i}"]`).setAttribute('transform', `translate(${w.x} ${w.y})`); });
        const n = Math.floor(typed), cur = ok && on && Math.floor(life * 2.5) % 2 === 0 ? '█' : ''; say(q('[data-t0]'), TEXT[0].slice(0, n) + (n <= 15 ? cur : '')); say(q('[data-t1]'), n > 15 ? TEXT[1].slice(0, n - 15) + (n < 28 ? cur : '') : ''); q('[data-lcd]').setAttribute('class', ok && on ? 'fa' : 'fd');
      };
      const settle = () => {
        ok = END.every(e => e.pin === e.want); typed = still && ok && on ? 40 : 0;
        END.forEach((e, i) => { const h = q(`[data-e="${i}"]`); h.setAttribute('aria-valuenow', e.pin); h.setAttribute('aria-valuetext', 'pin A' + e.pin); if (still) Object.assign(W[i], { x: px(e.pin), y: 52, bx: px(e.pin), by: 126 }); });
        say(note, ok ? (on ? 'It’s alive. On the real board I made this fix by hand.' : 'Wired right. Now switch the power back on.') : 'This is how the board came back: the LCD on A3 and A4. The Uno’s I²C pins are A4 (SDA) and A5 (SCL). Drag the wires to fix it.'); paint();
      };
      const plug = (i, pin) => { const o = END[1 - i]; pin = clamp(pin, 0, 5); if (o.pin === pin) o.pin = END[i].pin; END[i].pin = pin; settle(); };
      END.forEach((e, i) => { const h = q(`[data-e="${i}"]`); drag(h, svg, p => { held = i; W[i].x = clamp(p[0], 10, 350); W[i].y = clamp(p[1], 40, 170); if (still) { W[i].bx = W[i].x; W[i].by = W[i].y + 74; paint(); } }, () => { held = -1; plug(i, Math.round((W[i].x - 36) / 57.6)); }); arrows(h, dx => dx && plug(i, e.pin + dx)); });
      stomp(rig, 'Power', true, (v, b) => { on = v; b.lit(v); settle(); }); rig.append(note); settle();
      if (!still) whileSeen(svg, dt => {
        W.forEach((w, i) => { if (held !== i) { const k = 1 - Math.exp(-dt * 16); w.x += (px(END[i].pin) - w.x) * k; w.y += (52 - w.y) * k; } for (let n = 0; n < 2; n++) { const s = dt / 2; w.vx += ((w.x - w.bx) * 190 - w.vx * 7) * s; w.vy += ((w.y + 74 - w.by) * 190 - w.vy * 7) * s; w.bx += w.vx * s; w.by += w.vy * s; } });
        life += dt; ph += dt * 60; if (ok && on) typed = Math.min(40, typed + dt * 16); paint();
      });
    },

    /* Guitar strings into six pedals, one per project. */
    strings(root) {
      const HZ = [82.41, 110, 146.83, 196, 246.94, 329.63], FX = ['Reverb', 'Fuzz', 'Rotary', 'Tremolo', 'Echo', '8-bit'], K = 6;
      root.innerHTML = `<div class="neck" tabindex="0" role="button" aria-label="Six guitar strings. Press Enter to strum"><svg aria-hidden="true"><rect data-pick rx="16" class="st" fill="none" stroke-width="3"/>${HZ.map(() => '<circle r="5" class="ft" data-pole/>').join('')}${HZ.map((_, k) => `<path fill="none" class="st" stroke-width="${5.4 - k * 0.7}" stroke-linecap="round" data-s/>`).join('')}</svg></div>
        <div class="fx" role="group" aria-label="Effects">${FX.map((n, i) => `<button type="button" aria-pressed="false"><span class="pedal"><img src="${HERE}assets/pedal-${i + 1}.webp" alt="" width="960" height="1440" loading="lazy" draggable="false"><i class="led"></i></span>${n}</button>`).join('')}</div><p class="fine">Swipe across the strings to strum. Stomp a pedal to change the sound.</p>`;
      const neck = root.querySelector('.neck'), svg = root.querySelector('svg'), str = [...svg.querySelectorAll('[data-s]')], poles = [...svg.querySelectorAll('[data-pole]')], btn = [...root.querySelectorAll('.fx button')];
      const amp = Array(K).fill(0), age = Array(K).fill(0), pick = Array(K).fill(0.3), on = Array(6).fill(false), buf = []; let W = 360, H = 220, lx = null, mine = false, first = 1.2, bus = null, fx = null, master = null, wait = [];
      const X = k => (k + 0.5) / K * W;
      const paint = () => str.forEach((p, k) => {
        const A = Math.min(W / K * 0.36, 40) * amp[k], om = T * (2.3 + k * 0.45); let d = '';
        for (let j = 0; j <= 26; j++) { const y = j / 26; let s = 0; for (let n = 1; n < 6; n++) s += Math.sin(n * Math.PI * pick[k]) / (n * n) * Math.cos(n * om * age[k]) * Math.exp(-age[k] * n * 0.35) * Math.sin(n * Math.PI * y); d += `${j ? 'L' : 'M'}${(X(k) + s * A * 1.25).toFixed(1)} ${(y * H).toFixed(1)}`; }
        p.setAttribute('d', d);
      });
      const size = () => { W = neck.clientWidth; H = neck.clientHeight; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); const r = svg.querySelector('[data-pick]'); r.setAttribute('x', X(0) - 22); r.setAttribute('width', X(5) - X(0) + 44); r.setAttribute('y', H * 0.68 - 20); r.setAttribute('height', 40); poles.forEach((c, k) => { c.setAttribute('cx', X(k)); c.setAttribute('cy', H * 0.68); }); paint(); };
      const rack = C => {
        const G = v => { const g = C.createGain(); g.gain.value = v; return g; }, D = s => { const d = C.createDelay(1); d.delayTime.value = s; return d; }, LP = f => { const q = C.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = f; return q; };
        const shape = f => { const w = C.createWaveShaper(), c = new Float32Array(2048); for (let i = 0; i < 2048; i++) c[i] = f(i / 1023.5 - 1); w.curve = c; return w; }, lfo = (hz, depth, to) => { const o = C.createOscillator(), g = G(depth); o.frequency.value = hz; o.connect(g).connect(to); o.start(); };
        const unit = f => { const i = G(1), o = G(1); f(i, o); return { i, o }; };
        return [
          unit((i, o) => { const n = C.sampleRate * 2.4, b = C.createBuffer(2, n, C.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n) ** 3; } const v = C.createConvolver(); v.buffer = b; i.connect(G(0.8)).connect(o); i.connect(v).connect(G(0.7)).connect(o); }),
          unit((i, o) => i.connect(G(9)).connect(shape(x => Math.tanh(x * 3 + 0.15) - 0.149)).connect(LP(3200)).connect(G(0.3)).connect(o)),
          unit((i, o) => { const d = D(0.005), g = G(0.75); lfo(6.2, 0.0011, d.delayTime); lfo(6.2, 0.3, g.gain); i.connect(d).connect(g).connect(o); }),
          unit((i, o) => { const g = G(0.55); lfo(7.5, 0.5, g.gain); i.connect(g).connect(o); }),
          unit((i, o) => { const d = D(0.29), f = G(0.52); i.connect(o); i.connect(d); d.connect(f).connect(d); d.connect(G(0.75)).connect(o); }),
          unit((i, o) => i.connect(G(1.6)).connect(shape(x => Math.round(x * 6) / 6)).connect(LP(5200)).connect(G(0.55)).connect(o))];
      };
      const route = () => { if (!fx) return; bus.disconnect(); fx.forEach(f => f.o.disconnect()); let x = bus; fx.forEach((f, i) => { if (on[i]) { x.connect(f.i); x = f.o; } }); x.connect(master); };
      const ready = () => sound().then(C => { if (!fx) { bus = C.createGain(); master = C.createDynamicsCompressor(); master.connect(C.destination); fx = rack(C); route(); } wait.forEach(([k, v]) => note(k, v)); wait = []; });
      const note = (k, vol) => {
        if (!fx || ctx.state !== 'running') { wait.push([k, vol]); wait = wait.slice(-6); return; }
        if (!buf[k]) { const r = ctx.sampleRate, n = Math.floor(r * 2.6), b = ctx.createBuffer(1, n, r), d = b.getChannelData(0), p = Math.round(r / HZ[k]); let lp = 0; for (let i = 0; i < p; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.55; d[i] = lp; } for (let i = p; i < n; i++) d[i] = 0.4985 * (d[i - p] + d[Math.max(0, i - p - 1)]); for (let i = 0; i < 900; i++) d[n - 1 - i] *= i / 900; buf[k] = b; }
        const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[k]; g.gain.value = vol; s.connect(g).connect(bus); s.start();
      };
      const pluck = (k, y, v) => { mine = true; amp[k] = clamp(v, 0.4, 1); age[k] = 0; pick[k] = clamp(y, 0.12, 0.88); if (AC) note(k, 0.55 * amp[k]); };
      const cross = e => { const r = neck.getBoundingClientRect(), x = e.clientX - r.left, y = (e.clientY - r.top) / r.height; if (lx !== null && lx !== x) for (let k = 0; k < K; k++) if ((lx - X(k)) * (x - X(k)) <= 0) pluck(k, y, 0.45 + Math.abs(x - lx) / W * 9); lx = x; };
      const strum = () => HZ.forEach((_, k) => setTimeout(() => pluck(k, 0.3, 0.85), k * 45));
      neck.addEventListener('pointerdown', e => { if (AC) ready(); lx = null; cross(e); const k = clamp(Math.floor(lx / W * K), 0, K - 1); if (Math.abs(lx - X(k)) < 22) pluck(k, 0.35, 0.85); });
      neck.addEventListener('pointermove', cross); neck.addEventListener('pointerleave', () => { lx = null; }); neck.addEventListener('pointerup', () => { if (AC) ready(); });
      neck.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (AC) ready(); strum(); } });
      btn.forEach((b, i) => b.addEventListener('click', () => { on[i] = !on[i]; b.setAttribute('aria-pressed', on[i]); if (AC) ready().then(() => { route(); strum(); }); else strum(); }));
      if (!AC) root.querySelector('.fx').hidden = true;
      new ResizeObserver(size).observe(neck); size();
      whileSeen(neck, dt => {
        if (!still && !mine && (first -= dt) <= 0) { first = 6; HZ.forEach((_, k) => setTimeout(() => { if (!mine) { amp[k] = 0.8; age[k] = 0; } }, k * 80)); }
        let live = false; for (let k = 0; k < K; k++) { if (amp[k] < 0.01) { amp[k] = 0; continue; } live = true; age[k] += dt; amp[k] *= Math.exp(-dt * (0.5 + k * 0.08)); } if (live && !still) paint();
      });
    }
  };
  for (const el of document.querySelectorAll('[data-toy]')) TOYS[el.dataset.toy](el);

  /* ---------- the cable. Its shape is the signal after the pedal above it, travelling to the next one ---------- */
  const calm = s => { const k = clamp((s - 0.1) / 0.26, 0, 1); return k * k * (3 - 2 * k); }, soft = v => Math.tanh(v * 7), bit = n => (Math.sin(n * 127.1) * 43758.5453 % 1 + 1) % 1 > 0.5 ? 1 : -1;
  const WAVE = {
    guitar: (s, t) => 0.75 * Math.sin(T * (6 * s - 1.5 * t)) + 0.35 * Math.sin(T * (12 * s - 3 * t) + 1),
    low: (s, t) => Math.sin(T * (3 * s - 0.9 * t)),
    gate: (s, t) => soft(Math.sin(T * (5 * s - 1.1 * t)) - 0.15),
    phase: (s, t, p) => Math.sin(T * (3.5 * s - 1.2 * t + p / 3)),
    mains: (s, t) => 1.35 * Math.sin(T * (2.2 * s - 1.4 * t)),
    ring: (s, t) => { const u = ((1.6 * s - 0.55 * t) % 1 + 1) % 1; return 1.8 * Math.exp(-(1 - u) * 4.5) * Math.sin(T * 5 * (1 - u)); },
    bits: (s, t) => { const u = s * 17 - t * 5, n = Math.floor(u), f = u - n, a = bit(n), b = bit(n + 1); return 0.9 * (f > 0.8 ? a + (b - a) * (f - 0.8) / 0.2 : a); }
  };
  let push = 0, top = scrollY; addEventListener('scroll', () => { push += clamp(scrollY - top, -120, 120); top = scrollY; requestAnimationFrame(() => { push = 0; }); }, { passive: true });
  document.querySelectorAll('.patch').forEach((box, idx) => {
    const kind = box.dataset.wave, wires = kind === 'phase' ? 3 : 1, flip = idx % 2, N = 110, P = new Float32Array((N + 1) * 4);
    box.innerHTML = `<svg aria-hidden="true">${[...Array(wires)].map((_, i) => `<path fill="none" class="cable c${i}"/>`).join('')}<g data-p0 class="plug"><rect x="-13" y="-6" width="26" height="12" rx="3"/><rect x="-9" y="6" width="18" height="30" rx="5"/></g><g data-p1 class="plug"><rect x="-13" y="-6" width="26" height="12" rx="3"/><rect x="-9" y="-36" width="18" height="30" rx="5"/></g></svg>`;
    const svg = box.firstChild, path = [...svg.querySelectorAll('.cable')]; let W = 0, H = 0, t = idx * 0.7, sag = 0, vs = 0, hit = 0.5, amp = 0;
    const size = () => {
      W = box.clientWidth; H = box.clientHeight; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); const a = W * (flip ? 0.2 : 0.8), b = W - a, from = box.dataset.from === 'edge', to = box.dataset.to === 'edge';
      box.ends = [from ? [-30, H * 0.3] : [a, 34], to ? [W + 30, H * 0.66] : [b, H - 34], from, to];
      svg.querySelector('[data-p0]').setAttribute('transform', `translate(${from ? -99 : a} 2)`); svg.querySelector('[data-p1]').setAttribute('transform', `translate(${to ? -99 : b} ${H - 2})`); draw();
    };
    const draw = () => {
      const [[x0, y0], [x3, y3], from, to] = box.ends, y1 = from ? y0 : y0 + H * 0.5 + sag, y2 = to ? y3 : y3 - H * 0.5 + sag, x1 = from ? x0 + W * 0.5 : x0, x2 = to ? x0 + (x3 - x0) * 0.35 : x3, A = Math.min(17, H * 0.085);
      path.forEach((el, p) => {
        let d = '';
        for (let j = 0; j <= N; j++) {
          const s = j / N, m = 1 - s, x = m * m * m * x0 + 3 * m * m * s * x1 + 3 * m * s * s * x2 + s * s * s * x3, y = m * m * m * y0 + 3 * m * m * s * y1 + 3 * m * s * s * y2 + s * s * s * y3;
          const dx = 3 * m * m * (x1 - x0) + 6 * m * s * (x2 - x1) + 3 * s * s * (x3 - x2), dy = 3 * m * m * (y1 - y0) + 6 * m * s * (y2 - y1) + 3 * s * s * (y3 - y2), l = Math.hypot(dx, dy) || 1, e = (from ? 1 : calm(s)) * (to ? 1 : calm(m));
          const o = e * (A * WAVE[kind](s, t, p) + amp * Math.sin(T * 9 * (s - hit) - t * 30) * Math.exp(-((s - hit) ** 2) * 18)); d += `${j ? 'L' : 'M'}${(x - dy / l * o).toFixed(1)} ${(y + dx / l * o).toFixed(1)}`;
        }
        el.setAttribute('d', d);
      });
    };
    box.addEventListener('pointerdown', e => { const r = box.getBoundingClientRect(); hit = clamp((e.clientY - r.top) / r.height, 0.15, 0.85); amp = 26; vs += 240; }); box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && amp < 6) { const r = box.getBoundingClientRect(); hit = clamp((e.clientY - r.top) / r.height, 0.15, 0.85); amp = 14; } });
    new ResizeObserver(size).observe(box); size();
    if (!still) whileSeen(box, dt => { t += dt * 0.8; vs += push * 3.2; vs += (-sag * 90 - vs * 5) * dt; sag = clamp(sag + vs * dt, -H * 0.4, H * 0.4); amp *= Math.exp(-dt * 2.6); draw(); });
  });

  /* ---------- the amp ---------- */
  const spk = document.querySelector('.speaker');
  if (spk) {
    spk.innerHTML = `<svg viewBox="-200 -200 400 400" aria-hidden="true"><g data-rings fill="none" class="sa">${'<circle/>'.repeat(4)}</g><circle r="186" class="rim"/><circle r="168" class="cone"/><g data-cone><circle r="150" class="cone2"/>${[128, 106, 84].map(r => `<circle r="${r}" class="rib"/>`).join('')}<circle r="54" class="dust"/></g></svg>`;
    const cone = spk.querySelector('[data-cone]'), rings = [...spk.querySelectorAll('[data-rings] circle')], R = [9, 9, 9, 9]; let t = 0, kick = 0, n = 0, next = 0.6;
    const thump = () => { kick = 1; R[n++ % 4] = 0; };
    spk.addEventListener('pointerdown', thump);
    if (!still) whileSeen(spk, dt => { t += dt; if ((next -= dt) <= 0) { thump(); next = 1.6; } kick *= Math.exp(-dt * 7); cone.setAttribute('transform', `scale(${(1 + 0.075 * kick * Math.cos(t * 60) + 0.008 * Math.sin(t * 47)).toFixed(4)})`); rings.forEach((c, i) => { R[i] += dt; const k = R[i] / 1.5; c.setAttribute('r', 186 + 150 * ease(k)); c.setAttribute('stroke-width', k < 1 ? 5 * (1 - k) : 0); }); });
  }
}
