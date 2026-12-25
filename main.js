// Muted clips play only while on screen, and not under reduced motion.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
  for (const v of document.querySelectorAll('video[data-loop]'))
    new IntersectionObserver(([e]) => e.isIntersecting ? v.play().catch(() => {}) : v.pause(), { threshold: 0.2 }).observe(v);
