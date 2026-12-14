const { levels, stripe, welcomeHeading } = require('../../etc/default/levels.json');
const additionalSongs = require('../../etc/default/songs.json');
const [dawkins, nietzsche, samuel, genesis, exodus, yue] = levels;
const selectableLevels = levels.filter(level => level !== samuel);
const freeMaximum = exodus.energy;
const modeSongs = levels.filter(level => level.song);
const songs = [...modeSongs, ...additionalSongs];
const playableSongs = additionalSongs.filter(track => !track.external);
const hostedSongs = additionalSongs.filter(track => track.external);

function levelAt(energy = genesis.energy, samuelMode = false) {
  if (samuelMode) return samuel;
  if (energy <= 0) return dawkins;
  if (energy < samuel.energy) return nietzsche;
  if (energy < genesis.energy) return genesis;
  return selectableLevels.findLast(level => energy >= level.energy) || genesis;
}

function themeEnergy(theme) {
  if (theme === 'yhwh') return genesis.energy;
  if (theme === 'pro') return exodus.energy;
  return selectableLevels.find(level => level.id === theme && !level.offer)?.energy;
}

function freeEnergy({ mode, theme, energy }, runtime = 'genesis') {
  const automatic = themeEnergy(runtime) ?? genesis.energy;
  if (mode === 'auto') return automatic;
  // Earlier profiles could select Samuel manually. Keep conversation available in Genesis.
  if (mode === 'samuel') return genesis.energy;
  const modeEnergy = themeEnergy(mode);
  const amount = Number(energy ?? genesis.energy);
  if (modeEnergy !== undefined) return amount >= 0 && amount <= freeMaximum && levelAt(amount).id === levelAt(modeEnergy).id ? amount : modeEnergy;
  if (theme === 'samuel') return genesis.energy;
  if (theme === 'dawkins') return 0;
  // Older settings used Nietzsche for the entire range below 100.
  if (theme === 'nietzsche') return amount > 0 && amount < samuel.energy ? amount : nietzsche.energy;
  if (['genesis', 'exodus', 'pro'].includes(theme)) {
    return amount <= freeMaximum && levelAt(amount).id === theme ? amount : themeEnergy(theme);
  }
  if (theme === 'yhwh' && amount >= samuel.energy && amount < genesis.energy) return nietzsche.energy;
  if (!mode && amount === genesis.energy) return automatic;
  return Number.isFinite(amount) ? Math.max(0, Math.min(freeMaximum, amount)) : genesis.energy;
}

function unlockedLevels(energy) {
  return selectableLevels.filter(level => level.energy <= energy);
}

function modeSongPlaylist(id, startId) {
  const first = modeSongs.findIndex(track => track.id === id);
  const playlist = first < 0 ? [...modeSongs, ...playableSongs]
    : [...modeSongs.slice(first), ...modeSongs.slice(0, first), ...playableSongs];
  if (startId === undefined) return first < 0 ? [] : playlist;
  const selected = playlist.findIndex(track => track.id === startId);
  return selected < 0 ? [] : [...playlist.slice(selected), ...playlist.slice(0, selected)];
}

function songCatalog(id) {
  const playlist = modeSongPlaylist(id);
  return playlist.length ? [...playlist, ...hostedSongs] : songs;
}

const songStart = song => Number(new URL(song).searchParams.get('t')?.replace(/s$/, '')) || 0;

function youtubeVideoId(song) {
  if (!URL.canParse(song)) return;
  const url = new URL(song);
  const id = url.searchParams.get('v');
  if (url.origin === 'https://www.youtube.com' && url.pathname === '/watch' && /^[\w-]{11}$/.test(id)) return id;
}

function editionState(value) {
  // The previous premium slot carries over to 曰. The older 120 slot
  // continues to select Exodus.
  const unlocked = value?.unlocked === yue.energy ? yue.energy : freeMaximum;
  const selected = value?.selected === exodus.energy || (unlocked === yue.energy && value?.selected === yue.energy)
    ? value.selected : undefined;
  return { unlocked, selected };
}

function nextUpgrade(unlocked) {
  return levels.find(level => level.offer && level.energy > unlocked);
}

function unstealUpgrade(value) {
  const { unlocked, selected } = editionState(value);
  if (unlocked !== yue.energy) return;
  return { unlocked: freeMaximum, selected: selected === yue.energy ? freeMaximum : selected };
}

function createLevelAsides() {
  const positions = new Map();
  return level => {
    const asides = level.asides;
    if (!asides?.length) return;
    const position = positions.get(level.id) ?? Math.floor(Math.random() * asides.length);
    positions.set(level.id, (position + 1) % asides.length);
    return asides[position];
  };
}

function addressCopy(text, level, nameIndex = 0) {
  const names = level.names;
  return names ? text?.replace(/\bAbe\b/gi, () => names[nameIndex % names.length]) : text;
}

module.exports = { levels, stripe, welcomeHeading, levelAt, themeEnergy, freeEnergy, freeMaximum, unlockedLevels, songs, modeSongPlaylist, songCatalog, songStart, youtubeVideoId, editionState, nextUpgrade, unstealUpgrade, createLevelAsides, addressCopy };
