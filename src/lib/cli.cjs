const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const paths = require('./paths.cjs');
const anchor = require('./tab-anchor.cjs');
const prompts = require('./prompt-cli.cjs');
const workflows = ['begin','review','run','add','commit'];
const files = ['create','read','append','prepend','list','search','move','rename','config'];
const forms = new Map([
  ['el', 'yhwh El(ectron) app, the new world shell (default).'],
  ['shdi', 'yhwh TTY interface. From שדי, bc TTYs.'],
  ['shaddai', 'yhwh TTY interface, but different.'],
  ['obsidian', 'yhwh Obsidian community plugin.'],
  ['benammon', 'yhwh GTK desktop app.'],
  ['gtk', 'yhwh GTK workspace and shell.'],
  ['three', 'yhwh 3D interface.'],
  ['qde', 'yhwh KDE window manager and desktop environment.'],
  ['wnix', 'yhwh bootable NixOS derivative.'],
]);
const aliases = new Map([['default', 'el'], ['desktop', 'el'], ['tty', 'shaddai'], ['baal', 'shaddai'], ['sinammon', 'gtk']]);
const hiddenAliases = new Set(['baal', 'sinammon']);
const interfaces = [...forms.keys(), 'adam', 'health', 'alarm', 'eve'];
const builtins = ['open', 'inbox', 'keys', 'un', 'nu', 'cd', 'go', 'cvnt', 'rc', 'prefix', 'name', 'get', 'set', 'ps', 'internals',
  'commands', 'completion', ...workflows, ...prompts.commands, ...files];
const commandNames = () => [...new Set([...builtins, ...commands().keys()])].sort();
function commands(additional=[]) {
  const found = new Map();
  const searchPath = process.env.PATH?.split(path.delimiter) || [];
  for (const directory of [...additional, ...searchPath, path.join(paths.root, 'bin')]) {
    const location = directory || '.';
    let entries; try { entries = fs.readdirSync(location).sort(); } catch { continue; }
    for (const name of entries) {
      if (name !== 'wnix' && !/^yhwh-[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(name)) continue;
      const command = name === 'wnix' ? name : name.slice(5);
      if (found.has(command) || hiddenAliases.has(command) || name === 'yhwh-wnix' || command === 'os') continue;
      const full = path.resolve(location, name);
      try {
        fs.accessSync(full,fs.constants.X_OK);
        if (!fs.statSync(full).isFile() || fs.realpathSync(full) === fs.realpathSync(path.join(paths.root,'bin/yhwh'))) continue;
        found.set(command,full);
      } catch {}
    }
  }
  for (const [alias, name] of aliases) {
    if (!hiddenAliases.has(alias) && !found.has(alias) && found.has(name)) found.set(alias, found.get(name));
  }
  return found;
}
async function execute(executable,args,options={}) {
  return new Promise((resolve,reject) => {
    const child=spawn(executable,args,{stdio:'inherit',...options});
    const relays=Object.fromEntries(['SIGINT','SIGTERM'].map(signal=>[signal,()=>child.kill(signal)]));
    for(const [signal,relay] of Object.entries(relays))process.on(signal,relay);
    const cleanup=()=>Object.entries(relays).forEach(([signal,relay])=>process.off(signal,relay));
    child.on('error',error=>{cleanup();reject(error);});
    child.on('exit',(code,signal)=>{cleanup();resolve(code ?? (signal==='SIGINT'?130:143));});
  });
}
const exec = promisify(execFile);
async function description(command, executable) {
  const result = exec(executable, ['--help'], {
    timeout: 1000, killSignal: 'SIGKILL', maxBuffer: 16384, env: { ...process.env, YHWH_INTROSPECTION: '1' },
  });
  result.child.stdin.on('error', () => {});
  result.child.stdin.end();
  const response = await result.catch(() => null);
  if (!response) return '(help unavailable)';
  const line=response.stdout.split(/\r?\n/).map(s=>s.trim()).find(Boolean);
  if(!line||/^usage:/i.test(line))return '(use --help)';
  return line.replace(new RegExp('^yhwh-'+command+'\\s*[—:-]\\s*','i'),'').replace(/[\x00-\x1f\x7f-\x9f]/g,'').slice(0,100);
}
async function main(args=process.argv.slice(2)) {
  const [name,...rest]=args;
  const spoken = name?.replace(/:$/, '');
  const command = prompts.commands.includes(spoken) ? spoken : name;
  if (command === 'help' && rest[0] === 'nsh') {
    if (rest.length > 2) throw new Error('Usage: yhwh help nsh [WORD]');
    console.log(require('./nsh.cjs').guideText(rest[1]));
    return 0;
  }
  if (command === 'help' && rest[0] === 'dict') {
    if (rest.length > 1) throw new Error('Usage: yhwh help dict');
    console.log(fs.readFileSync(paths.etc('dictionary.md'), 'utf8').trimEnd());
    return 0;
  }
  if(!command||['--help','-h','help'].includes(command)) {
    console.log('YHWH appears in many forms.\n\nUsage: yhwh [NAME [ARGUMENTS]]\n');
    for (const [name, description] of forms) console.log('  ' + name.padEnd(13) + description);
    console.log('\n' + fs.readFileSync(paths.etc('help.txt'), 'utf8').trimEnd());
    if(process.env.YHWH_INTROSPECTION)return 0;
    const additional = [...commands()].filter(([name]) => !forms.has(name) && !aliases.has(name) && !workflows.includes(name));
    if (additional.length) console.log('\nMore installed commands');
    for (const [name, full] of additional) console.log('  ' + name.padEnd(13) + await description(name, full));
    return 0;
  }
  if(command==='--version'){console.log(require('../package.json').version);return 0;}
  if (command === 'commands') { console.log(commandNames().join('\n')); return 0; }
  if (command === 'prefix') {
    const usage = 'Usage: yhwh prefix [--json]\nShow the installation prefix and the paths for commands, libraries, configuration, man pages, and logs.';
    if (rest.length === 1 && ['-h', '--help'].includes(rest[0])) { console.log(usage); return 0; }
    if (rest.length && (rest.length !== 1 || rest[0] !== '--json')) throw new Error(usage);
    const layout = await require('./installation.cjs').installPaths();
    console.log(rest.length ? JSON.stringify(layout) : layout.prefix);
    return 0;
  }
  if (command === 'name') {
    const usage = 'Usage: yhwh name create [--json] DIRECTORY KIND TYPE NAME [LANGUAGE]\n' +
      '       yhwh name create [--json] DIRECTORY thing skill NAME [AGENT [DESCRIPTION]]\n' +
      '       yhwh name prefixes [--json]\n' +
      '       yhwh name enable|disable [--json] DIRECTORY';
    const [action, ...args] = rest;
    if (!action || action === '--help' || action === '-h') { console.log(usage); return 0; }
    const json = args[0] === '--json';
    if (json) args.shift();
    const { listPrefixes, setPrefix } = require('./prefixes.cjs');
    let result;
    if (action === 'prefixes' && !args.length) result = await listPrefixes();
    else if ((action === 'enable' || action === 'disable') && args.length === 1) {
      result = await setPrefix(args[0], action === 'enable');
    } else if (action === 'create' && args.length >= 4 && args.length <= (args[2] === 'skill' ? 6 : 5)) {
      const [directory, kind, type, name, language, description] = args;
      result = await require('./names.cjs').createName(directory, { kind, type, name, language, agent: language, description });
    } else throw new Error(usage);
    if (json) console.log(JSON.stringify(result));
    else if (Array.isArray(result)) result.forEach(directory => console.log(directory));
    else console.log(result.path);
    return 0;
  }
  if (command === 'rc') {
    const { initPrefix, installPath, userPrefix } = require('./user-prefix.cjs');
    const { userRcStatus, installUserRc } = require('./bshrc.cjs');
    const usage = 'Usage: yhwh rc [--rc-only | --status]\nInstall ~/.rc shell setup and source it from the host shell startup files.';
    if (rest.length > 1) throw new Error(usage);
    if (rest[0] === '--status') { console.log(JSON.stringify(await userRcStatus())); return 0; }
    if (['--rc-only', '--bshrc-only'].includes(rest[0])) {
      const prefix = userPrefix();
      await initPrefix(prefix);
      console.log(await installUserRc({ prefix }));
      return 0;
    }
    if (['-h', '--help'].includes(rest[0])) { console.log(usage); return 0; }
    if (rest.length) throw new Error(usage);
    const result = await installPath();
    for (const file of result.files) console.log(file);
    for (const message of result.errors) console.error(`yhwh rc: ${message}`);
    return result.errors.length ? 1 : 0;
  }
  if (command === 'cvnt') return require('./cvnt.cjs').main(rest, execute);
  if (command === 'get' || command === 'set') {
    if (rest[0] === 'at') { await anchor.cli(command, rest.slice(1)); return 0; }
    const usage = `Usage: yhwh ${command} at`;
    if (rest.length === 1 && ['-h', '--help'].includes(rest[0])) { console.log(usage); return 0; }
    throw new Error(usage);
  }
  if (command === 'ps') { await anchor.list(rest); return 0; }
  if (command === 'internals') {
    const usage = 'Usage: yhwh internals getat | setat [DIRECTORY]';
    if (!rest.length || (rest.length === 1 && ['-h', '--help'].includes(rest[0]))) { console.log(usage); return 0; }
    const action = anchor.internals.get(rest[0]);
    if (!action) throw new Error(usage);
    await anchor.cli(action, rest.slice(1), true);
    return 0;
  }
  if (command === '@-get' || command === '@-set') {
    await anchor.cli(anchor.internals.get(command), rest, true);
    return 0;
  }
  if (command === 'un') {
    const [subcommand, ...values] = rest;
    if (subcommand === 'new') return universe('nu', values);
    if (subcommand === 'ls') return universe('nu', ['--list', ...values]);
    if (subcommand === 'cd' || subcommand === 'go') return universe(subcommand, values);
    const usage = 'un new   Create a universe\nun cd    Enter a universe and set @\nun go    Run a shell with a new /\nun ls    List seed templates\nOther subcommands use the installed or configured lord provider.';
    if (subcommand && !['-h', '--help'].includes(subcommand)) {
      const program = await require('./un-provider.cjs').resolveProvider({ configure: lordSourceSetting, output: chunk => process.stderr.write(chunk) });
      return execute(program, rest, { env: { ...process.env, PATH: [path.dirname(program), process.env.PATH].filter(Boolean).join(path.delimiter) } });
    }
    console.log(usage);
    return 0;
  }
  if (['nu', 'cd', 'go'].includes(command.toLowerCase())) return universe(command.toLowerCase(), rest);
  if (command === 'inbox') {
    const usage = 'Usage: yhwh inbox [MESSAGE-ID [--sources]]';
    if (rest.length === 1 && ['-h', '--help'].includes(rest[0])) {
      console.log(`${usage}\nList bundled YHWH email subjects and IDs, or read a message. Use --sources to expand the source footer.`);
      return 0;
    }
    if (rest.length > 2 || (rest.length === 2 && rest[1] !== '--sources') || rest[0] === '--sources') throw new Error(usage);
    const { primarySender, inboxLetters, inboxLetter, attachmentsFor, citationFor } = require('./inbox.cjs');
    if (!rest.length) {
      for (const letter of inboxLetters) console.log(`${letter.id}\t${letter.title}`);
      return 0;
    }
    const letter = inboxLetter(rest[0]);
    if (!letter) throw new Error(`Unknown YHWH email: ${rest[0]}. Run yhwh inbox to list messages.`);
    const words = JSON.parse(fs.readFileSync(paths.etc('default', 'words.json'), 'utf8'));
    console.log(`From: YHWH <${letter.sender || primarySender}>\n${letter.to ? `To: ${letter.to}\n` : ''}Subject: ${letter.title}\n\n${words[letter.textKey]}`);
    if (letter.source) console.log(`${letter.source.label} · ${letter.source.url}`);
    if (letter.songId) {
      const track = require('./levels.cjs').songs.find(track => track.id === letter.songId && track.asset);
      if (track) {
        const filename = paths.share('assets', 'songs', track.asset).replaceAll("'", "'\"'\"'");
        console.log(`Watch ${track.label} · yhwh open '${filename}'`);
      }
    }
    for (const attachment of attachmentsFor(letter)) console.log(paths.share('assets', 'mail', attachment.name));
    const citation = citationFor(letter);
    if (citation) {
      const { mailSourceText, mailSourcesLabel } = require('./mail-source-text.cjs');
      console.log(`\n${mailSourcesLabel}`);
      if (rest[1] === '--sources') console.log(`\n${await mailSourceText(citation)}`);
    }
    return 0;
  }
  if(command==='keys')return require('./keys-cli.cjs').main(rest);
  if(command==='completion') {
    const shell=rest[0]||'bash';if(!['bash','zsh'].includes(shell))throw new Error('Use completion bash|zsh.');
    process.stdout.write(fs.readFileSync(paths.completion(shell),'utf8'));return 0;
  }
  if (command === '_complete' && rest[0] === '--shell') {
    const suggestions = await require('./completion.cjs').suggestion(rest.slice(1), {
      interfaces, prompts: prompts.commands,
      commands: commandNames(),
      tabs: async () => {
        const { windows, tabPosition } = require('./tab-sessions.cjs');
        const sessions = await windows();
        return sessions.flatMap((window, i) => window.tabs.map((tab, j) => ({ window: i + 1, tab: tabPosition(tab, j) })));
      },
    });
    for (const [kind, value] of suggestions) {
      if (!/[\r\n\t]/.test(value)) console.log(`${kind}\t${value}`);
    }
    return 0;
  }
  if(command==='_complete'){console.log((await require('./workflow.cjs').complete(rest[0])).join('\n'));return 0;}
  if(command==='open') {
    const requested = interfaces.includes(rest[0]) || aliases.has(rest[0]) ? rest.shift() : process.env.YHWH_INTERFACE || 'el';
    const name = aliases.get(requested) || requested;
    if (name === 'el' && !commands().has('el'))
      return execute(path.join(paths.root, 'bin/yhwh-el'), rest, { env: { ...process.env, YHWH_INTERFACE: 'el' } });
    const client=commands().get(name);
    if(!client)throw new Error('Unknown interface: '+name);
    return execute(client, name === 'wnix' ? ['open', ...rest] : rest, {env:{...process.env,YHWH_INTERFACE:name}});
  }
  if(command==='add') {
    const workflow = require('./workflow.cjs');
    if (rest[0] === '--task') return workflow.main(command, rest.slice(1));
    if (rest[0] === '--list' || (!rest.length && process.stdin.isTTY) ||
        (rest.length === 1 && await workflow.isAddTask(rest[0]))) return workflow.main(command, rest);
  }
  if(prompts.commands.includes(command))return prompts.main(command,rest);
  if(workflows.includes(command))return require('./workflow.cjs').main(command,rest);
  if(files.includes(command)){await require('../tools/default/cli.cjs').main([command,...rest]);return process.exitCode||0;}
  const external=commands().get(aliases.get(command) || command);
  if(external){
    const active=JSON.parse(process.env.YHWH_COMMAND_STACK||'[]');
    if(active.includes(external))throw new Error('Recursive external command: '+command);
    return execute(external,rest,{env:{...process.env,YHWH_COMMAND_STACK:JSON.stringify([...active,external])}});
  }
  try { return await prompts.infer(command, rest); }
  catch (error) {
    console.error(`yhwh: unknown command '${command}'. See 'yhwh --help'. ${error.message}`);
    return 127;
  }
}
async function lordSourceSetting() {
  const variant = process.env.YHWH_INTERFACE === 'three' ? 'three' : undefined;
  const config = await require('../yhwh-default/app/config.cjs').resolveConfig(process.cwd(), { variant });
  return config.environment.YHWH_LORD_IS || config.values.lord_source;
}

async function universe(command, args) {
  const { parseArgs } = require('node:util');
  const { seeds } = require('./universe-seeds.cjs');
  const universes = require('./universes.cjs');
  const help = {
    nu: 'Usage: yhwh nu DIRECTORY [--template ID | --from IMAGE]\n       yhwh nu --list',
    cd: 'Usage: cd -- "$(yhwh cd DIRECTORY)"\nPrint the absolute path of a directory. The calling shell owns cd.',
    go: 'Usage: yhwh go [DIRECTORY] [--root] [--mount PATH ...] [--mount-rw PATH ...] [--network] [--sudo] [-- /absolute/guest/command ARG ...]\n       yhwh go [DIRECTORY] [--root] --native [-- /absolute/guest/command ARG ...]\n--native runs system chroot, using sudo when needed. Run guest code you trust as root.',
  };
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) { console.log(help[command]); return 0; }
  const delimiter = args.indexOf('--');
  const cut = command === 'go' && delimiter >= 0 ? delimiter : args.length;
  const options = command === 'nu' ? { list: { type: 'boolean' }, template: { type: 'string' }, from: { type: 'string' } } :
    command === 'go' ? { mount: { type: 'string', multiple: true }, 'mount-rw': { type: 'string', multiple: true }, network: { type: 'boolean' }, sudo: { type: 'boolean' }, root: { type: 'boolean' }, native: { type: 'boolean' } } : {};
  const { values, positionals } = parseArgs({ args: args.slice(0, cut), options, allowPositionals: true });
  if (command === 'nu') {
    if (values.list && args.length === 1) {
      for (const seed of seeds) console.log(`${seed.id}\t${seed.label}\t${seed.image || seed.description}`);
      return 0;
    }
    if (positionals.length !== 1 || values.list || (values.from !== undefined && values.template !== undefined)) throw new Error(help.nu);
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    try {
      console.log(await universes.create(positionals[0], values.from === undefined ? values.template || 'plain' : 'oci', values.from,
        { signal: controller.signal, configure: lordSourceSetting, output: chunk => process.stderr.write(chunk) }));
      return 0;
    } finally { process.off('SIGINT', stop); process.off('SIGTERM', stop); }
  }
  if (positionals.length > 1) throw new Error(help[command]);
  if (command === 'cd') { console.log(await universes.enter(positionals[0] || '.')); return 0; }
  const target = await universes.go(positionals[0] || '.', {
    mounts: values.mount, writableMounts: values['mount-rw'], network: values.network, sudo: values.sudo, raw: values.root, native: values.native,
    startup: cut === args.length ? paths.etc('shell', 'guest') : undefined,
    command: cut < args.length ? args.slice(cut + 1) : undefined,
  });
  return execute(target.program, target.args, { cwd: target.cwd });
}
module.exports={main,commands,execute};
