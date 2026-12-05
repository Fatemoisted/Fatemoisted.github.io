#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONTENT_DIR = path.join(ROOT, 'content');
const POSTS_DIR = path.join(CONTENT_DIR, 'posts');
const ASSETS_DIR = path.join(ROOT, 'assets');
const DIST_DIR = path.join(ROOT, 'dist');
const INCLUDE_DRAFTS = process.argv.includes('--drafts');

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8'));
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].trim();
    let val = kv[2].trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      val = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else if (val === 'true') {
      val = true;
    } else if (val === 'false') {
      val = false;
    } else {
      val = val.replace(/^["']|["']$/g, '');
    }
    meta[key] = val;
  }
  return { meta, body: m[2].trim() };
}

function estimateReadingMinutes(text) {
  const stripped = text.replace(/```[\s\S]*?```/g, ' ').replace(/\$\$[\s\S]*?\$\$/g, ' ');
  const cjk = (stripped.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (stripped.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
  return Math.max(1, Math.round(cjk / 320 + words / 220));
}

function renderMarkdown(md) {
  const tokens = [];
  const sections = [];
  const stash = (html) => {
    const id = `@@TOKEN_${tokens.length}@@`;
    tokens.push(html);
    return id;
  };

  let src = md.replace(/\r\n/g, '\n');

  // Protect fenced code blocks
  src = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
    return '\n\n' + stash(`<pre><code${cls}>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`) + '\n\n';
  });

  // Protect display math $$...$$
  src = src.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => {
    return '\n\n' + stash(`<div class="math-block">$$${escapeHtml(expr.trim())}$$</div>`) + '\n\n';
  });

  const renderInline = (text) => {
    const inlineTokens = [];
    const hold = (h) => {
      const id = `@@INL_${inlineTokens.length}@@`;
      inlineTokens.push(h);
      return id;
    };

    let s = text;
    s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${escapeHtml(code)}</code>`));
    s = s.replace(/\$([^\$\n]+?)\$/g, (_, expr) => hold(`<span class="math-inline">$${escapeHtml(expr)}$</span>`));
    s = escapeHtml(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy" />');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      const ext = /^https?:\/\//.test(url) ? ' target="_blank" rel="noopener"' : '';
      return `<a href="${url}"${ext}>${label}</a>`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    inlineTokens.forEach((h, i) => {
      s = s.replace(`@@INL_${i}@@`, h);
    });
    return s;
  };

  const blocks = src.split(/\n{2,}/);
  const out = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (!block) continue;

    if (/^@@TOKEN_\d+@@$/.test(block)) {
      out.push(block);
      continue;
    }

    if (/^---+$/.test(block)) {
      out.push('<hr />');
      continue;
    }

    const heading = block.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const lvl = Math.min(4, Math.max(2, heading[1].length));
      const rawTitle = heading[2].trim();
      if (lvl === 2) {
        const idx = sections.length + 1;
        const secId = `sec-${idx}`;
        sections.push({ id: secId, num: pad2(idx), title: rawTitle });
        out.push(
          `<div class="article-sec-head" id="${secId}"><span class="article-sec-num">${pad2(idx)}</span><h2>${renderInline(rawTitle)}</h2></div>`
        );
      } else {
        out.push(`<h${lvl}>${renderInline(rawTitle)}</h${lvl}>`);
      }
      continue;
    }

    const lines = block.split('\n');

    if (lines.every((l) => l.trim().startsWith('>'))) {
      const inner = lines.map((l) => l.trim().replace(/^>\s?/, '')).join('\n');
      out.push(`<blockquote><p>${renderInline(inner)}</p></blockquote>`);
      continue;
    }

    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      const items = lines
        .map((l) => `<li>${renderInline(l.replace(/^\s*[-*]\s+/, ''))}</li>`)
        .join('');
      out.push(`<ul>${items}</ul>`);
      continue;
    }

    if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
      const items = lines
        .map((l) => `<li>${renderInline(l.replace(/^\s*\d+\.\s+/, ''))}</li>`)
        .join('');
      out.push(`<ol>${items}</ol>`);
      continue;
    }

    out.push(`<p>${renderInline(lines.join(' '))}</p>`);
  }

  let html = out.join('\n');
  tokens.forEach((h, i) => {
    html = html.replace(`@@TOKEN_${i}@@`, h);
  });
  return { html, sections };
}

function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'));
  const posts = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    if (meta.draft && !INCLUDE_DRAFTS) continue;
    const slug = meta.slug || file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '');
    const date = String(meta.date || '2026-01-01');
    const hasMath = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/.test(body);
    const { html, sections } = renderMarkdown(body);
    posts.push({
      file,
      slug,
      title: meta.title || slug,
      date,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      summary: meta.summary || '',
      lang: meta.lang || 'en',
      minutes: estimateReadingMinutes(body),
      hasMath,
      sections,
      html,
    });
  }
  posts.sort((a, b) => b.date.localeCompare(a.date));
  return posts;
}

function formatAuthors(authors) {
  return escapeHtml(authors).replace(/(Zijie Qiu\*?)/g, '<strong>$1</strong>');
}

function renderHeader({ rootPrefix, navItems, profile, dark = false }) {
  return `  <header class="site-header${dark ? ' is-dark' : ''}">
    <nav class="site-header-inner" aria-label="Primary">
      <a class="site-brand" href="${rootPrefix}index.html">
        <span class="site-brand-en">${escapeHtml(profile.name)}</span>
        <span class="site-brand-sep">/</span>
        <span class="site-brand-cn">${escapeHtml(profile.chineseName)}</span>
      </a>
      <ul class="site-nav-list">
        ${navItems
          .map(
            (n) =>
              `<li><a href="${n.href}"${n.section ? ` data-section="${n.section}"` : ''}${n.active ? ' class="active"' : ''}>${escapeHtml(n.label)}</a></li>`
          )
          .join('\n        ')}
      </ul>
    </nav>
  </header>`;
}

function canonicalUrl(profile, pagePath = '/') {
  const base = profile.siteUrl.replace(/\/$/, '');
  const clean = pagePath.startsWith('/') ? pagePath : `/${pagePath}`;
  return `${base}${clean}`;
}

function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function renderShell({
  title,
  description,
  rootPrefix,
  navItems,
  bodyHtml,
  darkHeader = false,
  katex = false,
  profile,
  pagePath = '/',
  ogType = 'website',
  ogImage = null,
  jsonLd = null,
}) {
  const canonical = canonicalUrl(profile, pagePath);
  const imageUrl = ogImage || canonicalUrl(profile, `/${profile.avatar.replace(/^\//, '')}`);
  const verificationMeta = profile.googleSiteVerification
    ? `\n  <meta name="google-site-verification" content="${escapeHtml(profile.googleSiteVerification)}" />`
    : '';
  const jsonLdScript = jsonLd
    ? `\n  <script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>`
    : '';
  const katexHead = katex
    ? `
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"
    onload="renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false});"></script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="author" content="${escapeHtml(profile.name)} (${escapeHtml(profile.chineseName)})" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />${verificationMeta}
  <meta property="og:type" content="${escapeHtml(ogType)}" />
  <meta property="og:site_name" content="${escapeHtml(profile.name)} (${escapeHtml(profile.chineseName)})" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:locale" content="en_US" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,60&family=Instrument+Sans:ital,wght@0,400;0,500;0,600;1,400&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,500;0,8..60,600;1,8..60,400&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${rootPrefix}assets/styles.css" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(profile.name)} — Writing" href="${rootPrefix}rss.xml" />${katexHead}${jsonLdScript}
</head>
<body>
${darkHeader ? '' : renderHeader({ rootPrefix, navItems, profile, dark: false })}
${bodyHtml}
  <footer class="site-footer">
    <div class="site-footer-inner">
      <span>© ${new Date().getFullYear()} ${escapeHtml(profile.name)} · ${escapeHtml(profile.chineseName)}</span>
      <span>
        <a href="${rootPrefix}assets/cv.pdf" target="_blank" rel="noopener">CV</a> ·
        <a href="${rootPrefix}blog/index.html">Writing</a> ·
        <a href="${rootPrefix}rss.xml">RSS</a> ·
        <a href="https://scholar.google.com/citations?user=T8_JIfkAAAAJ&hl=en" target="_blank" rel="noopener">Scholar</a> ·
        <a href="https://www.naturewill.ai/" target="_blank" rel="noopener">Nature Will</a>
      </span>
    </div>
  </footer>

  <script src="${rootPrefix}assets/main.js" defer></script>
</body>
</html>
`;
}

function renderHome(profile, highlights, publications, experience, news, posts) {
  const chipsHtml = profile.links
    .map((l) => {
      const isExt = Boolean(l.external) || /^https?:\/\//.test(l.url);
      const ext = isExt ? ' target="_blank" rel="noopener"' : '';
      const cls = l.placeholder ? 'chip is-placeholder' : 'chip';
      const href = l.url === 'blog/' ? 'blog/index.html' : l.url;
      return `<a class="${cls}" href="${href}"${ext}>${escapeHtml(l.label)}${isExt ? ' ↗' : ''}</a>`;
    })
    .join('\n              ');

  const highlightsHtml = highlights
    .map(
      (h, i) => `        <article class="demo-card reveal">
          <div class="demo-media" title="Hover or click to preview demo">
            <video muted loop playsinline preload="none" poster="${escapeHtml(h.poster)}">
              <source src="${escapeHtml(h.video)}" type="video/mp4" />
            </video>
            <span class="frame-corner frame-corner--tl" aria-hidden="true"></span>
            <span class="frame-corner frame-corner--tr" aria-hidden="true"></span>
            <span class="frame-corner frame-corner--bl" aria-hidden="true"></span>
            <span class="frame-corner frame-corner--br" aria-hidden="true"></span>
            <button type="button" class="demo-play-btn" aria-label="Toggle video preview">▶ Preview</button>
          </div>
          <div class="demo-body">
            <div class="demo-kicker">
              <span>${escapeHtml(h.badge)}</span>
              <span>${pad2(i + 1)} / ${pad2(highlights.length)}</span>
            </div>
            <h3 class="demo-title"><a href="${escapeHtml(h.url)}" target="_blank" rel="noopener">${escapeHtml(h.title)}</a></h3>
            <p class="demo-subtitle">${escapeHtml(h.subtitle)}</p>
            <div class="demo-foot">
              <span>${escapeHtml(h.meta)}</span>
              <a class="demo-ext" href="${escapeHtml(h.url)}" target="_blank" rel="noopener">${escapeHtml(h.linkLabel)} ↗</a>
            </div>
          </div>
        </article>`
    )
    .join('\n');

  const writingPreview = posts.length
    ? posts
        .slice(0, 4)
        .map(
          (p) => `        <article class="writing-item reveal">
          <div class="writing-date">${escapeHtml(p.date)}</div>
          <div>
            <h3 class="writing-title"><a href="blog/${escapeHtml(p.slug)}/index.html">${escapeHtml(p.title)}</a></h3>
            ${p.summary ? `<p class="writing-summary">${escapeHtml(p.summary)}</p>` : ''}
            <div class="writing-meta">
              <span>${p.minutes} min read</span>
              ${p.tags.map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>
          <a class="writing-arrow" href="blog/${escapeHtml(p.slug)}/index.html" aria-label="Read ${escapeHtml(p.title)}">Read →</a>
        </article>`
        )
        .join('\n')
    : `        <div class="writing-empty reveal">
          <span class="writing-empty-label">Coming soon</span>
          <p>Essays and working notes on physical-world foundation models, reinforcement learning, and AI for Science are forthcoming.</p>
        </div>`;

  const pubsHtml = publications
    .map((p) => {
      const linkBtns = p.links
        .map(
          (l) =>
            `<a class="pub-btn" href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)} ↗</a>`
        )
        .join('');
      const bibBtns = p.bibtex
        ? `<button type="button" class="pub-btn" data-bib-toggle="${escapeHtml(p.id)}" aria-expanded="false">BibTeX</button><button type="button" class="pub-btn" data-bib-copy="${escapeHtml(p.id)}">Copy Bib</button>`
        : '';
      const bibBox = p.bibtex
        ? `<pre class="bibtex-box" id="bib-${escapeHtml(p.id)}" hidden>${escapeHtml(p.bibtex)}</pre>`
        : '';
      return `        <article class="pub-item${p.selected ? ' is-selected' : ''} reveal" data-category="${escapeHtml(p.category)}" data-selected="${p.selected ? 'true' : 'false'}">
          <div class="pub-left">
            <span class="pub-year">${escapeHtml(p.year)}</span>
            <span class="pub-cat">${escapeHtml(p.categoryLabel)}</span>
          </div>
          <div>
            <h3 class="pub-title">${escapeHtml(p.title)}</h3>
            <div class="pub-venue">${escapeHtml(p.venue)}</div>
            <p class="pub-authors">${formatAuthors(p.authors)}</p>
            <p class="pub-summary">${escapeHtml(p.summary)}</p>
            <div class="pub-links">${linkBtns}${bibBtns}</div>
            ${bibBox}
          </div>
        </article>`;
    })
    .join('\n');

  const expHtml = experience
    .map((e) => {
      const orgTitle = e.orgUrl
        ? `<a href="${escapeHtml(e.orgUrl)}" target="_blank" rel="noopener">${escapeHtml(e.org)} ↗</a>`
        : escapeHtml(e.org);
      const logoHtml = e.logo
        ? `<div class="exp-logo${e.logoFullBleed ? ' is-bleed' : ''}"><img src="${escapeHtml(e.logo)}" alt="${escapeHtml(e.org)} logo" loading="lazy" /></div>`
        : '';
      const summaryHtml = e.summary ? `<p class="exp-summary">${escapeHtml(e.summary)}</p>` : '';
      return `        <article class="exp-item${e.current ? ' is-current' : ''} reveal">
          <div class="exp-left">
            <span class="exp-period">${escapeHtml(e.period)}</span>
            <span class="exp-loc">${escapeHtml(e.location)}</span>
          </div>
          <div class="exp-rail" aria-hidden="true"><span class="exp-node"></span></div>
          <div class="exp-right">
            <div class="exp-head">
              ${logoHtml}
              <div class="exp-head-copy">
                <div class="exp-org-row">
                  <h3 class="exp-org">${orgTitle}</h3>
                  ${e.orgZh ? `<span class="exp-org-zh">${escapeHtml(e.orgZh)}</span>` : ''}
                </div>
                <div class="exp-role">${escapeHtml(e.role)}</div>
              </div>
            </div>
            ${summaryHtml}
          </div>
        </article>`;
    })
    .join('\n');

  const newsHtml = news
    .map(
      (n) => `        <div class="news-row reveal">
          <span class="news-date">${escapeHtml(n.date)}</span>
          <div>${n.text}</div>
        </div>`
    )
    .join('\n');

  const bodyHtml = `  <main>
    <section class="hero-band grid-band" id="about">
      <div class="container">
        <div class="hero-grid">
          <div class="hero-copy">
            <div class="hero-kicker">
              <span class="hero-kicker-dots" aria-hidden="true"><i></i><i></i></span>
              <span>TsinghuaC3I · Nature Will</span>
            </div>
            <div class="hero-name-row">
              <h1 class="hero-name">${escapeHtml(profile.name)}</h1>
              <span class="hero-cn">${escapeHtml(profile.chineseName)}</span>
            </div>
            <p class="hero-manifesto">${escapeHtml(profile.tagline)}</p>
            <div class="hero-bio">
              ${profile.bio.map((b) => `<p>${b}</p>`).join('\n              ')}
            </div>
            <div class="hero-meta-bar">
              <div class="hero-email"><a href="${escapeHtml(profile.emailHref)}">${escapeHtml(profile.emailDisplay)}</a></div>
              <div class="chip-row">
                ${chipsHtml}
              </div>
            </div>
          </div>
          <div class="hero-portrait-wrap">
            <div class="hero-portrait">
              <img src="${escapeHtml(profile.avatar)}" alt="${escapeHtml(profile.avatarAlt)}" />
            </div>
            <div class="portrait-caption">
              <span>Beijing · CN</span>
              <span>ZQ / 2026</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section-band grid-band is-showcase" id="highlights">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">01</span>
            <h2 class="section-heading">Highlights &amp; Demos</h2>
          </div>
          <a class="section-more" href="https://www.naturewill.ai/" target="_blank" rel="noopener">naturewill.ai ↗</a>
        </div>
        <div class="highlights-grid">
${highlightsHtml}
        </div>
      </div>
    </section>

    <section class="section-band paper-band" id="writing">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">02</span>
            <h2 class="section-heading">Writing</h2>
          </div>
          <a class="section-more" href="blog/index.html">${posts.length ? `All essays (${posts.length}) →` : 'Archive →'}</a>
        </div>
        <div class="writing-list">
${writingPreview}
        </div>
      </div>
    </section>

    <section class="section-band paper-band is-compact" id="experience">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">03</span>
            <h2 class="section-heading">Experience</h2>
          </div>
          <a class="section-more" href="assets/cv.pdf" target="_blank" rel="noopener">Full CV (PDF) ↗</a>
        </div>
        <div class="exp-list">
${expHtml}
        </div>
      </div>
    </section>

    <section class="section-band paper-band is-compact" id="publications">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">04</span>
            <h2 class="section-heading">Publications</h2>
          </div>
          <div class="pub-filter" role="tablist" aria-label="Filter publications">
            <button type="button" class="active" data-filter="all">All (${publications.length})</button>
            <button type="button" data-filter="selected">Selected</button>
            <button type="button" data-filter="physical-ai">Physical AI</button>
            <button type="button" data-filter="ai4s">AI for Science</button>
            <button type="button" data-filter="general-ai">General AI</button>
          </div>
        </div>
        <div class="pub-list">
${pubsHtml}
        </div>
      </div>
    </section>

    <section class="section-band paper-band is-compact" id="news">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">05</span>
            <h2 class="section-heading">News</h2>
          </div>
        </div>
        <div class="news-list">
${newsHtml}
        </div>
      </div>
    </section>
  </main>`;

  const siteBase = profile.siteUrl.replace(/\/$/, '');
  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': `${siteBase}/#person`,
        name: profile.name,
        alternateName: [profile.chineseName, 'Fatemoisted'],
        url: `${siteBase}/`,
        image: `${siteBase}/${profile.avatar.replace(/^\//, '')}`,
        email: profile.emailHref,
        jobTitle: 'Ph.D. Student & Chief Scientific Officer (CSO)',
        description: profile.siteDescription,
        affiliation: [
          {
            '@type': 'Organization',
            name: 'Tsinghua University',
            department: 'Department of Electronic Engineering (TsinghuaC3I)',
            url: 'https://www.tsinghua.edu.cn/en/',
          },
          {
            '@type': 'Organization',
            name: 'Nature Will',
            url: 'https://www.naturewill.ai/',
          },
        ],
        alumniOf: {
          '@type': 'CollegeOrUniversity',
          name: 'Fudan University',
          url: 'https://www.fudan.edu.cn/en/',
        },
        knowsAbout: [
          'Physical AI',
          'Foundation Models',
          'Embodied Intelligence',
          'Reinforcement Learning',
          'AI for Science',
          'De Novo Peptide Sequencing',
          'Protein Structure Prediction',
          'Scientific Agents',
        ],
        sameAs: [
          'https://scholar.google.com/citations?user=T8_JIfkAAAAJ',
          'https://github.com/Fatemoisted',
          'https://www.naturewill.ai/',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': `${siteBase}/#website`,
        url: `${siteBase}/`,
        name: `${profile.name} (${profile.chineseName})`,
        description: profile.siteDescription,
        author: { '@id': `${siteBase}/#person` },
      },
    ],
  };

  return renderShell({
    title: profile.siteTitle,
    description: profile.siteDescription,
    rootPrefix: '',
    navItems: [
      { label: 'About', href: '#about', section: 'about', active: true },
      { label: 'Highlights', href: '#highlights', section: 'highlights' },
      { label: 'Writing', href: '#writing', section: 'writing' },
      { label: 'Experience', href: '#experience', section: 'experience' },
      { label: 'Publications', href: '#publications', section: 'publications' },
      { label: 'News', href: '#news', section: 'news' },
    ],
    bodyHtml,
    profile,
    pagePath: '/',
    ogType: 'profile',
    jsonLd: homeJsonLd,
  });
}

function renderBlogIndex(profile, posts) {
  const tags = Array.from(new Set(posts.flatMap((p) => p.tags)));
  const navItems = [
    { label: 'Home', href: '../index.html' },
    { label: 'Highlights', href: '../index.html#highlights' },
    { label: 'Writing', href: 'index.html', active: true },
    { label: 'Publications', href: '../index.html#publications' },
  ];

  const itemsHtml = posts.length
    ? posts
        .map(
          (p) => `        <article class="writing-item" data-tags="${escapeHtml(p.tags.join(','))}">
          <div class="writing-date">${escapeHtml(p.date)}</div>
          <div>
            <h2 class="writing-title"><a href="${escapeHtml(p.slug)}/index.html">${escapeHtml(p.title)}</a></h2>
            ${p.summary ? `<p class="writing-summary">${escapeHtml(p.summary)}</p>` : ''}
            <div class="writing-meta">
              <span>${p.minutes} min read</span>
              ${p.tags.map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>
          <a class="writing-arrow" href="${escapeHtml(p.slug)}/index.html">Read →</a>
        </article>`
        )
        .join('\n')
    : `        <div class="writing-empty">
          <span class="writing-empty-label">Coming soon</span>
          <p>Essays and working notes on physical-world foundation models, reinforcement learning, and AI for Science will be published here.</p>
        </div>`;

  const tagFilterHtml = posts.length
    ? `          <div class="pub-filter" role="tablist" aria-label="Filter posts by tag">
            <button type="button" class="active" data-tag="all">All (${posts.length})</button>
            ${tags.map((t) => `<button type="button" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('\n            ')}
          </div>`
    : '';

  const bodyHtml = `  <main>
    <section class="article-hero is-archive">
      <canvas class="article-field" aria-hidden="true"></canvas>
${renderHeader({ rootPrefix: '../', navItems, profile, dark: true })}
      <div class="article-opening">
        <div class="article-kicker">
          <span>Essays &amp; Research Notes</span>
          <span>·</span>
          <span>${posts.length ? `${posts.length} Entries` : 'Forthcoming'}</span>
        </div>
        <h1>Writing</h1>
        <p class="article-hero-sub">Working notes and long-form reflections on foundation models, physical intelligence, and AI for Science.</p>
      </div>
    </section>

    <section class="section-band paper-band">
      <div class="container">
        <div class="section-label">
          <div class="section-label-left">
            <span class="section-num">ARCHIVE</span>
            <h2 class="section-heading">All Posts</h2>
          </div>
${tagFilterHtml}
        </div>
        <div class="writing-list">
${itemsHtml}
        </div>
      </div>
    </section>
  </main>`;

  return renderShell({
    title: `Writing — ${profile.name} (${profile.chineseName})`,
    description: `Essays and research notes by ${profile.name} (${profile.chineseName}).`,
    rootPrefix: '../',
    navItems,
    bodyHtml,
    darkHeader: true,
    profile,
    pagePath: '/blog/',
    ogType: 'website',
  });
}

function renderPostPage(profile, post) {
  const navItems = [
    { label: 'Home', href: '../../index.html' },
    { label: 'Highlights', href: '../../index.html#highlights' },
    { label: 'Writing', href: '../index.html', active: true },
    { label: 'Publications', href: '../../index.html#publications' },
  ];

  const heroToc = post.sections.length
    ? `        <ol class="article-toc">
          ${post.sections
            .map(
              (s) =>
                `<li><a href="#${s.id}"><span class="toc-number">${s.num}</span><span class="toc-leader" aria-hidden="true"></span><span class="toc-title">${escapeHtml(s.title)}</span></a></li>`
            )
            .join('\n          ')}
        </ol>`
    : '';

  const railToc = post.sections.length
    ? `        <ol>
          ${post.sections
            .map(
              (s, idx) =>
                `<li><a href="#${s.id}" data-sec-link="${s.id}"${idx === 0 ? ' class="is-current"' : ''}><span class="reading-nav-num">${s.num}</span><span>${escapeHtml(s.title)}</span></a></li>`
            )
            .join('\n          ')}
        </ol>`
    : '';

  const bodyHtml = `  <main id="top">
    <section class="article-hero">
      <canvas class="article-field" aria-hidden="true"></canvas>
${renderHeader({ rootPrefix: '../../', navItems, profile, dark: true })}
      <div class="article-opening">
        <div class="article-kicker">
          <span>${escapeHtml(post.date)}</span>
          <span>·</span>
          <span>${post.minutes} min read</span>
          ${post.tags.length ? `<span>·</span><span>${escapeHtml(post.tags.join(' / '))}</span>` : ''}
        </div>
        <h1>${escapeHtml(post.title)}</h1>
        ${post.summary ? `<p class="article-hero-sub">${escapeHtml(post.summary)}</p>` : ''}
${heroToc}
      </div>
      <a class="article-scroll" href="#reading">Scroll</a>
    </section>

    <div class="reading-shell" id="reading">
      <div class="reading-layout">
        <aside class="reading-nav" aria-label="Contents">
          <div class="reading-nav-top">
            <span>Contents</span>
            <a href="#top" aria-label="Back to top">↑</a>
          </div>
${railToc}
          <a class="reading-nav-back" href="../index.html">← All Writing</a>
        </aside>
        <article class="prose">
${post.html}
        </article>
      </div>
    </div>
  </main>`;

  const siteBase = profile.siteUrl.replace(/\/$/, '');
  const postJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.summary || profile.siteDescription,
    datePublished: post.date,
    url: `${siteBase}/blog/${post.slug}/`,
    author: {
      '@type': 'Person',
      '@id': `${siteBase}/#person`,
      name: profile.name,
      url: `${siteBase}/`,
    },
  };

  return renderShell({
    title: `${post.title} — ${profile.name}`,
    description: post.summary || profile.siteDescription,
    rootPrefix: '../../',
    navItems,
    bodyHtml,
    darkHeader: true,
    katex: post.hasMath,
    profile,
    pagePath: `/blog/${post.slug}/`,
    ogType: 'article',
    jsonLd: postJsonLd,
  });
}

function renderRobots(profile) {
  const base = profile.siteUrl.replace(/\/$/, '');
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
}

function renderSitemap(profile, posts) {
  const base = profile.siteUrl.replace(/\/$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${base}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    { loc: `${base}/assets/cv.pdf`, lastmod: today, changefreq: 'monthly', priority: '0.8' },
    { loc: `${base}/blog/`, lastmod: today, changefreq: 'weekly', priority: '0.7' },
    ...posts.map((p) => ({
      loc: `${base}/blog/${encodeURIComponent(p.slug)}/`,
      lastmod: p.date || today,
      changefreq: 'monthly',
      priority: '0.8',
    })),
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    <lastmod>${escapeHtml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function renderRss(profile, posts) {
  const base = profile.siteUrl.replace(/\/$/, '');
  const items = posts
    .map(
      (p) => `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${base}/blog/${escapeHtml(p.slug)}/</link>
      <guid>${base}/blog/${escapeHtml(p.slug)}/</guid>
      <pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate>
      <description>${escapeHtml(p.summary)}</description>
    </item>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(profile.name)} — Writing</title>
    <link>${base}/blog/</link>
    <description>${escapeHtml(profile.siteDescription)}</description>
${items}
  </channel>
</rss>
`;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function build() {
  const profile = readJson('profile.json');
  const highlights = readJson('highlights.json');
  const publications = readJson('publications.json');
  const experience = readJson('experience.json');
  const news = readJson('news.json');
  const posts = loadPosts();

  fs.mkdirSync(DIST_DIR, { recursive: true });
  for (const entry of fs.readdirSync(DIST_DIR)) {
    fs.rmSync(path.join(DIST_DIR, entry), { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(DIST_DIR, 'blog'), { recursive: true });
  copyDir(ASSETS_DIR, path.join(DIST_DIR, 'assets'));

  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '');
  fs.writeFileSync(path.join(DIST_DIR, 'robots.txt'), renderRobots(profile));
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), renderSitemap(profile, posts));
  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), renderHome(profile, highlights, publications, experience, news, posts));
  fs.writeFileSync(path.join(DIST_DIR, 'blog', 'index.html'), renderBlogIndex(profile, posts));
  fs.writeFileSync(path.join(DIST_DIR, 'rss.xml'), renderRss(profile, posts));

  for (const post of posts) {
    const postDir = path.join(DIST_DIR, 'blog', post.slug);
    fs.mkdirSync(postDir, { recursive: true });
    fs.writeFileSync(path.join(postDir, 'index.html'), renderPostPage(profile, post));
  }

  console.log(`Built homepage into dist/ (${posts.length} posts, ${publications.length} publications, ${highlights.length} demos).`);
}

build();
