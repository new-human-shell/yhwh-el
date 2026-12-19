// One pass over a complete local listing and a complete DAV listing. The caller
// persists only successful pairs, keyed by local box, server URL and account.
export function parseListing(xml, url, parser = new DOMParser()) {
  const doc = parser.parseFromString(xml, "application/xml");
  const all = (node, name) =>
    Array.from(node.getElementsByTagNameNS("DAV:", name));
  const text = (node, name) => all(node, name)[0]?.textContent.trim();
  if (
    doc.documentElement.localName !== "multistatus" ||
    doc.getElementsByTagName("parsererror").length
  )
    throw Error("Incomplete WebDAV listing");
  return all(doc, "response").map((node) => {
    const href = text(node, "href");
    if (!href || /%2f|%5c/i.test(href)) throw Error("Invalid WebDAV path");
    const target = new URL(href, url);
    if (target.origin !== new URL(url).origin) throw Error("Unexpected server");
    return {
      path: decodeURIComponent(target.pathname),
      directory: all(node, "collection").length > 0,
      etag: text(node, "getetag"),
    };
  });
}
export function decode(data) {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes(data));
}
export function bytes(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
export function encode(data) {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (bytes.toBase64) return bytes.toBase64();
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}
export const same = (a, b) =>
  !!a && !!b && a.size === b.size && a.mtime === b.mtime;
export const safe = (path) =>
  path
    .split("/")
    .every(
      (part) => part && !part.startsWith(".") && !/[\\\x00-\x1f]/.test(part),
    );
export async function sync(request, state, options = {}) {
  const { url } = options.url ? options : await request("connection", {});
  const root = decodeURIComponent(new URL(url).pathname);
  const {
    parse = parseListing,
    decode: unpack = decode,
    progress = () => {},
    busy = () => false,
    changed = () => {},
    conflict = () => {},
  } = options;
  const remote = new Map(),
    folders = new Set([""]);
  async function dav(method, path, headers = {}, extra = {}) {
    const result = await request("dav", { method, path, headers, ...extra });
    if (result.status < 200 || result.status >= 300)
      throw Error(
        method +
          " " +
          (path || "/") +
          " · " +
          result.status +
          (result.status === 401 ? " · Check your sign-in" : ""),
      );
    return result;
  }
  const local = new Map(
    (await request("list", {}))
      .filter((f) => safe(f.path))
      .map((f) => [f.path, f]),
  );
  for (const folder of folders) {
    const response = await dav("PROPFIND", folder, { Depth: "1" });
    let self = false;
    for (const item of parse(unpack(response.data), url)) {
      const base = root + folder;
      if (
        item.directory &&
        item.path.replace(/\/$/, "") === base.slice(0, -1)
      ) {
        self = true;
        continue;
      }
      const name = item.path.slice(base.length).replace(/\/$/, "");
      if (!item.path.startsWith(base) || name.includes("/") || !name)
        throw Error("Unexpected DAV entry");
      if (!safe(name)) continue;
      if (item.directory) folders.add(folder + name + "/");
      else {
        if (!/^"[^"]+"$/.test(item.etag))
          throw Error("Missing strong ETag for " + name);
        remote.set(folder + name, item.etag);
      }
    }
    if (!self) throw Error("Incomplete listing for " + folder);
  }
  const paths = new Set([
    ...local.keys(),
    ...remote.keys(),
    ...Object.keys(state).map((k) => k.slice(1)),
  ]);
  let done = 0;
  const errors = [];
  const deletions = [];
  for (const path of paths) {
    const key = "/" + path;
    const file = local.get(path),
      etag = remote.get(path),
      base = state[key];
    if (!file && !etag) {
      delete state[key];
      continue;
    }
    if (busy(path)) continue;
    const localChanged = !same(file, base);
    const remoteChanged = etag !== base?.etag;
    if (!localChanged && !remoteChanged) continue;
    progress(++done, path);
    try {
      if (base && ((!file && !remoteChanged) || (!etag && !localChanged))) {
        deletions.push({ file, etag, key, path });
        continue;
      }
      if (!file || (!localChanged && etag)) {
        const result = await dav(
          "GET",
          path,
          { "If-Match": etag },
          { download: path, expected: file ?? null },
        );
        state[key] = { ...result.file, etag };
        changed(path, result.file);
        continue;
      }
      // On diverging histories preserve BOTH versions. Don't overwrite a
      // racing server edit. A retry can reconcile an interrupted upload.
      if (etag && remoteChanged) {
        if (file.size <= 2097152) {
          const result = await dav("GET", path, { "If-Match": etag });
          if ((await request("read", { path })) === result.data) {
            state[key] = { ...file, etag };
            continue;
          }
        } else if (options.compare) {
          const { equal } = await dav(
            "GET",
            path,
            { "If-Match": etag },
            { compare: path, expected: file },
          );
          if (equal) {
            state[key] = { ...file, etag };
            continue;
          }
        }
        const sibling = path.replace(
          /(\.[^./]+)?$/,
          " (cloud conflict " + Date.now() + ")$1",
        );
        const saved = await dav(
          "GET",
          path,
          { "If-Match": etag },
          { download: sibling, expected: null },
        );
        changed(sibling, saved.file);
        conflict(sibling);
      }
      let folder = "";
      for (const name of path.split("/").slice(0, -1)) {
        folder += name + "/";
        if (!folders.has(folder)) {
          await dav("MKCOL", folder);
          folders.add(folder);
        }
      }
      const put = await dav(
        "PUT",
        path,
        etag ? { "If-Match": etag } : { "If-None-Match": "*" },
        { upload: path, expected: file },
      );
      if (!put.etag) throw Error("No ETag returned for " + path);
      state[key] = { ...file, etag: put.etag };
    } catch (error) {
      errors.push(error);
    }
  }
  // A rename must finish copying before either side drops the original.
  if (errors.length) throw errors[0];
  // A reviewer can compare the current paths and versions with the batch
  // the user saw. Never apply a previous approval to a different batch.
  if (
    deletions.length &&
    (options.reviewDeletes
      ? !(await options.reviewDeletes(deletions))
      : deletions.length > (options.maxDeletes ?? 10) && !options.confirmDeletes)
  )
    throw Error("Review " + deletions.length + " deletions in Sync");
  for (const { file, etag, path, key } of deletions) {
    if (busy(path)) continue;
    if (file) {
      await request("remove", { path, expected: file });
      changed(path, null);
    } else await dav("DELETE", path, { "If-Match": etag });
    delete state[key];
  }
  return done;
}
