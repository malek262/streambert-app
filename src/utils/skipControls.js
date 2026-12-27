// Keep keyboard playback available when focus is inside a provider's frame.
// Only the local player page draws controls. It also handles its own keys.
export const SKIP_CONTROLS_JS = `
(function() {
  if (window.__removeSkipControls || document.body?.hasAttribute('data-streambert-player')) return;
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented) return;
    if (![' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    if (document.activeElement?.matches('input, textarea, select, button, a, [role="button"], [contenteditable="true"]')) return;
    const v = document.querySelector('video');
    if (!v) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === ' ') {
      if (v.paused) v.play();
      else v.pause();
    } else if (e.key === 'ArrowLeft') {
      v.currentTime = Math.max(0, v.currentTime - 10);
    } else {
      v.currentTime = Math.min(v.duration || Infinity, v.currentTime + 10);
    }
  }
  document.addEventListener('keydown', onKey, true);
  window.__removeSkipControls = function() {
    document.removeEventListener('keydown', onKey, true);
    delete window.__removeSkipControls;
  };
})();
`;

export const REMOVE_SKIP_CONTROLS_JS = `window.__removeSkipControls?.()`;

/** The same keyboard shortcuts when focus is outside the guest frame. */
export function skipKeyAction(event) {
  if (!event || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.key === " " || event.key === "Spacebar") return "play-pause";
  if (event.key === "ArrowLeft") return "back";
  if (event.key === "ArrowRight") return "forward";
  return null;
}

/** True when the key belongs to a control the viewer is typing in or using. */
export function isInteractiveTarget(target) {
  try {
    return !!target?.matches?.(
      'input, textarea, select, [contenteditable="true"], button, a, [role="button"]',
    );
  } catch {
    return false;
  }
}
