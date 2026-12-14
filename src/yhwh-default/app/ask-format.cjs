const indent = '    ';
const width = 160;
const label = /^[\p{L}\p{M}\p{N}\p{S}_.@+-][^\p{Cc}\p{Zl}\p{Zp}:\/\\<>|\[\]]*$/u;
const depth = whitespace => whitespace.replaceAll('\t', indent).length;
const length = line => [...line].length;

function checkWidth(lines) {
  if (lines.some(line => length(line) > width)) throw new Error(`Keep each heading and sentence within ${width} characters, including indentation.`);
}

function names(value) {
  if (typeof value !== 'string') throw new Error('Give the proposal a named path.');
  const parts = value.split('/').map(part => part.trim());
  if (parts.some(part => !label.test(part) || part === '.' || part === '..')) throw new Error('Use names such as root, org/repo, or org/repo/topic.');
  return parts;
}

function heading(text) {
  if (!text.endsWith(':')) return null;
  try { return names(text.slice(0, -1)); }
  catch { return null; }
}

function normalizePath(value, inventory) {
  const parts = names(value);
  const [first, ...rest] = parts;
  if (first === 'src' && inventory.orgs.includes(rest[0])) return rest.join('/');
  if (first === 'root' || inventory.orgs.includes(first)) return parts.join('/');
  const matches = inventory.repos.filter(repo => repo.endsWith('/' + first));
  if (matches.length > 1) throw new Error(`Use the full path for ${first}: ${matches.join(', ')}.`);
  return matches.length ? [...matches, ...rest].join('/') : parts.join('/');
}

function chunkLines(parts, statements, start = '', step = indent) {
  const headings = parts.map((name, index) => start + step.repeat(index) + name + ':');
  const body = statements.map(statement => start + step.repeat(parts.length) + statement);
  const lines = [...headings, '', ...body.flatMap((line, index) => index ? ['', line] : [line])];
  checkWidth(lines);
  return lines;
}

function proposal(value, inventory) {
  const target = normalizePath(value?.path, inventory);
  if (!Array.isArray(value.statements) || !value.statements.length) throw new Error('Enter at least one indented sentence.');
  const statements = [...new Set(value.statements.map(line => {
    if (typeof line !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(line) || !line.trim() || heading(line.trim())) {
      throw new Error('Enter one sentence per line beneath the named path.');
    }
    return line.trim();
  }))];
  return { path: target, statements, text: chunkLines(target.split('/'), statements).join('\n') };
}

function readDocument(lines, inventory, strict = false) {
  const sections = [];
  const open = [];
  function endSections(column, index) {
    while (open.length && depth(open.at(-1).indent) >= column) open.pop().end = index;
  }
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    const whitespace = line.match(/^[ \t]*/)[0];
    const text = line.trim();
    endSections(depth(whitespace), index);
    const parent = open.at(-1);
    const parts = heading(text);
    if (parts && (parent || !whitespace)) {
      const raw = [...(parent?.parts ?? []), ...parts];
      const section = { parts: raw, start: index, indent: whitespace, statements: [], parent };
      try { section.path = normalizePath(raw.join('/'), inventory); }
      catch (error) { if (strict) throw error; }
      sections.push(section);
      open.push(section);
      if (parent) parent.bodyIndent ??= whitespace;
    } else if (parent) {
      parent.statements.push({ text, index });
      parent.bodyIndent ??= whitespace;
    } else if (strict) {
      throw new Error('Start with an unindented name followed by a colon, then indent its sentences.');
    }
  });
  endSections(-1, lines.length);
  return sections;
}

function editedProposal(text, inventory) {
  if (typeof text !== 'string') throw new Error('Enter the edited proposal.');
  const lines = text.split(/\r?\n/);
  checkWidth(lines);
  const sections = readDocument(lines, inventory, true);
  const leaf = sections.at(-1);
  if (!leaf || !leaf.statements.length || sections.slice(0, -1).some((section, index) =>
    section !== sections[index + 1].parent || section.statements.length)) {
    throw new Error('Edit one named path at a time. Keep its sentences indented below the heading.');
  }
  return proposal({ path: leaf.path, statements: leaf.statements.map(item => item.text) }, inventory);
}

function approvedStatements(source, inventory) {
  const accepted = new Map();
  for (const section of readDocument(source.split(/\r?\n/), inventory)) {
    if (!section.path) continue;
    if (!accepted.has(section.path)) accepted.set(section.path, new Set());
    for (const { text } of section.statements) accepted.get(section.path).add(text);
  }
  return accepted;
}

function addProposal(source, addition, inventory) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source ? source.split(/\r?\n/) : [];
  const sections = readDocument(lines, inventory).filter(section => section.path &&
    (addition.path === section.path || addition.path.startsWith(section.path + '/')));
  const nearest = sections.sort((a, b) => b.path.length - a.path.length)[0];
  const parts = addition.path.split('/').slice(nearest?.path.split('/').length ?? 0);
  const statements = addition.statements.filter(line => !approvedStatements(source, inventory).get(addition.path)?.has(line));
  if (!statements.length) return source;

  const childIndent = nearest?.bodyIndent ?? (nearest ? nearest.indent + indent : '');
  const step = nearest ? childIndent.slice(nearest.indent.length) || indent : indent;
  const inserted = chunkLines(parts, statements, childIndent, step);
  if (!parts.length) inserted.shift(); // The existing heading supplies the context.
  let at = nearest
    ? parts.length ? nearest.end : (nearest.statements.at(-1)?.index ?? nearest.start) + 1
    : lines.length;
  if (parts.length) while (at > 0 && !lines[at - 1].trim()) at--;
  if (at > 0 && lines[at - 1].trim()) inserted.unshift('');
  if (lines[at]?.trim()) inserted.push('');
  lines.splice(at, 0, ...inserted);
  if (lines.at(-1) !== '') lines.push('');
  return lines.join(newline);
}

module.exports = { proposal, editedProposal, approvedStatements, addProposal };
