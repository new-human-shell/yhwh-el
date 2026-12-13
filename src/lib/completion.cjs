const help = ['--help', '-h'];
const workflow = {
  begin: {},
  review: { '--answers': 'file' },
  run: { '--all': null, '--retry': 'task', '--baseline': null, '--record-direct': 'task', '--executed-script': 'file', '--exit-code': 'text' },
  add: { '--task': 'task' },
  commit: {},
};
const sourceOptions = { '-f': 'file', '--file': 'file', '-': null, '--': null };
const promptOptions = {
  gen: { '--no-refine': null },
  ex: { '--test': null },
  nm: { '--test': null },
  names: { '--test': null },
  mk: { '--auto': null },
};
const desktopOptions = {
  '--theme': ['genesis', 'exodus', 'nietzsche', 'dawkins'], '--open': 'file', '--cwd': 'directory',
  '--folder-root': null, '--tab': 'text', '--desktop-launch': null,
};
const filesystem = {
  create: ['file', { '--content': 'text', '--overwrite': null, '--open': null }],
  read: ['file'],
  append: ['file', { '--content': 'text' }],
  prepend: ['file', { '--content': 'text' }],
  list: ['directory', { '--all': null }],
  search: [['text', 'directory']],
  move: [['file', 'file']],
  rename: [['file']],
  config: ['file'],
};
const obsidian = {
  help: [],
  build: [],
  check: [],
  install: ['directory', { '--plugin-dir': 'directory', '--enable': null, '--config-dir': 'text', '--dry-run': null }],
  package: ['directory', { '--dry-run': null }],
  export: ['directory', { '--dry-run': null }],
  publish: [null, { '--repo': 'text', '--dry-run': null, '--submit': null }],
  submit: [null, { '--repo': 'text', '--dry-run': null, '--no-open': null }],
};
const ttyOptions = {
  '--play': null, '--smooth': null, '--font-size': 'text', '--launcher': null,
  '--prefix': 'directory', '--doctor': null, '--version': null,
};

const choices = values => values.map(value => ['value', String(value)]);
const pathKind = kind => kind === 'directory' || kind === 'file' ? [[kind, '']] : [];
function parse(args, options) {
  const values = [], seen = new Set();
  let literal = false, pending;
  for (const arg of args) {
    if (pending) {
      pending = undefined;
    } else if (!literal && arg === '--') {
      literal = true;
    } else {
      const name = arg.split('=', 1)[0];
      if (!literal && Object.hasOwn(options, name)) {
        seen.add(name);
        if (arg === name) pending = options[name];
      } else {
        values.push(arg);
      }
    }
  }
  return { values, seen, pending, literal };
}

async function suggestion(words, { interfaces, commands, prompts, tabs }) {
  async function tasks(command) { return require('./workflow.cjs').complete(command); }
  async function operand(kind) {
    if (Array.isArray(kind)) return choices(kind);
    if (kind === 'task') return choices(await tasks(command));
    if (kind === 'seed') return choices(require('./universe-seeds.cjs').seeds.map(seed => seed.id));
    return pathKind(kind);
  }
  async function options(args, positional, flags = {}) {
    const { values, pending, seen, literal } = parse(args, flags);
    if (pending) return operand(pending);
    const items = await operand(Array.isArray(positional) ? positional[values.length] : positional);
    return literal ? items : [...choices([...help, ...Object.keys(flags)].filter(option => !seen.has(option))), ...items];
  }
  async function interfaceArgs(name, args) {
    if (['shdi', 'shaddai', 'tty'].includes(name)) return options(args, 'file', ttyOptions);
    if (name === 'obsidian') {
      if (!args.length) return choices([...help, ...Object.keys(obsidian)]);
      return options(args.slice(1), ...(obsidian[args[0]] || []));
    }
    if (name === 'gtk') return options(args, ['file'], { ...desktopOptions, '--check-runtime': null, '--session': null });
    if (name === 'wnix') {
      if (!args.length) return choices([...help, 'gui', 'minimal', 'both', 'open']);
      if (args[0] === 'open') return wnixArgs(args.slice(1));
      return [];
    }
    if (!args.length) return [...choices([...help, '--version', ...Object.keys(filesystem), ...Object.keys(desktopOptions)]), ...pathKind('file')];
    if (Object.hasOwn(filesystem, args[0])) return fileArgs(args[0], args.slice(1));
    return options(args, ['file'], desktopOptions);
  }
  function wnixArgs(args) {
    return options(args, [], { '--iso': 'file', '--memory': 'text', '--cpus': 'text', '--headless': null });
  }
  function fileArgs(name, args) {
    const [positional, flags] = filesystem[name];
    return options(args, Array.isArray(positional) ? positional : [positional], flags);
  }
  async function universeArgs(name, args) {
    if (name === 'nu') return options(args, ['directory'], { '--list': null, '--template': 'seed', '--from': 'text' });
    if (name === 'go') {
      if (args.includes('--')) return args.at(-1) === '--' ? pathKind('file') : [];
      return options(args, ['directory'], { '--root': null, '--mount': 'directory', '--mount-rw': 'directory', '--network': null, '--sudo': null, '--native': null, '--': null });
    }
    return options(args, ['directory']);
  }
  async function anchorArgs(set, args) {
    const flags = set ? { '-a': null, '--all': null, '--': null } : { '--': null };
    const { values, seen, literal } = parse(args, flags);
    const numeric = value => /^[1-9][0-9]*$/.test(value);
    const all = seen.has('-a') || seen.has('--all');
    const selectors = all ? [] : args.slice(0, literal ? args.indexOf('--') : args.length)
      .filter(value => !value.startsWith('-')).slice(0, 2);
    let result = [];
    if ((all || literal) && set) {
      if (values.length === selectors.length && selectors.every(numeric)) result = pathKind('directory');
    } else if (!values.length && !literal) {
      result = choices([...new Set((await tabs()).map(tab => tab.window))]);
      if (set) result.push(...pathKind('directory'));
    } else if (!literal && values.length === 1 && numeric(values[0])) {
      result = choices((await tabs()).filter(tab => String(tab.window) === values[0]).map(tab => tab.tab));
      if (set) result.push(...pathKind('directory'));
    } else if (!literal && set && values.length === 2 && values.every(numeric)) {
      result = pathKind('directory');
    }
    if (!args.length) result.unshift(...choices([...help, ...Object.keys(flags)]));
    return result;
  }

  if (!words.length) return choices([...new Set([...help, '--version', 'help', 'completion', 'commands', ...commands])].sort());
  let [command, ...args] = words;
  if (prompts.includes(command.replace(/:$/, ''))) command = command.replace(/:$/, '');
  if (command === 'get' || command === 'set') {
    if (!args.length) return choices(['at']);
    return args[0] === 'at' ? anchorArgs(command === 'set', args.slice(1)) : [];
  }
  if (command === 'internals') {
    if (!args.length) return choices(['getat', 'setat']);
    return options(args.slice(1), args[0] === 'setat' || args[0] === '@-set' ? ['directory'] : null);
  }
  if (command === 'completion') return args.length ? [] : choices(['bash', 'zsh']);
  if (command === 'open') {
    if (!args.length) return [...choices(interfaces), ...await interfaceArgs('default', args)];
    if (args[0] === 'wnix') return wnixArgs(args.slice(1));
    return interfaces.includes(args[0]) ? interfaceArgs(args[0], args.slice(1)) : interfaceArgs('default', args);
  }
  if (interfaces.includes(command)) return interfaceArgs(command, args);
  if (Object.hasOwn(filesystem, command)) return fileArgs(command, args);
  if (command === 'name') {
    if (!args.length) return choices([...help, 'create', 'prefixes', 'enable', 'disable']);
    const [action, ...values] = args;
    if (action === 'create') {
      return options(values, ['directory', ['place', 'thing'],
        values.filter(value => value !== '--json')[1] === 'place' ? ['civ', 'none'] : ['plain', 'bin', 'lib', 'etc', 'all']],
        { '--json': null });
    }
    return options(values, action === 'enable' || action === 'disable' ? ['directory'] : [], { '--json': null });
  }
  if (['nu', 'cd', 'go'].includes(command)) return universeArgs(command, args);
  if (command === 'un') {
    if (!args.length) return choices([...help, 'new', 'cd', 'go', 'ls', 'providers', 'open', 'switch', 'close', 'dn', 'up', '@', 'clone', 'export', 'path', 'list']);
    return universeArgs({ new: 'nu', ls: 'nu' }[args[0]] || args[0], args.slice(1));
  }
  if (command === 'inbox') {
    const { inboxLetters } = require('./inbox.cjs');
    const ids = inboxLetters.map(letter => letter.id);
    if (args.length === 1 && ids.includes(args[0])) return choices(['--sources']);
    return args.length ? [] : choices([...help, ...ids]);
  }
  if (command === 'keys') {
    if (!args.length) return [...choices([...help, 'list', 'paths', 'cd', 'rc']), ...pathKind('directory')];
    if (['rc', 'bshrc'].includes(args[0])) {
      if (args.length === 1) return choices([...help, 'list', 'bind', 'disable', 'reset']);
      if (args.length === 2 && ['bind', 'disable', 'reset'].includes(args[1])) {
        const { userRc, legacyShellRc, readUserRc, keySource } = require('./user-rc.cjs');
        const { readShellFile } = require('./shell-file.cjs');
        const { parseBindings } = require('./bshrc-format.cjs');
        const legacy = await readShellFile(legacyShellRc()).catch(() => null);
        return choices(parseBindings(keySource(await readUserRc() || '', legacy), userRc()).map(binding => binding.combo));
      }
      if (args.length === 4 && args[1] === 'bind' || args.length === 3 && args[1] === 'disable') {
        return choices(require('./bshrc-format.cjs').bindingScopes);
      }
      return [];
    }
    if (args[0] === 'cd' && args.length === 1) return choices(['shift', 'ctrl', 'alt', 'super']);
    return ['list', 'paths', 'cd'].includes(args[0]) && args.length <= (args[0] === 'cd' ? 2 : 1) ? pathKind('directory') : [];
  }
  if (command === 'rc') return args.length ? [] : choices([...help, '--rc-only', '--status']);
  if (command === 'runtime' && commands.includes(command)) return args.length ? [] : choices([...help, '--host-electron']);
  if (Object.hasOwn(workflow, command) && command !== 'add') {
    return options(args, command === 'run' ? 'task' : ['task'], { '--list': null, ...workflow[command] });
  }
  if (prompts.includes(command)) {
    const flags = { ...sourceOptions, ...promptOptions[command] };
    if (command === 'add') {
      if (args[0] === '--task') return options(args.slice(1), ['task'], { '--list': null });
      return [...await options(args, 'file', { ...flags, '--task': 'task', '--list': null }),
        ...(!args.length ? choices(await tasks(command)) : [])];
    }
    return options(args, 'file', flags);
  }
  if (['commands', '--help', '-h', 'help', '--version'].includes(command)) return [];
  if (['ps', 'cvnt'].includes(command)) return args.length ? [] : choices(help);
  return options(args, 'file');
}

module.exports = { suggestion };
