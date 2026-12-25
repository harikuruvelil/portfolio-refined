{
  const bands = [...document.querySelectorAll('.band')];

  // Opening a project grows its band into the next page's header, where the browser supports it.
  const name = (el, n) => { if (el) el.style.viewTransitionName = n; };
  for (const b of bands) for (const a of b.querySelectorAll('a')) a.addEventListener('click', () => { bands.forEach(o => { name(o, ''); name(o.querySelector('.unit'), ''); }); name(b, 'band'); name(b.querySelector('.unit'), 'part'); });
  const next = document.querySelector('.next'), head = document.querySelector('.p-head');
  if (next) next.addEventListener('click', () => { name(head, 'none'); name(head.querySelector('.unit'), 'none'); name(next, 'band'); name(next.querySelector('.unit'), 'part'); });
  addEventListener('pageshow', () => [...bands, ...bands.map(b => b.querySelector('.unit')), next, head, next && next.querySelector('.unit'), head && head.querySelector('.unit')].forEach(el => name(el, '')));

  // Muted clips play only while on screen, and not under reduced motion.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const v of document.querySelectorAll('video[data-loop]'))
      new IntersectionObserver(([e]) => e.isIntersecting ? v.play().catch(() => {}) : v.pause(), { threshold: 0.2 }).observe(v);
}
