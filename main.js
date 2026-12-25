{
  // The little pedalboard in the nav lifts the pedal you are on.
  const mini = [...document.querySelectorAll('.mini i')], bands = [...document.querySelectorAll('.band')];
  if (bands.length) {
    const mark = () => { const y = innerHeight * 0.5; bands.forEach((b, i) => { const r = b.getBoundingClientRect(); mini[i].classList.toggle('on', r.top < y && r.bottom > y); }); };
    addEventListener('scroll', mark, { passive: true }); addEventListener('resize', mark); mark();
  }

  // Stomping a pedal: it goes down and its light comes on before the page moves.
  for (const a of document.querySelectorAll('.board a')) a.addEventListener('click', () => { a.classList.add('down'); setTimeout(() => a.classList.remove('down'), 900); });

  // Opening a project grows its band into the next page's header, where the browser supports it.
  const name = (el, n) => { if (el) el.style.viewTransitionName = n; };
  for (const b of bands) for (const a of b.querySelectorAll('a')) a.addEventListener('click', () => { bands.forEach(o => name(o, '')); name(b, 'band'); });
  const next = document.querySelector('.next'), head = document.querySelector('.p-head');
  if (next) next.addEventListener('click', () => { name(head, 'none'); name(head.querySelector('.pedal'), 'none'); name(next, 'band'); name(next.querySelector('.pedal'), 'pedal'); });
  addEventListener('pageshow', () => [...bands, next, head, next && next.querySelector('.pedal'), head && head.querySelector('.pedal')].forEach(el => name(el, '')));

  // Muted clips play only while on screen, and not under reduced motion.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const v of document.querySelectorAll('video[data-loop]'))
      new IntersectionObserver(([e]) => e.isIntersecting ? v.play().catch(() => {}) : v.pause(), { threshold: 0.2 }).observe(v);
}
