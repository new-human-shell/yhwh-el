export const wikiPattern = /^\[\[([^\]\r\n]+)\]\]/;

export function wikiReference(body) {
  const divider = body.indexOf('|');
  const href = (divider < 0 ? body : body.slice(0, divider)).trim();
  if (!href) return null;
  const label = divider < 0 ? '' : body.slice(divider + 1).trim();
  const labelStart = label ? body.indexOf(label, divider + 1) : body.indexOf(href);
  return { href, label: label || href, labelStart, labelEnd: labelStart + (label || href).length };
}

export const headingID = value => value.trim().toLowerCase()
  .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');

const dictionaryHeading = /^# ([^\r\n]+)\r?\n[ \t]*\r?\n/;
const dictionaryTarget = /^[a-z0-9_][a-z0-9_-]*$/i;
const definitionScope = /[ \t]+@[ \t]*\[([a-z0-9][a-z0-9_.-]*)\]$/i;

export function dictionaryNote(source) {
  const heading = dictionaryHeading.exec(source);
  if (!heading) return null;
  const senses = [];
  for (const line of source.slice(heading[0].length).split(/\r?\n/)) {
    let body = line.trim();
    if (!body) continue;
    const suffix = definitionScope.exec(body);
    if (suffix) body = body.slice(0, suffix.index);
    const words = [];
    const primitive = body === '∎';
    while (body && !primitive) {
      const match = wikiPattern.exec(body);
      const link = match && wikiReference(match[1]);
      if (!link || !dictionaryTarget.test(link.href)) return null;
      words.push(link);
      body = body.slice(match[0].length).trimStart();
    }
    if (!words.length && !primitive) return null;
    senses.push({ words, primitive, scope: suffix?.[1] || null });
  }
  return senses.length ? { heading: heading[1], senses } : null;
}

export function isDictionaryNote(name, prefix) {
  if (!dictionaryTarget.test(name)) return false;
  const source = new TextDecoder().decode(prefix.subarray(0, 8192));
  const heading = dictionaryHeading.exec(source);
  if (!heading) return false;
  const body = source.slice(heading[0].length);
  const match = wikiPattern.exec(body);
  const target = match?.[1].split('|', 1)[0];
  return !!(target && dictionaryTarget.test(target)) || /^∎(?:[ \t]*\r?\n|\s*$)/.test(body);
}

// File views use host paths internally. Normalize first so a rooted link
// cannot step above the view when the host gets the path.
function linkPath(filename, windows) {
  if (windows) filename = filename.replaceAll('\\', '/');
  const prefix = windows && /^(?:[a-z]:\/|\/\/[^/]+\/[^/]+\/?)/i.exec(filename)?.[0] || '/';
  const parts = [];
  for (const part of filename.slice(prefix.length).split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return prefix.replace(/\/?$/, '/') + parts.join('/');
}

const append = (base, name) => `${base.replace(/\/$/, '')}/${name}`;
const notFound = error => /ENOENT|ENOTDIR|not found|does not exist/i.test(error.message);

export async function resolveLocalLink({ name, directory, root, wiki, windows, stat, list }) {
  root = root && linkPath(root, windows);
  directory = linkPath(directory, windows);
  const compare = path => windows ? path.toLowerCase() : path;
  const outside = path => root && compare(path) !== compare(root) && !compare(path).startsWith(compare(root).replace(/\/$/, '') + '/');
  if (windows) name = name.replaceAll('\\', '/');
  const volumePath = windows && /^(?:[a-z]:\/|\/\/)/i.test(name);
  const rooted = name.startsWith('/') && !volumePath;
  const explicit = rooted || volumePath || /^\.{1,2}\//.test(name);
  const path = linkPath(volumePath ? name : rooted ? append(root || '/', name.slice(1)) : append(directory, name), windows);
  const candidates = [path];
  if (outside(path)) throw new Error('That link leaves this folder view.');
  if (wiki && root && !explicit) candidates.push(linkPath(append(root, name), windows));
  for (const candidate of new Set(candidates)) {
    for (const target of /\.md$/i.test(candidate) ? [candidate] : [candidate, candidate + '.md']) {
      if (outside(target)) continue;
      try { return await stat(target); }
      catch (error) { if (!notFound(error)) throw error; }
    }
  }
  // A short note name can also identify a file elsewhere under the chosen /.
  // Directory symlinks still work as explicit paths, but aren't searched.
  if (wiki && root && !explicit && !name.includes('/')) {
    const queue = [root];
    for (const folder of queue) {
      const entries = await list(folder);
      const match = entries.find(item => !item.directory && !item.broken && item.name === name)
        || entries.find(item => !item.directory && !item.broken && item.name === name + '.md');
      if (match) return match;
      for (const entry of entries) if (entry.directory && !entry.symlink && !entry.broken) queue.push(entry.path);
    }
  }
  throw new Error(`Link target not found: ${name}`);
}
