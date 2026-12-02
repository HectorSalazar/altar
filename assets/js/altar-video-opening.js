(() => {
  'use strict';

  window.ALTAR_VIDEO_OPENING = frame => {
    const clip = frame.querySelector('[data-altar-opening-src]');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listeners = new AbortController();
    let observer;
    let deadline;
    let fade;
    let finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      observer?.disconnect();
      listeners.abort();
      window.clearTimeout(deadline);
      frame.removeAttribute('data-altar-opening-pending');
      frame.removeAttribute('data-altar-opening-active');
      fade?.cancel();
      if (clip?.hasAttribute('src')) {
        clip.pause();
        clip.removeAttribute('src');
        clip.load();
      }
    }

    function reveal() {
      if (finished || fade) return;
      window.clearTimeout(deadline);
      if (!frame.hasAttribute('data-altar-opening-active') || motion.matches || typeof clip.animate !== 'function') {
        finish();
        return;
      }
      fade = clip.animate([
        { opacity: 1, filter: 'blur(0)' },
        { opacity: 0, filter: 'blur(4px)' }
      ], { duration: 650, easing: 'ease-in-out', fill: 'forwards' });
      fade.finished.then(finish, finish);
    }

    function observe() {
      if (finished || observer) return;
      const pending = frame.hasAttribute('data-altar-opening-pending');
      if (!clip?.dataset.altarOpeningSrc || motion.matches || !('IntersectionObserver' in window) ||
          (pending && getComputedStyle(frame, '::after').opacity !== '1')) {
        finish();
        return;
      }
      if (pending) frame.dataset.altarOpeningPending = 'observing';

      const { signal } = listeners;
      clip.addEventListener('playing', () => {
        frame.setAttribute('data-altar-opening-active', '');
        frame.removeAttribute('data-altar-opening-pending');
      }, { once: true, signal });
      clip.addEventListener('timeupdate', () => {
        if (clip.currentTime >= 2.7) reveal();
      }, { signal });
      clip.addEventListener('ended', reveal, { once: true, signal });
      clip.addEventListener('error', reveal, { once: true, signal });
      motion.addEventListener('change', () => {
        if (motion.matches) finish();
      }, { signal });

      observer = new IntersectionObserver(entries => {
        if (finished) return;
        const entry = entries.at(-1);
        if (clip.hasAttribute('src')) {
          if (!entry.isIntersecting) finish();
          return;
        }
        if (entry.intersectionRatio < .5 || document.hidden) return;
        clip.muted = true;
        clip.src = clip.dataset.altarOpeningSrc;
        deadline = window.setTimeout(reveal, 3000);
        clip.play().catch(reveal);
      }, { threshold: [0, .5] });
      observer.observe(frame);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || clip.hasAttribute('src')) return;
        observer.unobserve(frame);
        observer.observe(frame);
      }, { signal });
    }

    return { observe, finish };
  };
})();
