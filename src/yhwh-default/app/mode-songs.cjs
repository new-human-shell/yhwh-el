const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createConnection } = require('node:net');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const { modeSongPlaylist, songStart } = require('../../lib/levels.cjs');
const { songRepeatModes, shuffleSongs } = require('../../lib/song-playback.cjs');
const { share } = require('../../lib/paths.cjs');

const loop = enabled => enabled ? 'inf' : 'no';

async function connectPipe(path, playing) {
  for (let attempt = 0; attempt < 200 && playing(); attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const connection = createConnection(path);
        connection.once('connect', () => resolve(connection));
        connection.once('error', reject);
      });
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED', 'EBUSY'].includes(error.code)) throw error;
      await delay(25);
    }
  }
  if (playing()) throw new Error('Timed out waiting for mpv.');
}

function createModeSongs(publish) {
  let current, state = null;

  function update(changes) {
    if (Object.keys(changes).every(key => state[key] === changes[key])) return;
    state = { ...state, ...changes };
    publish(state);
  }

  function start(level, repeat, selected) {
    const playlist = modeSongPlaylist(level, selected).map(({ id, song, label, asset }) => ({
      id, label, source: asset ? share('assets', 'songs', asset) : song, start: song ? songStart(song) : 0,
    }));
    if (!playlist.length) return;
    stop();
    const { id } = playlist[0];
    if (!songRepeatModes.includes(repeat)) repeat = 'all';
    const order = repeat === 'shuffle' ? shuffleSongs(playlist, id) : [...playlist];
    // Unix uses a private inherited connection. Windows mpv listens on a named pipe.
    const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\yhwh-song-${randomUUID()}` : null;
    const player = spawn('mpv', [
      '--no-config', '--no-load-scripts', '--no-autoload-files', '--no-terminal', '--vid=no',
      '--ytdl-format=bestaudio/best', '--script-opts=ytdl_hook-all_formats=no',
      pipe ? `--input-ipc-server=${pipe}` : '--input-ipc-client=fd://3',
      `--loop-playlist=${loop(repeat !== 'one')}`, `--loop-file=${loop(repeat === 'one')}`,
      ...order.flatMap(({ source, start }) => start ? ['--{', `--start=${start}`, source, '--}'] : [source]),
    ], { stdio: ['ignore', 'ignore', 'ignore', pipe ? 'ignore' : 'pipe'], windowsHide: true });
    const queued = [];
    const playback = current = {
      player, playlist, order,
      send(...command) {
        const message = JSON.stringify({ command }) + '\n';
        if (playback.connection) playback.connection.write(message);
        else queued.push(message);
      },
    };
    state = { id, repeat, paused: false, loading: true, position: 0, duration: 0 };
    publish(state);

    function finish(error) {
      if (current !== playback) return;
      current = undefined;
      state = null;
      publish(error ? { error } : null);
    }
    player.once('error', error => finish(error.code === 'ENOENT'
      ? 'Install mpv and yt-dlp to play YHWH songs.'
      : `Could not start song playback. ${error.message}`));
    player.once('close', code => finish(code ? 'Playback stopped. Check your connection and yt-dlp.' : undefined));
    function attach(connection) {
      if (!connection) return;
      if (current !== playback) { connection.destroy(); return; }
      playback.connection = connection;
      connection.on('error', () => connection.destroy());
      const reader = createInterface({ input: connection });
      reader.on('line', line => {
        if (current !== playback) return;
        const { event, name, data, reason } = JSON.parse(line);
        if (event === 'start-file') update({ loading: true });
        if (event === 'playback-restart' || (event === 'file-loaded' && state.paused)) update({ loading: false });
        if (event === 'end-file' && reason === 'error') {
          const track = playlist.find(track => track.id === state.id);
          publish({ ...state, error: `Could not play ${track.label}.` });
        }
        if (event !== 'property-change') return;
        if (name === 'path') {
          const track = playlist.find(track => track.source === data);
          if (track && track.id !== state.id) update({ id: track.id, position: 0, duration: 0 });
        }
        if (name === 'pause' && typeof data === 'boolean') update({ paused: data });
        if (!Number.isFinite(data)) return;
        const { start } = playlist.find(track => track.id === state.id);
        if (name === 'duration') update({ duration: Math.max(0, data - start) });
        if (name === 'time-pos') update({ position: Math.max(0, Math.floor(data - start)) });
      });
      for (const [index, name] of ['path', 'pause', 'duration', 'time-pos'].entries()) {
        playback.send('observe_property', index + 1, name);
      }
      for (const message of queued.splice(0)) connection.write(message);
    }
    if (!pipe) attach(player.stdio[3]);
    else connectPipe(pipe, () => current === playback).then(attach).catch(error => {
      finish(error.message);
      player.kill();
    });
  }

  function stop() {
    const playback = current;
    current = undefined;
    state = null;
    playback?.connection?.destroy();
    playback?.player.kill();
  }

  function control(action, value, repeat, selected) {
    if (action === 'select' && typeof selected === 'string') return start(value, repeat, selected);
    if (action === 'start' && !current) return start(value, repeat);
    if (!current) return;
    if (action === 'stop') {
      stop();
      publish(null);
      return;
    }
    if (action === 'toggle' || action === 'start') current.send('cycle', 'pause');
    if (action === 'pause') current.send('set_property', 'pause', true);
    if (action === 'repeat' && songRepeatModes.includes(value) && value !== state.repeat) {
      if (value === 'shuffle' || state.repeat === 'shuffle') {
        const { order, playlist } = current;
        const target = value === 'shuffle' ? shuffleSongs(playlist, state.id) : playlist;
        // Move entries in place so mpv keeps playing the current file while the queue changes.
        for (const [index, track] of target.entries()) {
          const previous = order.indexOf(track, index);
          if (previous === index) continue;
          current.send('playlist-move', previous, index);
          order.splice(index, 0, ...order.splice(previous, 1));
        }
      }
      current.send('set_property', 'loop-playlist', loop(value !== 'one'));
      current.send('set_property', 'loop-file', loop(value === 'one'));
      update({ repeat: value });
    }
    if (action === 'seek' && Number.isFinite(value) && state.duration > 0) {
      const { start } = current.playlist.find(track => track.id === state.id);
      const position = Math.max(0, Math.min(value, state.duration));
      current.send('seek', start + position, 'absolute+exact');
      update({ position });
    }
  }

  return { control, state: () => state, stop };
}

module.exports = { createModeSongs };
