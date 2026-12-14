import { songStart, youtubeVideoId } from '../../lib/levels.cjs';
import { mountSongPicker } from '../../lib/song-picker.mjs';

function songThumbnail(track) {
  if (track.asset) return `../../share/yhwh/assets/songs/${track.asset.replace(/\.[^.]+$/, '.jpg')}`;
  const id = youtubeVideoId(track.song);
  if (id) return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

export function mountSongMedia(host, { playlist, current, close, videoURL, pauseAudio, notice }) {
  host.classList.add('song-media-view');
  host.innerHTML = `<div class="song-media">
    <header class="song-media-header"><button type="button">← Back</button><h2 tabindex="-1"></h2></header>
    <div class="song-media-player"></div>
  </div>`;
  host.querySelector('button').onclick = close;
  host.onkeydown = event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    close();
  };

  const heading = host.querySelector('h2');
  const player = host.querySelector('.song-media-player');
  let track = playlist.find(song => song.id === current) ?? playlist[0];
  let visible = false;

  function clearPlayer() {
    const video = player.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    player.replaceChildren();
  }

  function showVideo(autoplay) {
    clearPlayer();
    heading.textContent = track.label;
    if (track.asset) {
      const video = document.createElement('video');
      video.controls = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.disableRemotePlayback = true;
      video.poster = songThumbnail(track);
      video.setAttribute('aria-label', track.label);
      const failure = `Could not play ${track.label}.`;
      video.onerror = () => { if (video.isConnected) notice(failure); };
      player.append(video);
      videoURL(track.id).then(url => {
        if (!video.isConnected) return;
        video.src = url;
        if (autoplay) return video.play();
      }).catch(error => {
        if (video.isConnected && !['AbortError', 'NotAllowedError'].includes(error.name)) notice(failure);
      });
      return;
    }

    const id = youtubeVideoId(track.song);
    if (!id) return notice(`No video is available for ${track.label}.`);
    const url = new URL(`https://www.youtube.com/embed/${id}`);
    const start = songStart(track.song);
    if (start > 0) url.searchParams.set('start', Math.floor(start));
    url.searchParams.set('playsinline', '1');
    if (autoplay) url.searchParams.set('autoplay', '1');
    const frame = document.createElement('iframe');
    frame.title = track.label;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.setAttribute('allow', "autoplay; encrypted-media; fullscreen; picture-in-picture 'none'");
    frame.src = url.href;
    player.append(frame);
  }

  mountSongPicker(host.firstElementChild, playlist, selected => {
    track = selected;
    host.scrollTop = 0;
    showVideo(true);
    heading.focus({ preventScroll: true });
  }, { current, thumbnail: songThumbnail });

  return {
    setVisible(show) {
      if (show === visible) return;
      visible = show;
      if (show) {
        pauseAudio().catch(error => notice(error.message));
        showVideo(false);
      } else clearPlayer();
    },
    dispose: clearPlayer,
  };
}
