(() => {
  'use strict';

  const slug = document.currentScript.dataset.page;
  const root = new URL('../../', document.currentScript.src);
  const splitTemplates = new Map();
  const preview = window.parent !== window && new URLSearchParams(location.search).get('altar-preview') === '1';

  function publicUrl(value, allowContact = false) {
    if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f\u007f]/.test(value)) return null;
    try {
      const url = new URL(value, root);
      if (url.username || url.password) return null;
      if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === root.origin)) return url.href;
      if (allowContact && ['mailto:', 'tel:'].includes(url.protocol)) return url.href;
    } catch { /* Keep the original resource for invalid URLs. */ }
    return null;
  }

  function richInline(value, options = {}) {
    const { emphasis, link } = options;
    const tokens = ['\\*\\*(?<bold>[^*\\n]+)\\*\\*', '\\*(?<italic>[^*\\n]+)\\*', '\\n'];
    if (['statement', 'italic', 'unit'].includes(emphasis)) tokens.push('==(?<highlight>[^=\\n]+)==');
    if (link) tokens.push('\\[(?<linkText>[^\\[\\]\\n]+)\\]');
    const content = document.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(new RegExp(tokens.join('|'), 'g'))) {
      const { bold, italic, highlight, linkText } = match.groups;
      content.append(value.slice(cursor, match.index));
      cursor = match.index + match[0].length;
      if (match[0] === '\n') {
        content.append(document.createElement('br'));
      } else if (linkText !== undefined) {
        const anchor = link.cloneNode(false);
        anchor.removeAttribute('id');
        anchor.removeAttribute('data-cms-text');
        anchor.append(richInline(linkText, { emphasis }));
        content.append(anchor);
      } else {
        const tag = bold ? 'strong' : italic || emphasis === 'italic' ? 'em' : 'span';
        const node = document.createElement(tag);
        if (highlight && emphasis === 'statement') node.className = 'statement-emphasis';
        node.append(richInline(bold ?? italic ?? highlight, options));
        content.append(node);
      }
    }
    content.append(value.slice(cursor));
    return content;
  }

  function richBlocks(value) {
    const content = document.createDocumentFragment();
    let paragraph = [];
    let list;
    function flushParagraph() {
      if (!paragraph.length) return;
      const element = document.createElement('p');
      element.append(richInline(paragraph.join('\n')));
      content.append(element);
      paragraph = [];
    }
    for (const line of value.replace(/\r/g, '').split('\n')) {
      const item = line.match(/^\s*(-|\d+\.)\s+(.+)$/);
      if (item) {
        flushParagraph();
        const type = item[1] === '-' ? 'ul' : 'ol';
        if (list?.localName !== type) {
          list = document.createElement(type);
          content.append(list);
        }
        const entry = document.createElement('li');
        entry.append(richInline(item[2]));
        list.append(entry);
      } else {
        list = undefined;
        if (line.trim()) paragraph.push(line);
        else flushParagraph();
      }
    }
    flushParagraph();
    return content;
  }

  function replaceText(element, keys, fields) {
    const rollovers = element.querySelectorAll(':scope > .btn-animate-y > span, :scope > .link-strong, :scope > .btn-ellipse-inner > span');
    const rich = element.dataset.cmsFormat === 'inline';
    for (const target of rollovers.length ? rollovers : [element]) {
      const textNodes = [...target.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.data.trim());
      if (!textNodes.length && keys.length === 1 && typeof fields[keys[0]] === 'string') {
        target.prepend(rich ? richInline(fields[keys[0]]) : fields[keys[0]]);
      }
      textNodes.forEach((node, index) => {
        const value = fields[keys[index]];
        if (typeof value !== 'string') return;
        const text = node.data.match(/^\s*/)[0] + value + node.data.match(/\s*$/)[0];
        if (rich) node.replaceWith(richInline(text));
        else node.data = text;
      });
    }
  }

  function replaceCombinedText(fields) {
    document.querySelectorAll('[data-cms-combined]').forEach(element => {
      const value = fields[element.dataset.cmsCombined];
      if (typeof value !== 'string') return;
      const emphasis = element.dataset.cmsCombinedEmphasis;
      const link = element.hasAttribute('data-cms-combined-link') ? element.querySelector('a') : null;
      element.replaceChildren(richInline(value, { emphasis, link }));
    });
  }

  function applyHomePresentation(fields) {
    const pages = [root.pathname, new URL('index.html', root).pathname];
    document.querySelectorAll('[data-cms-visible]').forEach(element => {
      const value = fields[element.dataset.cmsVisible];
      if (value === 'true' || value === 'false') element.hidden = value === 'false';
    });
    document.querySelectorAll('a[href*="#"]').forEach(link => {
      const url = new URL(link.href, root);
      if (!url.hash || url.origin !== root.origin || !pages.includes(url.pathname)) return;
      let section;
      try { section = document.getElementById(decodeURIComponent(url.hash.slice(1))); } catch { return; }
      if (section?.closest('[data-cms-visible][hidden]')) {
        const item = link.closest('.inner-nav li') ?? link;
        item.setAttribute('data-cms-hidden-link', '');
        item.hidden = true;
      }
    });
    document.querySelectorAll('[data-cms-color], [data-cms-font-size]').forEach(element => {
      const color = fields[element.dataset.cmsColor];
      if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) element.style.color = color;
      const size = Number(fields[element.dataset.cmsFontSize]);
      if (Number.isInteger(size) && size >= 10 && size <= 120) {
        const min = Math.max(10, Math.round(size * 0.64));
        element.style.fontSize = `clamp(${min}px, ${(size / 12).toFixed(2)}vw, ${size}px)`;
        element.style.overflowWrap = 'anywhere';
      }
    });
  }

  function createTestimony(body, author, detail) {
    if (typeof body !== 'string' || !body.trim() || typeof author !== 'string' || !author.trim()) return null;
    const figure = document.createElement('figure');
    figure.className = 'testimony';
    const blockquote = document.createElement('blockquote');
    blockquote.textContent = `“${body.trim()}”`;
    const caption = document.createElement('figcaption');
    caption.textContent = author.trim();
    if (typeof detail === 'string' && detail.trim()) {
      const detailText = document.createElement('span');
      detailText.textContent = detail.trim();
      caption.append(detailText);
    }
    figure.append(blockquote, caption);
    return figure;
  }

  function renderTestimonials(fields) {
    document.querySelectorAll('[data-cms-testimonials]').forEach(grid => {
      grid.querySelectorAll('[data-cms-generated-testimony]').forEach(figure => figure.remove());
      const fieldGroup = grid.dataset.cmsTestimonials || 'testimonios';
      for (let index = 1; index <= 3; index += 1) {
        const prefix = `${fieldGroup}.testimonio-${index}`;
        const figure = createTestimony(fields[`${prefix}.cita`], fields[`${prefix}.nombre`], fields[`${prefix}.detalle`]);
        if (!figure) continue;
        figure.setAttribute('data-cms-generated-testimony', '');
        grid.append(figure);
      }
      grid.hidden = !grid.children.length;
      const scope = grid.closest('[data-testimonials-scope], section') || grid.parentElement;
      const pending = scope?.querySelector('[data-cms-testimonials-pending], #testimonials-pending');
      if (pending) pending.hidden = !grid.hidden;
    });
  }

  function prepareAnnouncements(fields) {
    const list = document.querySelector('[data-announcements]');
    const template = list?.firstElementChild;
    if (!template) return;

    const order = fields['avisos.orden'];
    if (typeof order !== 'string' && !Object.keys(fields).some(key => key.startsWith('avisos.item.campana.'))) return;
    const ids = new Set((order ?? 'campana').split(',').filter(id => /^[a-z0-9-]{1,40}$/.test(id)));
    const cards = [];
    for (const id of ids) {
      const prefix = `avisos.item.${id}.`;
      if (fields[`${prefix}visible`] === 'false') continue;

      const card = template.cloneNode(true);
      const title = card.querySelector('h4');
      title.id = `announcement-title-${id}`;
      card.setAttribute('aria-labelledby', title.id);
      for (const binding of ['data-cms-text', 'data-cms-rich', 'data-cms-src', 'data-cms-alt']) {
        for (const node of card.querySelectorAll(`[${binding}]`)) {
          const legacyKey = node.getAttribute(binding);
          const key = prefix + legacyKey.slice('avisos.'.length);
          const fallback = id === 'campana' ? fields[legacyKey] : '';
          if (fields[key] === undefined && typeof fallback === 'string') fields[key] = fallback;
          node.setAttribute(binding, key);
        }
      }
      cards.push(card);
    }
    list.replaceChildren(...cards);
  }

  function finishAnnouncements() {
    const list = document.querySelector('[data-announcements]');
    if (!list) return;
    for (const card of [...list.children]) {
      const title = card.querySelector('h4');
      if (!title.textContent.trim()) {
        card.remove();
        continue;
      }
      const details = card.querySelector('.announcement-details');
      const copy = details.querySelector('.announcement-details-copy');
      const poster = details.querySelector('.announcement-image img');
      if (!copy.hasChildNodes() && !poster.hasAttribute('src')) {
        details.remove();
        continue;
      }
      const action = details.querySelector('summary [data-cms-text]');
      if (!action.textContent.trim()) action.textContent = 'Ver detalles';
    }
    if (!list.childElementCount) list.closest('.general-announcements').hidden = true;
  }

  function removeMediaBinding(element, attribute, pictures) {
    if (attribute === 'href') {
      if (!element.hasAttribute('data-cms-clear-href')) return;
      element.removeAttribute('href');
      if (element.dataset.cmsClearHref === 'hide') element.setAttribute('data-cms-media-removed', '');
      return;
    }
    if (attribute === 'content' && element.getAttribute('property') === 'og:image') {
      element.remove();
      return;
    }
    if (!['src', 'srcset', 'poster'].includes(attribute)) return;
    element.removeAttribute(attribute);
    if (attribute === 'poster') return;

    const picture = element.closest('picture');
    if (picture) {
      pictures.add(picture);
      return;
    }
    if (attribute === 'srcset' || element.localName === 'source') return;
    if (element instanceof HTMLMediaElement) {
      element.querySelectorAll('source[src]').forEach(source => source.removeAttribute('src'));
      element.load();
    }
    element.setAttribute('data-cms-media-removed', '');
    element.closest('[data-cms-media-container]')?.setAttribute('data-cms-media-removed', '');
  }

  function updatePicture(picture, cleanups) {
    if (picture.querySelector('img[src], img[srcset]')) return;
    const sources = [...picture.querySelectorAll('source[srcset]')].map(source => (
      source.media ? window.matchMedia(source.media) : null
    ));
    const syncVisibility = () => {
      picture.toggleAttribute('data-cms-media-removed', !sources.some(query => !query || query.matches));
    };
    const originallyRemoved = picture.hasAttribute('data-cms-media-removed');
    syncVisibility();
    sources.forEach(query => query?.addEventListener('change', syncVisibility));
    cleanups?.push(() => {
      sources.forEach(query => query?.removeEventListener('change', syncVisibility));
      picture.toggleAttribute('data-cms-media-removed', originallyRemoved);
    });
  }

  function apply(page, cleanups) {
    if (typeof page.title === 'string' && page.title.trim()) document.title = page.title;
    const fields = page.fields && typeof page.fields === 'object' ? { ...page.fields } : {};
    const missionKey = 'sobre-nosotros.parrafo-5';
    if (slug === 'home' && typeof fields[missionKey] === 'string') {
      // Older mission text included the summary that now has its own field.
      fields[missionKey] = fields[missionKey].replace(/ \(Conectar - Formar - Enviar\)\.\s*$/, '.');
    }
    if (slug === 'home') {
      for (const key of ['registro.titulo', 'registro.texto-acceso', 'sobre-nosotros.texto-video']) {
        if (typeof fields[key] === 'string' && !fields[key].trim()) delete fields[key];
      }
      prepareAnnouncements(fields);
    }
    const changedSplits = [];
    for (const [element, { children, keys }] of splitTemplates) {
      if (!element.classList.contains('splitting') || !keys.some(key => typeof fields[key] === 'string')) continue;
      element.replaceChildren(...children.map(node => node.cloneNode(true)));
      changedSplits.push(element);
    }

    document.querySelectorAll('[data-cms-text]').forEach(element => replaceText(element, element.dataset.cmsText.split(' '), fields));
    replaceCombinedText(fields);
    const pictures = new Set();
    for (const attribute of ['src', 'srcset', 'alt', 'href', 'poster', 'content', 'aria-label']) {
      const binding = `data-cms-${attribute}`;
      document.querySelectorAll(`[${binding}]`).forEach(element => {
        const value = fields[element.getAttribute(binding)];
        const isUrl = ['src', 'srcset', 'href', 'poster'].includes(attribute) || element.getAttribute('property') === 'og:image';
        const content = isUrl ? publicUrl(value, attribute === 'href') : value;
        if (attribute === 'src' && element instanceof HTMLImageElement && element.srcset && !element.hasAttribute('data-cms-srcset')) {
          const original = new URL(element.getAttribute('src') ?? '', document.baseURI);
          const replacement = content ? new URL(content) : null;
          // Static candidates belong to the original photo, not to a CMS replacement.
          if (value === '' || (replacement && (replacement.origin !== original.origin || replacement.pathname !== original.pathname))) {
            element.removeAttribute('srcset');
          }
        }
        if (isUrl && value === '') {
          removeMediaBinding(element, attribute, pictures);
          return;
        }
        if (typeof content === 'string') element.setAttribute(attribute, content);
      });
    }
    pictures.forEach(picture => updatePicture(picture, cleanups));

    for (const property of ['background', 'background-mobile']) {
      const binding = `data-cms-${property}`;
      document.querySelectorAll(`[${binding}]`).forEach(element => {
        const value = fields[element.getAttribute(binding)];
        const url = publicUrl(value);
        if (value === '') element.style.setProperty(`--cms-${property}`, 'none');
        else if (url) element.style.setProperty(`--cms-${property}`, `url(${JSON.stringify(url)})`);
      });
    }
    document.querySelectorAll('[data-cms-rich]').forEach(element => {
      const value = fields[element.dataset.cmsRich];
      if (typeof value === 'string') element.replaceChildren(richBlocks(value));
    });
    if (slug === 'home') {
      applyHomePresentation(fields);
      finishAnnouncements();
    }

    changedSplits.forEach(target => window.Splitting?.({ target, force: true }));
    renderTestimonials(fields);
    return fields;
  }

  document.querySelectorAll('[data-splitting]').forEach(element => {
    const bindings = '[data-cms-text], [data-cms-combined]';
    const editable = [...element.querySelectorAll(bindings)];
    if (element.matches(bindings)) editable.push(element);
    const keys = editable.flatMap(node => [
      ...(node.dataset.cmsText?.split(' ') ?? []),
      ...(node.dataset.cmsCombined ? [node.dataset.cmsCombined] : [])
    ]);
    if (keys.length) splitTemplates.set(element, { children: [...element.childNodes].map(node => node.cloneNode(true)), keys });
  });

  function protectPreview() {
    const referrer = document.createElement('meta');
    referrer.name = 'referrer';
    referrer.content = 'no-referrer';
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "script-src 'self'; connect-src 'self'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; frame-src 'none'; object-src 'none'; form-action 'none'";
    document.head.append(referrer, policy);
    document.documentElement.style.overflowAnchor = 'none';

    function guardLink(event) {
      const link = event.target instanceof Element ? event.target.closest('a[href], area[href]') : null;
      if (!link) return;
      const target = link.getAttribute('target')?.toLowerCase();
      const href = link.getAttribute('href');
      const sameFrame = event.type === 'click' && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
        && !link.hasAttribute('download') && (!target || target === '_self');
      if (sameFrame && href.startsWith('#')) return;
      event.preventDefault();
      if (!sameFrame) return;
      try {
        const url = new URL(href, document.baseURI);
        if (url.origin === location.origin && url.pathname === location.pathname
            && (!url.search || url.search === location.search) && url.hash) location.hash = url.hash;
      } catch { /* Invalid destinations are inert too. */ }
    }
    document.addEventListener('click', guardLink, true);
    document.addEventListener('auxclick', guardLink, true);
    document.addEventListener('submit', event => {
      if (event.target.method === 'dialog') return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  function restorePreview(mutations) {
    // Reattach the original nodes so their public event listeners stay in place.
    for (let i = mutations.length - 1; i >= 0; i -= 1) {
      const { type, target, attributeName, oldValue, addedNodes, removedNodes, nextSibling } = mutations[i];
      if (type === 'attributes') {
        if (oldValue === null) target.removeAttribute(attributeName);
        else target.setAttribute(attributeName, oldValue);
      } else if (type === 'characterData') {
        target.data = oldValue;
      } else {
        for (const node of addedNodes) {
          if (node.parentNode === target) node.remove();
        }
        const next = nextSibling?.parentNode === target ? nextSibling : null;
        for (const node of removedNodes) target.insertBefore(node, next);
      }
    }
  }

  function installPreview() {
    protectPreview();
    const origin = location.origin;
    const post = (type, values = {}) => window.parent.postMessage({ type, slug, ...values }, origin);
    const status = state => post('altar:preview-status', { state });
    let previousMutations = [];
    let cleanups = [];
    let previousContent;
    let selected = null;
    let lastFocusRequest;
    let scrollPending = false;
    let viewportWidth = window.innerWidth;
    let resizeTimer;

    function render(message, selector) {
      const fields = Object.fromEntries(Object.entries(message.fields).filter(([, value]) => typeof value === 'string'));
      const content = JSON.stringify([message.title, fields, selector]);
      if (content === previousContent) return;
      const openAnnouncements = new Set([...document.querySelectorAll('[data-announcements] details[open]')].map(details =>
        details.closest('article')?.getAttribute('aria-labelledby')?.replace(/^announcement-title$/, 'announcement-title-campana')));
      cleanups.forEach(cleanup => cleanup());
      cleanups = [];
      restorePreview(previousMutations);
      previousContent = undefined;
      const observer = new MutationObserver(() => {});
      observer.observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true
      });
      try {
        const applied = apply({ title: message.title, fields }, cleanups);
        document.dispatchEvent(new CustomEvent('altar:cms-preview-update', { detail: { fields: applied, selector } }));
        document.querySelectorAll('[data-announcements] details').forEach(details => {
          const id = details.closest('article')?.getAttribute('aria-labelledby')?.replace(/^announcement-title$/, 'announcement-title-campana');
          if (openAnnouncements.has(id)) details.open = true;
        });
        previousContent = content;
      } finally {
        previousMutations = observer.takeRecords();
        observer.disconnect();
        if (previousContent === undefined) {
          cleanups.forEach(cleanup => cleanup());
          cleanups = [];
          restorePreview(previousMutations);
          previousMutations = [];
        }
      }
    }

    function reportSelection() {
      if (!selected) return status('shown');
      let section;
      try { section = document.querySelector(selected); } catch { return status('unavailable'); }
      if (!section) return status('unavailable');
      if (section.closest('[hidden]') || !section.getClientRects().length) return status('hidden');
      if (scrollPending) {
        const margin = Number.parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
        window.scrollTo({ top: window.scrollY + section.getBoundingClientRect().top - margin, behavior: 'instant' });
        scrollPending = false;
      }
      status('shown');
    }

    window.addEventListener('resize', () => {
      if (viewportWidth === window.innerWidth) return;
      viewportWidth = window.innerWidth;
      window.clearTimeout(resizeTimer);
      if (!selected) return;
      resizeTimer = window.setTimeout(() => {
        scrollPending = Boolean(selected);
        if (scrollPending) reportSelection();
      }, 100);
    });

    window.addEventListener('message', event => {
      const message = event.data;
      if (event.source !== window.parent || event.origin !== origin || message?.type !== 'altar:preview-update'
          || message.slug !== slug || typeof message.title !== 'string' || !message.fields
          || typeof message.fields !== 'object' || Array.isArray(message.fields)) return;
      const selector = typeof message.selector === 'string' && message.selector.trim() ? message.selector : null;
      const focusRequested = Number.isSafeInteger(message.focusRequest) && message.focusRequest !== lastFocusRequest;
      if (focusRequested) lastFocusRequest = message.focusRequest;
      if (selector !== selected || focusRequested) scrollPending = Boolean(selector);
      if (selector !== selected) {
        selected = selector;
        document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
      }
      try {
        render(message, selector);
        reportSelection();
      } catch {
        status('unavailable');
      }
    });
    const announce = () => requestAnimationFrame(() => post('altar:preview-ready'));
    if (document.readyState === 'loading' || document.readyState === 'interactive') {
      document.addEventListener('DOMContentLoaded', announce, { once: true });
    } else announce();
  }

  async function readPublic(route) {
    if (!['http:', 'https:'].includes(root.protocol)) return null;
    try {
      const response = await fetch(new URL(route, root), {
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000)
      });
      return response.ok && response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    } catch { return null; }
  }

  async function loadCommunityTestimonials(section) {
    const result = await readPublic('api/public/testimonials');
    if (!Array.isArray(result?.testimonials)) return;
    const figures = result.testimonials.map(entry => {
      const author = typeof entry?.author === 'string' ? entry.author.trim() : '';
      return createTestimony(entry?.body, author || 'Anónimo', entry?.detail);
    }).filter(Boolean);
    if (!figures.length) return;
    const [featured, ...additionalFigures] = figures;
    const list = section.querySelector('.stories-testimonials');
    list.append(featured);
    if (additionalFigures.length) {
      const more = document.createElement('details');
      more.className = 'stories-more';
      const summary = document.createElement('summary');
      summary.textContent = 'Más testimonios';
      const additional = document.createElement('div');
      additional.append(...additionalFigures);
      more.append(summary, additional);
      list.append(more);
    }
    list.hidden = false;
    section.querySelector('.stories-status').hidden = true;
  }

  const ready = preview ? Promise.resolve({}) : readPublic(`api/public/pages/${slug}`)
    .then(result => result?.page?.slug === slug ? apply(result.page) : {})
    .catch(() => ({}));
  window.ALTAR_CMS = { ready, publicUrl, preview };
  if (preview) installPreview();

  const communityTestimonials = document.querySelector('[data-community-testimonials]');
  if (communityTestimonials) void loadCommunityTestimonials(communityTestimonials);

  const storyForm = document.querySelector('.stories-form');
  storyForm?.addEventListener('submit', event => {
    const message = storyForm.elements.namedItem('text');
    message.value = message.value.trim();
    if (message.value) return;
    event.preventDefault();
    message.reportValidity();
  });

  const intranetLink = document.querySelector('[data-intranet-link]');
  if (intranetLink) {
    if (preview) intranetLink.hidden = false;
    else readPublic('api/health').then(result => {
      if (result?.status === 'ok') intranetLink.hidden = false;
    });
  }
})();
