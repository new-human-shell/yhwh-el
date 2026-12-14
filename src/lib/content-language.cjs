const { normalizeLanguage } = require('./editor-language.mjs');
const { languageForInterpreter } = require('./language-metadata.cjs');

const sampleSize = 8192;
const decoder = new TextDecoder();
const minimumScore = 2;

const shellInterpreters = /^(?:sh|ash|bash|dash|ksh(?:93)?|mksh|zsh|fish)$/;
const pythonInterpreters = /^(?:python|pypy)(?:\d+(?:\.\d+)*)?$/;
const envOptionsWithValues = new Set(['-u', '--unset', '-C', '--chdir', '-a', '--argv0']);

function envInterpreter(argumentsText) {
  // Permit paths with quotes and env assignments whose values contain spaces.
  const tokens = argumentsText.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index].replace(/["']/g, '');
    if (envOptionsWithValues.has(token)) { index++; continue; }
    if (/^(?:-S|--split-string=).+/.test(token)) return token.replace(/^(?:-S|--split-string=)/, '').split(/\s+/)[0];
    if (token.startsWith('-') || /^[\w]+=.*/.test(token)) continue;
    return token;
  }
}

function byShebang(source) {
  const [firstLine] = source.split(/\r?\n/, 1);
  const shebang = /^#![ \t]*(\S+)(.*)$/.exec(firstLine);
  if (!shebang) return;
  const name = shebang[1].split('/').at(-1);
  const executable = (name === 'env' ? envInterpreter(shebang[2]) : name)?.split('/').at(-1);
  if (!executable) return;
  if (pythonInterpreters.test(executable)) return 'python';
  if (shellInterpreters.test(executable)) return 'shell';
  if (/^(?:node(?:js)?|bun|deno)$/.test(executable)) return 'javascript';
  return normalizeLanguage(executable) || languageForInterpreter(executable);
}

// Each independent clue contributes once. Weak clues need corroboration, and
// a tie leaves the document in Plain Text so the reader can choose a language.
const clues = {
  markdown: [
    [/^ {0,3}(?:[*+-]|\d+[.)])[ \t]+\[[ xX]\](?:[ \t]|$)/m, 3],
    [/^ {0,3}(?:`{3,}|~{3,})(?![`~])/m, 3],
    [/\[(?:[^\]\r\n]+)\]\([^\s()]+\)|\[\[[\p{L}\p{N}_./#|-][^\]\r\n]*\]\]/u, 2],
    [/^ {0,3}#{1,6}[ \t]+\S/m, 1],
    [/^ {0,3}#{2,6}[ \t]+\S|^ {0,3}#{1,6}[ \t]+[^\n]+\n(?:[^\n]*\n)*?^ {0,3}#{1,6}[ \t]+\S/m, 1],
    [/^ {0,3}#[ \t]+[^\n]+\n[ \t]*\r?\n\p{Lu}[\p{L}\p{N}'’, -]*[ \t]+\p{L}[\p{L}\p{N}'’,.!? -]*\r?$/mu, 1],
    [/^ {0,3}(?:[-*+]|\d+[.)])[ \t]+[^\n]+\n {0,3}(?:[-*+]|\d+[.)])[ \t]+\S/m, 2],
    [/^ {0,3}[^\s#\-][^\n]+\n {0,3}(?:={2,}|-{2,})[ \t]*$/m, 2],
    [/^ {0,3}>[ \t]+\S[^\n]*\n {0,3}>[ \t]+\S|(\*\*|__)[\p{L}\p{N}][^\r\n]*?\1/mu, 2],
  ],
  shell: [
    [/^[ \t]*(?:set[ \t]+(?:-[A-Za-z]*[eux]|-o[ \t]+(?:pipefail|noclobber)\b)|(?:export|local|declare|readonly)[ \t]+[A-Za-z_]\w*=|trap[ \t]+['"])/m, 3],
    [/^[ \t]*(?:if|elif|while)[ \t]+\[{1,2}[ \t]|^[ \t]*[a-zA-Z_]\w*\(\)[ \t]*\{/m, 3],
    [/^[ \t]*(?:for[ \t]+\w+[ \t]+in|case[ \t]+[^\n]+[ \t]+in|(?:fi|done|esac)[ \t]*(?:[;#]|$))/m, 1],
    [/^[ \t]*(?:echo|printf)[ \t]+(?:-[\w]+[ \t]+)?["'\$]|^[ \t]*(?:cd|mkdir|rm|chmod)[ \t]+-/m, 1],
    [/^[ \t]*echo[ \t]+[\w-]+[ \t]*(?:#.*)?$|^[ \t]*cd[ \t]+[./~]\S*/m, 1],
    [/^[ \t]*(?:exit[ \t]+[0-9]+|(?:ls|pwd)(?:[ \t]+-\w+)?)[ \t]*(?:#.*)?$/m, 1],
    [/^[ \t]*(?:echo|printf|cd|mkdir|source|exit|exec)[ \t]+\S/m, 1],
    [/^[ \t]*[a-zA-Z_]\w*=[^\s=]|\$\{[a-zA-Z_]\w*[^}\n]*\}|\$\([^\n]+\)/m, 1],
    [/\$[a-zA-Z_]\w*|\$[0-9@?]|&&|\|\|/, 1],
  ],
  python: [
    [/^[ \t]*(?:(?:async[ \t]+)?def[ \t]+[\w]+\s*\(|class[ \t]+\w+(?:\([^\n]*\))?:)/m, 3],
    [/^[ \t]*from[ \t]+[\w.]+[ \t]+import[ \t]+\S|^[ \t]*import[ \t]+[\w.]+(?:(?:[ \t]+as[ \t]+|,[ \t]*)[\w.]+)*[ \t]*(?:#.*)?$/m, 2],
    [/^[ \t]*print[ \t]*(?:\((?:[ \t]*[\w'"-][^\n]*)?\)|[ \t]+(?:'[^'\n]*'|"[^"\n]*"))[ \t]*(?:#.*)?$/m, 2],
    [/^[ \t]*(?:if[ \t]+__name__[ \t]*==|(?:if|elif|for|while|with|except)[ \t]+[^\n]+:[ \t]*(?:#.*)?$)/m, 2],
    [/^[ \t]*(?:pass|raise[ \t]+\w+|yield[ \t]+\S)[ \t]*(?:#.*)?$|\b(?:True|False|None)\b/m, 1],
  ],
  json: [
    [/^\s*(?:\[\s*)?\{\s*"(?:\\.|[^"\\])*"\s*:/, 3],
  ],
  toml: [
    [/^[ \t]*\[{1,2}[\w-]+(?:\.[\w-]+)*\]{1,2}[ \t]*(?:#.*)?$/m, 1],
    [/^[ \t]*(?:\[\[[\w.-]+\]\]|[\w-]+(?:\.[\w-]+)+[ \t]*=)/m, 2],
    [/^[ \t]*(?:[\w.-]+|"[^"\n]+"|'[^'\n]+')[ \t]*=[ \t]*(?:["'\[{]|[+-]?\d|(?:true|false)\b)/m, 1],
    [/^[ \t]*[\w.-]+[ \t]*=[ \t]*(?:true|false|\d{4}-\d{2}-\d{2})\b/m, 1],
  ],
  c: [
    [/^[ \t]*#[ \t]*include[ \t]*[<"][\w./+-]+\.h[>"]/m, 2],
    [/^[ \t]*(?:int|void)[ \t]+main[ \t]*\(|^[ \t]*#[ \t]*define[ \t]+\w+[ \t]+\S/m, 2],
  ],
  'c++': [
    [/^[ \t]*#[ \t]*include[ \t]*<(?:iostream|vector|string|map|memory|algorithm|cstdio|cmath|[\w/]+\.hpp)>/m, 3],
    [/\bstd::[a-zA-Z_]\w*|^[ \t]*using[ \t]+namespace[ \t]+\w+[ \t]*;/m, 3],
  ],
  html: [
    [/^\s*<(?:body|head|main|div|section|p|script|style)(?=[\s>])/i, 2],
  ],
};

function byContents(source) {
  if (!source) return;
  if (/^(?:[ \t]*(?:#[^\r\n]*)?\r?\n)*[ \t]*\[Desktop Entry\][ \t]*(?:\r?\n|$)/.test(source)) return 'desktop entry';
  if (/^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(source)) return 'html';
  if (/^\s*<\?xml[\s?]/i.test(source)) return 'xml';
  if (/^\s*[\[{]/.test(source)) {
    try { JSON.parse(source); return 'json'; } catch {}
  }

  // Code examples inside Markdown fences do not vote for the file's language.
  const outsideFences = source.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*\r?$|(?![\s\S]))/gm, '');
  let highest = minimumScore - 1, language;
  for (const [candidate, patterns] of Object.entries(clues)) {
    const sample = candidate === 'markdown' ? source : outsideFences;
    const score = patterns.reduce((total, [pattern, points]) => total + (pattern.test(sample) ? points : 0), 0);
    if (score < minimumScore || score < highest) continue;
    language = score > highest ? candidate : undefined;
    highest = score;
  }
  return language;
}

function languageSample(prefix) {
  const sample = prefix.subarray(0, sampleSize);
  return sample.includes(0) ? '' : decoder.decode(sample);
}

module.exports = { byContents, byShebang, languageSample };
