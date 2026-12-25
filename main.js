// Page behaviour shared by the home page and project pages. Everything here is an
// enhancement: the content reads the same with scripts off or reduced motion on.
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  var year = $('#year');
  if (year) year.textContent = String(new Date().getFullYear());

  // Scroll-driven bits share one rAF-throttled handler.
  var scrollers = [];
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      scrollers.forEach(function (fn) { fn(); });
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  // Nav picks up a background once the page moves.
  var nav = $('.nav');
  if (nav) scrollers.push(function () { nav.classList.toggle('scrolled', window.scrollY > 8); });

  // Fade sections up as they arrive.
  var revealer = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealer.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('[data-reveal]').forEach(function (el) { revealer.observe(el); });

  // Muted loops play only while they are on screen.
  $$('video[data-autoplay]').forEach(function (v) {
    v.muted = true;
    if (reduce) return;
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          if (v.preload === 'none') v.preload = 'auto';
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        } else {
          v.pause();
        }
      });
    }, { threshold: 0.3 }).observe(v);
  });

  // Timeline: place "today" and stretch the current job to it.
  var timeline = $('.timeline');
  if (timeline) {
    var toMonths = function (s) { var p = s.split('-'); return Number(p[0]) * 12 + Number(p[1]) - 1; };
    var now = new Date();
    var nowM = now.getFullYear() * 12 + now.getMonth() + now.getDate() / 31;
    var start = toMonths(timeline.dataset.start);
    var span = toMonths(timeline.dataset.end) - start;
    var pct = function (m) { return Math.min(100, Math.max(0, ((m - start) / span) * 100)) + '%'; };
    timeline.style.setProperty('--now', pct(nowM));
    $$('.tl-bar', timeline).forEach(function (bar) {
      var from = toMonths(bar.dataset.from);
      var to = bar.dataset.to === 'now' ? nowM : toMonths(bar.dataset.to);
      bar.style.setProperty('--s', pct(from));
      bar.style.setProperty('--e', pct(to));
      // The part of a bar that is still in the future is drawn lighter.
      bar.style.setProperty('--split', Math.min(100, Math.max(0, ((nowM - from) / (to - from)) * 100)) + '%');
    });
  }

  // Copy-to-clipboard for the email address.
  $$('[data-copy]').forEach(function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(btn.dataset.copy).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = label; }, 1800);
      });
    });
  });

  // On touch screens there is no cursor to follow.
  var figText = $('[data-fig-text]');
  if (figText && !window.matchMedia('(hover: hover)').matches) {
    figText.textContent = 'Iron filings lining up with a magnetic dipole. Tap to move the magnet.';
  }

  // Field canvases.
  if (window.IronFilings) {
    $$('canvas[data-field]').forEach(function (canvas) {
      var dark = canvas.dataset.field === 'dark';
      var area = canvas.closest('[data-field-area]') || canvas;
      var mask = canvas.dataset.mask ? $(canvas.dataset.mask, area) : null;
      var field = new window.IronFilings(canvas, dark ? {
        colors: ['#5b7cff', '#3fd2ea', '#ff5cc8', '#ffd23f'],
        spacing: 30,
        floor: 0.14,
        reach: 320,
        maxLen: 12,
        home: [0.74, 0.42],
        mask: mask,
        area: area,
      } : {
        floor: 0.17,
        reach: 430,
        mask: mask,
        area: area,
      });
      var pause = $('[data-pause]', area);
      if (pause && reduce) pause.remove();
      else if (pause) pause.addEventListener('click', function () {
        field.paused = !field.paused;
        pause.textContent = field.paused ? 'Play' : 'Pause';
        field.sync();
      });
    });
  }

  // Project pages: reading progress and the active section in the side list.
  var progress = $('.progress span');
  if (progress) {
    scrollers.push(function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      progress.style.transform = 'scaleX(' + (max > 0 ? h.scrollTop / max : 0) + ')';
    });
  }
  var tocLinks = $$('.toc a');
  if (tocLinks.length) {
    var byId = {};
    tocLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var current = null;
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (current) current.classList.remove('active');
        current = byId[e.target.id];
        if (current) current.classList.add('active');
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    Object.keys(byId).forEach(function (id) { var h = document.getElementById(id); if (h) spy.observe(h); });
  }

  onScroll();
})();
