// 1. Subtle pale-grain auroral field on Night Heroes (inspired by naturewill.ai blog opening)
(() => {
  const canvas = document.querySelector('.article-field');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let rafId = 0;
  let visible = true;
  let pointerX = 0;
  let pointerY = 0;

  // Deterministic PRNG for stable organic grain layout
  let seed = 20261013;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const stars = Array.from({ length: 220 }, () => ({
    x: rand(),
    y: rand() * 0.88,
    r: 0.55 + rand() * 0.95,
    a: 0.1 + rand() * 0.28,
    phase: rand() * Math.PI * 2,
  }));

  const grains = Array.from({ length: 2200 }, () => ({
    u: rand(),
    v: Math.pow(rand(), 1.35),
    layer: rand() < 0.64 ? 0 : 1,
    jitter: (rand() - 0.5) * 0.045,
    size: 0.85 + rand() * 1.15,
    alpha: 0.16 + rand() * 0.5,
  }));

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(ms) {
    const t = reduced ? 12 : ms * 0.00032;
    ctx.clearRect(0, 0, w, h);

    // Subtle background starlight
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const twinkle = 0.72 + 0.28 * Math.sin(t * 2.2 + s.phase);
      ctx.fillStyle = `rgba(237, 237, 234, ${(s.a * twinkle).toFixed(3)})`;
      ctx.fillRect(s.x * w + pointerX * 3, s.y * h + pointerY * 2, s.r, s.r);
    }

    // Two softly folding pale-grain light curtains across the upper sky
    for (let i = 0; i < grains.length; i++) {
      const g = grains[i];
      const baseY = g.layer === 0 ? 0.39 : 0.27;
      const spread = g.layer === 0 ? 0.28 : 0.21;
      const freq = g.layer === 0 ? 4.2 : 5.6;
      const speed = g.layer === 0 ? 1.0 : -0.7;

      const wave =
        Math.sin(g.u * freq + t * speed) * 0.075 +
        Math.sin(g.u * (freq * 2.1) - t * 0.65) * 0.032;
      // Edge-on fold brightening: slope near zero means curtain turns toward viewer
      const slope = Math.cos(g.u * freq + t * speed);
      const foldBoost = 0.42 + 0.58 * Math.pow(1 - Math.abs(slope), 1.4);

      // Bright along the lower edge, rays fanning delicately upward toward zenith
      const lowerRibbon = Math.exp(-g.v * 2.2);
      const edgeFade = Math.pow(Math.sin(g.u * Math.PI), 0.75);
      const alpha = g.alpha * foldBoost * lowerRibbon * edgeFade * (g.layer === 0 ? 1.05 : 0.72);
      if (alpha < 0.015) continue;

      const px = (g.u + g.jitter * g.v) * w + pointerX * (g.layer === 0 ? 12 : 6);
      const py = (baseY + wave - g.v * spread) * h + pointerY * (g.layer === 0 ? 6 : 3);

      ctx.fillStyle = `rgba(237, 237, 234, ${Math.min(0.75, alpha).toFixed(3)})`;
      ctx.fillRect(px, py, g.size, g.size * (1 + g.v * 1.1));
    }

    if (!reduced && visible) {
      rafId = requestAnimationFrame(draw);
    }
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });

  if (!reduced) {
    window.addEventListener(
      'pointermove',
      (e) => {
        pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      },
      { passive: true }
    );
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible && !reduced) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(draw);
      }
    });
    io.observe(canvas);
  }

  rafId = requestAnimationFrame(draw);
})();

// 2. Smooth reveal-on-scroll (matching Nature Will's unhurried cubic-bezier motion)
(() => {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px 80px 0px', threshold: 0.01 }
  );
  els.forEach((el) => io.observe(el));
})();

// 3. Demo showcase video hover-to-play & click toggle
document.querySelectorAll('.demo-media').forEach((box) => {
  const video = box.querySelector('video');
  const btn = box.querySelector('.demo-play-btn');
  if (!video || !btn) return;

  let pinned = false;

  const updateBtn = () => {
    btn.textContent = video.paused ? '▶ Preview' : '❚❚ Pause';
  };

  const playSafe = () => {
    const p = video.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  };

  box.addEventListener('mouseenter', () => {
    if (!pinned) playSafe();
  });

  box.addEventListener('mouseleave', () => {
    if (!pinned && !video.paused) {
      video.pause();
    }
  });

  const togglePlay = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (video.paused) {
      pinned = true;
      playSafe();
    } else {
      pinned = false;
      video.pause();
    }
  };

  btn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);
  video.addEventListener('play', updateBtn);
  video.addEventListener('pause', updateBtn);
});

// 4. Publication category filter
const filterBtns = document.querySelectorAll('.pub-filter button[data-filter]');
const pubItems = document.querySelectorAll('.pub-item');

filterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const filter = btn.dataset.filter;
    filterBtns.forEach((b) => b.classList.toggle('active', b === btn));
    pubItems.forEach((item) => {
      const match =
        filter === 'all' ||
        (filter === 'selected' && item.dataset.selected === 'true') ||
        item.dataset.category === filter;
      item.classList.toggle('is-hidden', !match);
      if (match) item.classList.add('is-visible');
    });
  });
});

// 5. Blog tag filter (on /blog/ archive page)
const blogFilterBtns = document.querySelectorAll('.pub-filter button[data-tag]');
const blogItems = document.querySelectorAll('.writing-item[data-tags]');

blogFilterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tag = btn.dataset.tag;
    blogFilterBtns.forEach((b) => b.classList.toggle('active', b === btn));
    blogItems.forEach((item) => {
      const tags = (item.dataset.tags || '').split(',');
      item.style.display = tag === 'all' || tags.includes(tag) ? '' : 'none';
    });
  });
});

// 6. BibTeX toggle & copy
document.querySelectorAll('[data-bib-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.bibToggle;
    const box = document.getElementById('bib-' + id);
    if (!box) return;
    const open = box.hidden;
    box.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
});

document.querySelectorAll('[data-bib-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const id = btn.dataset.bibCopy;
    const box = document.getElementById('bib-' + id);
    if (!box) return;
    try {
      await navigator.clipboard.writeText(box.textContent.trim());
      const prev = btn.textContent;
      btn.textContent = 'Copied ✓';
      setTimeout(() => (btn.textContent = prev), 1400);
    } catch {
      box.hidden = false;
    }
  });
});

// 7. Homepage top nav active scroll-spy
const navLinks = Array.from(document.querySelectorAll('.site-nav-list a[data-section]'));
if (navLinks.length > 0 && 'IntersectionObserver' in window) {
  const map = new Map();
  navLinks.forEach((a) => {
    const target = document.getElementById(a.dataset.section);
    if (target) map.set(target, a);
  });
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          navLinks.forEach((a) => a.classList.remove('active'));
          const active = map.get(entry.target);
          if (active) active.classList.add('active');
        }
      });
    },
    { rootMargin: '-22% 0px -65% 0px' }
  );
  map.forEach((_, el) => io.observe(el));
}

// 8. Blog article left chapter rail active scroll-spy
const secLinks = Array.from(document.querySelectorAll('.reading-nav a[data-sec-link]'));
if (secLinks.length > 0 && 'IntersectionObserver' in window) {
  const map = new Map();
  secLinks.forEach((a) => {
    const target = document.getElementById(a.dataset.secLink);
    if (target) map.set(target, a);
  });
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          secLinks.forEach((a) => a.classList.remove('is-current'));
          const active = map.get(entry.target);
          if (active) active.classList.add('is-current');
        }
      });
    },
    { rootMargin: '-12% 0px -70% 0px' }
  );
  map.forEach((_, el) => io.observe(el));
}
