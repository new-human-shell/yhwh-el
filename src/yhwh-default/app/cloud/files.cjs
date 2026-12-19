const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { pipeline } = require("node:stream/promises");

// File operations accept slash-separated descendants, never absolute paths,
// dot trees (including .git and .yhwh) or symlink shortcuts.
function parts(relative) {
  const values = relative.split("/");
  for (const part of values) {
    if (
      !part ||
      part.startsWith(".") ||
      /[\\\x00-\x1f]/.test(part) ||
      (process.platform === "win32" && /[:*?"<>|]|[. ]$/.test(part))
    )
      throw new Error("Choose a visible path inside the box.");
  }
  return values;
}

async function directory(root, names, create) {
  let current = root;
  for (const name of ["", ...names]) {
    current = path.join(current, name);
    if (name && create) {
      await fs.mkdir(current, { mode: 0o700 }).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
    }
    if (!(await fs.lstat(current)).isDirectory())
      throw new Error(`Expected a folder at ${current}`);
  }
  return current;
}

async function plain(file) {
  const stat = await fs.lstat(file).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (stat && !stat.isFile())
    throw new Error(`Expected a regular file at ${file}`);
  return stat;
}

async function text(file) {
  return (await plain(file)) ? fs.readFile(file, "utf8") : "";
}

function info(relative, stat) {
  return { path: relative, size: stat.size, mtime: stat.mtimeMs };
}

async function check(file, expected) {
  const stat = await plain(file);
  if (expected === undefined) return stat;
  if (
    expected === null
      ? stat
      : !stat || expected.size !== stat.size || expected.mtime !== stat.mtimeMs
  )
    throw new Error(
      "File changed on disk. Refresh before saving " +
        path.basename(file) +
        ".",
    );
  return stat;
}

// Only serialize the final compare and swap. A slow download can never block
// writing a note, and an intervening save will invalidate its precondition.
const pending = new Map();
function exclusive(filename, fn) {
  const next = (pending.get(filename) || Promise.resolve()).then(fn, fn);
  pending.set(filename, next);
  const finish = () => {
    if (pending.get(filename) === next) pending.delete(filename);
  };
  next.then(finish, finish);
  return next;
}

async function atomic(file, data, expected) {
  const tmp = path.join(path.dirname(file), `.yhwh-${randomUUID()}`);
  const handle = await fs.open(tmp, "wx", 0o600);
  try {
    // Accept a native response stream for media, or bytes for editor saves.
    try {
      if (data?.getReader) await pipeline(data, handle.createWriteStream());
      else {
        await handle.writeFile(data);
        await handle.sync();
      }
    } finally {
      await handle.close();
    }
    const saved = await plain(tmp);
    return await exclusive(file, async () => {
      const current = await check(file, expected);
      if (expected === null) {
        try {
          await fs.link(tmp, file);
        } catch (error) {
          if (!["ENOTSUP", "EPERM", "EXDEV"].includes(error.code)) throw error;
          await fs.copyFile(tmp, file, fs.constants.COPYFILE_EXCL);
          return plain(file);
        }
      } else {
        if (current) await fs.chmod(tmp, current.mode & 0o777);
        await fs.rename(tmp, file);
      }
      return saved;
    });
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

function files(root) {
  async function resolve(relative, create = false) {
    const names = parts(relative);
    const file = names.pop();
    return path.join(await directory(root, names, create), file);
  }
  async function list() {
    const all = [];
    async function walk(dir, prefix) {
      const entries = (await fs.readdir(dir, { withFileTypes: true })).filter(
        (entry) => !entry.name.startsWith(".") && !entry.isSymbolicLink(),
      );
      // A book can have thousands of siblings. Bound the number of in-flight
      // calls and keep their order without one round trip per file.
      for (let i = 0; i < entries.length; i += 32) {
        const batch = entries.slice(i, i + 32);
        const stats = await Promise.all(
          batch.map((entry) =>
            entry.isFile() ? plain(path.join(dir, entry.name)) : undefined,
          ),
        );
        for (const [index, entry] of batch.entries()) {
          const relative = prefix + entry.name;
          if (entry.isDirectory())
            await walk(path.join(dir, entry.name), `${relative}/`);
          else if (stats[index]) all.push(info(relative, stats[index]));
        }
      }
    }
    await walk(await directory(root, [], false), "");
    return all;
  }
  async function write(relative, data, expected) {
    const file = await resolve(relative, true);
    return info(relative, await atomic(file, data, expected));
  }
  async function readable(relative, expected) {
    const file = await resolve(relative);
    const stat = await check(file, expected);
    if (!stat) throw new Error(`File no longer exists: ${relative}`);
    return { file, stat };
  }
  async function remove(relative, expected) {
    if (!expected) throw new Error("Refresh before moving a file to trash.");
    const file = await resolve(relative);
    const names = parts(relative);
    const name = names.pop();
    return exclusive(file, async () => {
      await check(file, expected);
      const trash = await directory(
        root,
        [".yhwh", "trash", randomUUID(), ...names],
        true,
      );
      await check(file, expected);
      await fs.rename(file, path.join(trash, name));
    });
  }
  // Read only these two sets of direct children. Hidden paths stay outside
  // the file listing and normal read, write and WebDAV operations.
  async function snippets() {
    await directory(root, [], false);
    const styles = new Map();
    for (const source of [".obsidian", ".yhwh"]) {
      const parent = path.join(root, source);
      const dir = path.join(parent, "snippets");
      try {
        if (
          !(await fs.lstat(parent)).isDirectory() ||
          !(await fs.lstat(dir)).isDirectory()
        )
          continue;
        const names = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of names) {
          if (
            !entry.isFile() ||
            entry.name.startsWith(".") ||
            !entry.name.endsWith(".css")
          )
            continue;
          const name = path.basename(entry.name, ".css");
          styles.set(name, await text(path.join(dir, entry.name)));
        }
      } catch (error) {
        if (!["ENOENT", "EACCES"].includes(error.code)) throw error;
      }
    }
    return [...styles.keys()]
      .sort()
      .map((name) => ({ name, css: styles.get(name) }));
  }
  async function settings() {
    return path.join(await directory(root, [".yhwh"], true), "settings");
  }
  return { list, write, readable, remove, settings, snippets };
}

module.exports = { files, plain, atomic, text, parts };
