import { createElement, ExternalLink, Maximize, Share } from 'lucide';
import { mountPDF } from './pdf-viewer.js';
import { mountVideo } from './video-player.js';
import { videoActionForKey } from '../../lib/video-keys.cjs';
import { registerWheelZoom } from './wheel-zoom.js';

function button(label, action, content = label) {
  const control = document.createElement('button');
  control.type = 'button';
  if (typeof content === 'string') control.textContent = content;
  else {
    const icon = createElement(content);
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    control.append(icon);
  }
  control.title = label;
  control.setAttribute('aria-label', label);
  control.onclick = action;
  return control;
}

export function mountViewer(host, file, { source, external, adjacent, mobile, close }) {
  const controller = new AbortController(), { signal } = controller;
  const root = document.createElement('section');
  root.className = `file-viewer viewer-${file.viewer}`;
  root.tabIndex = -1;
  root.setAttribute('aria-label', `${file.viewer === 'pdf' ? 'PDF' : file.viewer} viewer · ${file.name}`);
  const tools = document.createElement('div');
  tools.className = 'viewer-tools';
  const heading = document.createElement('p');
  heading.className = 'viewer-status';
  heading.setAttribute('role', 'status');
  heading.textContent = 'Loading preview…';
  root.append(tools, heading);
  host.append(root);

  let handleKey, player, objectURL;
  const isFullscreen = () => root.contains(document.fullscreenElement)
    || root.classList.contains('viewer-fullscreen') || player?.video.webkitDisplayingFullscreen;
  const error = message => {
    if (signal.aborted) return;
    heading.hidden = false;
    heading.textContent = message;
  };
  function leaveFullscreen() {
    root.classList.remove('viewer-fullscreen');
    if (root.contains(document.fullscreenElement)) document.exitFullscreen().catch(() => {});
    if (player?.video.webkitDisplayingFullscreen) player.video.webkitExitFullscreen?.();
  }
  const exitFullscreen = () => isFullscreen() ? leaveFullscreen() : false;
  const toggleFullscreen = async () => {
    if (exitFullscreen() !== false) return;
    try {
      if (root.requestFullscreen) { await root.requestFullscreen(); if (signal.aborted) leaveFullscreen(); return; }
    } catch {}
    if (signal.aborted) return;
    try {
      if (player?.video.webkitEnterFullscreen) { player.video.webkitEnterFullscreen(); return; }
    } catch {}
    root.classList.add('viewer-fullscreen');
  };

  function viewerActions() {
    const actions = document.createElement('div');
    actions.className = 'viewer-actions';
    const compact = file.viewer === 'pdf';
    const systemIcon = mobile ? Share : ExternalLink;
    actions.append(button('Fullscreen', toggleFullscreen, compact ? Maximize : undefined),
      button(mobile ? 'Open or share' : 'Open in system app', external, compact ? systemIcon : undefined));
    tools.append(actions);
  }

  if (file.viewer === 'pdf') {
    tools.classList.add('pdf-toolbar');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'PDF controls');
    viewerActions();
    mountPDF(root, file, { signal, heading, tools, setKeyHandler: fn => { handleKey = fn; }, button })
      .catch(failure => error(`PDF preview unavailable. ${failure.message}`));
  } else {
    if (file.bytes) objectURL = URL.createObjectURL(new Blob([file.bytes], { type: file.mime }));
    const url = source || objectURL;
    if (url && file.viewer === 'video') {
      player = mountVideo(root, tools, heading, url, file, { button, close, error, external, mobile, signal, toggleFullscreen, exitFullscreen });
    } else {
      viewerActions();
      if (!url) error('This file is too large for the browser preview. Use Open or share.');
      else handleKey = mountImage(root, tools, url, file, heading, error, adjacent, signal);
    }
  }

  function runKeyAction(id) {
    if (player) return player.runKeyAction(id);
    return file.viewer === 'video' && id === 'video-close' && close && close() !== false ? id : false;
  }
  return {
    root,
    runKeyAction,
    handleKey(event) {
      if (player) return player.handleKey(event);
      if (file.viewer === 'video' && !event.repeat && videoActionForKey(event) === 'video-close') return runKeyAction('video-close');
      if (event.key === 'Escape' && isFullscreen()) { leaveFullscreen(); return true; }
      if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && file.viewer !== 'pdf') {
        if (!event.repeat) toggleFullscreen();
        return true;
      }
      return handleKey?.(event);
    },
    hide() { player?.video.pause(); leaveFullscreen(); },
    dispose() {
      controller.abort();
      const video = player?.video;
      if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
      leaveFullscreen();
      if (objectURL) URL.revokeObjectURL(objectURL);
      root.remove();
    },
  };
}

function mountImage(root, tools, url, file, heading, error, adjacent, signal) {
  const stage = document.createElement('div');
  stage.className = 'image-stage';
  const frame = document.createElement('div');
  frame.className = 'image-frame';
  const image = document.createElement('img');
  image.alt = file.name;
  image.draggable = false;
  frame.append(image); stage.append(frame); root.append(stage);
  const previous = button('Previous image', () => step(-1), '←');
  const next = button('Next image', () => step(1), '→');
  previous.disabled = next.disabled = true;
  const zoom = button('Actual size', () => layout(manualScale == null ? 1 : null), 'Fit');
  const dimensions = document.createElement('span');
  dimensions.className = 'viewer-dimensions';
  const imageTools = [
    previous, next, button('Zoom out', () => changeZoom(-1), '−'), zoom,
    button('Zoom in', () => changeZoom(1), '+'), button('Rotate left', () => rotate(-90), '↶'),
    button('Rotate right', () => rotate(90), '↷'), dimensions,
  ];
  tools.prepend(...imageTools);

  let angle = 0, manualScale = null, scale = 1, neighbors = [], changing = false;
  const sideways = () => angle % 180 !== 0;
  const width = () => sideways() ? image.naturalHeight : image.naturalWidth;
  const height = () => sideways() ? image.naturalWidth : image.naturalHeight;
  const fitScale = () => Math.min(stage.clientWidth / width(), stage.clientHeight / height());
  function layout(value = manualScale, pointer) {
    if (!image.naturalWidth || !stage.clientWidth || !stage.clientHeight) return;
    const before = frame.getBoundingClientRect();
    const old = scale;
    manualScale = value;
    scale = value ?? fitScale();
    frame.style.width = `${width() * scale}px`;
    frame.style.height = `${height() * scale}px`;
    image.style.width = `${image.naturalWidth * scale}px`;
    image.style.height = `${image.naturalHeight * scale}px`;
    image.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
    zoom.textContent = value == null ? 'Fit' : `${Math.round(scale * 100)}%`;
    const label = value == null ? 'Actual size' : 'Fit image';
    zoom.title = label;
    zoom.setAttribute('aria-label', label);
    if (pointer && old) {
      const after = frame.getBoundingClientRect(), factor = scale / old;
      const unit = stage.getBoundingClientRect().width / stage.offsetWidth;
      stage.scrollLeft += (after.left - pointer.clientX + (pointer.clientX - before.left) * factor) / unit;
      stage.scrollTop += (after.top - pointer.clientY + (pointer.clientY - before.top) * factor) / unit;
    }
  }
  function changeZoom(direction, pointer) {
    const fit = fitScale();
    const floor = Math.min(.05, fit), ceiling = Math.max(16, fit * 2);
    layout(Math.max(floor, Math.min(ceiling, scale * 1.25 ** direction)), pointer);
  }
  function rotate(delta) {
    angle = (angle + delta + 360) % 360;
    layout();
  }
  async function step(direction) {
    const filename = neighbors[direction < 0 ? 0 : 1];
    if (!filename || changing) return;
    changing = true;
    try { await adjacent.open(filename); }
    catch (failure) { error(failure.message); }
    finally { changing = false; }
  }
  adjacent.list().then(paths => {
    if (signal.aborted) return;
    neighbors = paths;
    previous.disabled = !paths[0]; next.disabled = !paths[1];
  }).catch(() => {});
  registerWheelZoom(stage, changeZoom);
  const observer = new ResizeObserver(() => layout());
  observer.observe(stage);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  image.onload = () => {
    heading.hidden = true;
    dimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
    layout();
  };
  image.onerror = () => error('This image could not be displayed here. Try opening it in another app.');
  image.src = url;

  let pan;
  stage.onpointerdown = event => {
    if (event.pointerType === 'touch' || event.button !== 0 || !image.contains(event.target)
      || (stage.scrollWidth <= stage.clientWidth && stage.scrollHeight <= stage.clientHeight)) return;
    const unit = stage.getBoundingClientRect().width / stage.offsetWidth;
    pan = { x: event.clientX + stage.scrollLeft * unit, y: event.clientY + stage.scrollTop * unit, unit };
    stage.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = event => {
    if (!pan) return;
    stage.scrollLeft = (pan.x - event.clientX) / pan.unit;
    stage.scrollTop = (pan.y - event.clientY) / pan.unit;
  };
  stage.onlostpointercapture = () => { pan = null; };

  return event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowRight': {
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        if (event.shiftKey) stage.scrollLeft += direction * 60;
        else if (!event.repeat) step(direction);
        break;
      }
      case 'ArrowUp': case 'ArrowDown':
        stage.scrollTop += event.key === 'ArrowUp' ? -60 : 60; break;
      case 'PageUp': case 'PageDown':
        stage.scrollTop += (event.key === 'PageUp' ? -.9 : .9) * stage.clientHeight; break;
      case '+': case '=': changeZoom(1); break;
      case '-': changeZoom(-1); break;
      case '0': layout(null); break;
      case '1': layout(1); break;
      case 'r': rotate(90); break;
      case 'R': rotate(-90); break;
      default: return false;
    }
    return true;
  };
}
