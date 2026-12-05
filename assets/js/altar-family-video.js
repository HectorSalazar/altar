(() => {
  'use strict';

  const trigger = document.querySelector('[data-family-video]');
  const dialog = document.getElementById('family-video-dialog');
  if (!trigger) return;
  if (!dialog?.showModal) {
    trigger.removeAttribute('data-altar-opening-pending');
    return;
  }

  const youtube = document.querySelector('[data-family-youtube]');
  const opening = window.ALTAR_VIDEO_OPENING?.(trigger);
  const finishIntro = opening?.finish ?? (() => trigger.removeAttribute('data-altar-opening-pending'));
  const play = trigger.querySelector('.family-video-play');
  const player = dialog.querySelector('[data-family-player]');
  const status = dialog.querySelector('[data-family-status]');
  const external = dialog.querySelector('[data-family-external]');
  const defaultVideo = trigger.href;
  const oldCoverImages = new Set([
    'assets/images/altar-intro-final.webp',
    'assets/images/altar-presentation-poster.webp'
  ].map(path => new URL(path, document.baseURI).href));

  function youtubeId(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      let id;
      if (url.hostname === 'youtu.be' && parts.length === 1) {
        [id] = parts;
      } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
        if (url.pathname === '/watch') id = url.searchParams.get('v');
        else if (['embed', 'shorts', 'live'].includes(parts[0]) && parts.length === 2) id = parts[1];
      } else if (['youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(url.hostname) && parts[0] === 'embed' && parts.length === 2) {
        id = parts[1];
      }
      return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function videoSource() {
    const href = trigger.getAttribute('href');
    if (!href) return null;
    const url = new URL(href, document.baseURI);
    if (url.username || url.password) return defaultVideo;
    if (url.origin === location.origin && ['http:', 'https:', 'file:'].includes(url.protocol)) return url.href;
    return url.protocol === 'https:' && /\.(?:mp4|webm)$/i.test(url.pathname) ? url.href : defaultVideo;
  }

  function prepareSources(fields, preview = false) {
    const id = youtubeId(youtube?.getAttribute('href'));
    const configuredSource = videoSource();
    const src = preview && configuredSource && new URL(configuredSource).origin !== location.origin ? null : configuredSource;
    const image = window.ALTAR_CMS?.publicUrl(fields?.['sobre-nosotros.imagen'] ?? trigger.dataset.familyPoster);
    const poster = image && !oldCoverImages.has(image) ? image : null;
    if (id && !src) trigger.href = `https://www.youtube.com/watch?v=${id}`;
    if (preview) {
      if (src) {
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-controls', dialog.id);
      } else {
        trigger.removeAttribute('aria-haspopup');
        trigger.removeAttribute('aria-controls');
      }
      play.hidden = !id && !src;
      finishIntro();
      trigger.removeAttribute('data-altar-opening-pending');
    } else if (!id && !src) {
      trigger.removeAttribute('aria-haspopup');
      trigger.removeAttribute('aria-controls');
      play.hidden = true;
      finishIntro();
    } else if (opening) {
      opening.observe();
    } else {
      finishIntro();
    }
    return { id, src, poster };
  }
  let sources = Promise.resolve(window.ALTAR_CMS?.ready).then(fields => prepareSources(fields, window.ALTAR_CMS?.preview));
  document.addEventListener('altar:cms-preview-update', event => {
    sources = Promise.resolve(prepareSources(event.detail.fields, true));
  });

  async function openVideo(event) {
    const preview = window.ALTAR_CMS?.preview;
    if ((event.defaultPrevented && !preview) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || dialog.open) return;
    event.preventDefault();
    finishIntro();
    const { id, src, poster } = await sources;
    if ((!src && (!id || preview)) || dialog.open) return;
    status.hidden = true;
    external.hidden = true;
    dialog.showModal();

    if (id && !preview) {
      const frame = document.createElement('iframe');
      frame.title = 'Video de presentación de ALTAR en YouTube';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
      player.append(frame);
      external.href = `https://www.youtube.com/watch?v=${id}`;
      external.hidden = false;
      return;
    }

    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    if (poster) video.poster = poster;
    video.addEventListener('error', () => { status.hidden = false; }, { once: true });
    video.src = src;
    player.append(video);
    video.play().catch(() => {});
  }

  trigger.addEventListener('focus', finishIntro, { once: true });
  trigger.addEventListener('click', openVideo);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    const video = player.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    player.replaceChildren();
    trigger.focus({ preventScroll: true });
  });
})();
