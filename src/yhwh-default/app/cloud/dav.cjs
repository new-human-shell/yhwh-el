const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { atomic, plain, parts } = require("./files.cjs");

function endpoint(value) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(url.protocol === "https:" || (local && url.protocol === "http:"))
  )
    throw new Error(
      "Use a secure WebDAV address without embedded login details.",
    );
  const relative = url.pathname.replace(/^\/|\/$/g, "");
  if (relative) parts(decodeURIComponent(relative));
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.href;
}

function address(base, relative) {
  if (!relative) return base;
  const elements = parts(relative.replace(/\/$/, "")).map(encodeURIComponent);
  return base + elements.join("/") + (relative.endsWith("/") ? "/" : "");
}

async function dav(remote, password, local, args, cancellation) {
  const { method, upload, download, compare, expected } = args;
  if (
    !["PROPFIND", "GET", "MKCOL", "PUT", "DELETE"].includes(method) ||
    (upload && method !== "PUT") ||
    ((download || compare) && method !== "GET")
  )
    throw new Error("Invalid WebDAV request.");
  const url = address(endpoint(remote.url), args.path);
  const headers = new Headers();
  for (const [key, value] of Object.entries(args.headers || {})) {
    if (/^(depth|if-match|if-none-match|content-type|accept)$/i.test(key))
      headers.set(key, value);
  }
  headers.set(
    "Authorization",
    `Basic ${Buffer.from(`${remote.user}:${password}`).toString("base64")}`,
  );
  let body = args.data ? Buffer.from(args.data, "base64") : undefined;
  if (upload) {
    const { file, stat } = await local.readable(upload, expected);
    headers.set("Content-Length", stat.size);
    body = stat.size ? createReadStream(file) : Buffer.alloc(0);
  }
  const timeout = AbortSignal.timeout(
    upload || download || compare ? 15 * 60_000 : 60_000,
  );
  const signal = cancellation
    ? AbortSignal.any([timeout, cancellation])
    : timeout;
  const response = await fetch(url, {
    method,
    headers,
    body,
    duplex: "half",
    redirect: "manual",
    signal,
  });
  const result = {
    status: response.status,
    etag: response.headers.get("etag") || "",
    data: "",
  };
  if (compare && response.status === 200) {
    // Compare bytes incrementally, without crossing the renderer bridge.
    const { file, stat } = await local.readable(compare, expected);
    const input = await fs.open(file, "r");
    let offset = 0;
    try {
      for await (const chunk of response.body) {
        const buffer = Buffer.allocUnsafe(chunk.length);
        const { bytesRead } = await input.read(buffer);
        if (bytesRead !== chunk.length || !buffer.equals(chunk)) {
          offset = -1;
          break;
        }
        offset += bytesRead;
      }
      result.equal = stat.size === offset;
    } finally {
      await input.close();
    }
  } else if (download && response.status === 200) {
    result.file = await local.write(download, response.body, expected);
  } else if (!download && response.ok && ["PROPFIND", "GET"].includes(method)) {
    result.data = Buffer.from(await response.arrayBuffer()).toString("base64");
  } else {
    await response.body?.cancel();
  }
  return result;
}

// Passwords are never part of the synced box or mirrored configuration.
// Bind the encrypted file to the chosen path, account and origin so editing a
// URL or substituting a box in the registry requires fresh authorization.
async function credentials(config, storage, keyring) {
  const saved = new Map();
  const session = new Map();
  const controllers = new Map();
  for (const line of (await config.read("clouds"))
    .split("\n")
    .filter(Boolean)) {
    const [id, url, user] = line.split("\t");
    saved.set(id, { url: endpoint(url), user });
  }
  const available = () =>
    storage.isEncryptionAvailable() &&
    !["basic_text", "unknown"].includes(storage.getSelectedStorageBackend?.());
  function key(box, remote) {
    const hash = createHash("sha256")
      .update([box.id, box.path, remote.url, remote.user].join("\0"))
      .digest("hex");
    return path.join(keyring, `${hash}.enc`);
  }
  async function connect(box, args) {
    const previous = saved.get(box.id);
    const temporary = !available();
    const next = new Map(saved);
    let filename;
    if (args.url) {
      const remote = { url: endpoint(args.url), user: args.user };
      if (!remote.user || /[:\x00-\x1f]/.test(remote.user) || !args.password)
        throw new Error("Enter your cloud username and password.");
      if (!temporary) {
        filename = key(box, remote);
        await fs.mkdir(keyring, { recursive: true, mode: 0o700 });
        await atomic(filename, storage.encryptString(args.password));
      }
      next.set(box.id, remote);
    } else next.delete(box.id);
    const lines = [...next]
      .map(([id, { url, user }]) => `${[id, url, user].join("\t")}\n`)
      .join("");
    await config.write("clouds", lines);
    controllers.get(box.id)?.abort();
    controllers.delete(box.id);
    if (args.url) {
      session.set(box.id, args.password);
      saved.set(box.id, next.get(box.id));
    } else {
      session.delete(box.id);
      saved.delete(box.id);
    }
    if (previous && key(box, previous) !== filename)
      await fs.rm(key(box, previous), { force: true });
    return { temporary };
  }
  async function connection(box) {
    const remote = saved.get(box.id);
    if (!remote) return null;
    return {
      ...remote,
      temporary: !available() || !(await plain(key(box, remote))),
    };
  }
  async function transfer(box, local, args) {
    const remote = saved.get(box.id);
    if (!remote) throw new Error("Connect this box to a cloud first.");
    if (!controllers.has(box.id))
      controllers.set(box.id, new AbortController());
    const { signal } = controllers.get(box.id);
    let password = session.get(box.id);
    if (!password) {
      try {
        if (!available()) throw new Error();
        password = storage.decryptString(await fs.readFile(key(box, remote)));
        signal.throwIfAborted();
        session.set(box.id, password);
      } catch {
        throw new Error("Enter your cloud password again in Sync.");
      }
    }
    return dav(remote, password, local, args, signal);
  }
  return { connect, connection, transfer };
}

module.exports = { endpoint, credentials, dav };
