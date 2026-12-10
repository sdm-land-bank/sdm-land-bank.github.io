// SID Dashboard page cache (V163.6, 8 Dec 2026). Opens index.html from the browser's own copy at once, then checks GitHub in the
// background; a changed page is stored and open tabs get a "new version" bar. blk-*.txt parts (hash in the name) are kept until a
// page no longer names them. Nothing else is touched (c.html, Supabase, maps go straight to the network). No user data is cached.
const C = "sid-page-v1";
const PAGE = new URL("./", self.registration.scope).pathname;
const isPage = (u) => u.origin === location.origin && (u.pathname === PAGE || u.pathname === PAGE + "index.html");
const isBlk = (u) => u.origin === location.origin && /\/blk-[\w-]+\.txt$/.test(u.pathname);
async function tidy(c, html) {
  for (const k of await c.keys()) { const p = new URL(k.url).pathname; if (isBlk(new URL(k.url)) && !html.includes(p.split("/").pop())) await c.delete(k); }
}
async function refresh(c, hit) {
  const res = await fetch(PAGE, { cache: "no-cache", credentials: "same-origin" });
  if (!res.ok || res.status !== 200 || res.redirected) return res;
  // 10 Dec 2026: compare the page TEXT, not etag/last-modified. GitHub's servers give the same file different dates/etags
  // (seen: 15:55:24 vs 15:55:30), so the old check showed "new version" bars with no release.
  const body = await res.clone().text();
  const changed = !hit || (await hit.clone().text()) !== body;
  if (changed) {
    await c.put(PAGE, res.clone());
    try { await tidy(c, body); } catch (e) {}
    if (hit) for (const w of await self.clients.matchAll({ type: "window" })) w.postMessage({ sid: "new-version" });
  }
  return res;
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== C) await caches.delete(k);
  await self.clients.claim();
  try { const c = await caches.open(C); if (!(await c.match(PAGE))) { const r = await fetch(PAGE, { credentials: "same-origin" }); if (r.ok && r.status === 200) await c.put(PAGE, r); } } catch (x) {}
})()));
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (isBlk(u)) {
    e.respondWith(caches.open(C).then((c) => c.match(u.pathname).then((hit) => hit || fetch(r).then((res) => { if (res.ok && res.status === 200) c.put(u.pathname, res.clone()); return res; }))));
    return;
  }
  if (r.mode === "navigate" && isPage(u)) {
    e.respondWith((async () => {
      const c = await caches.open(C); const hit = await c.match(PAGE);
      const net = refresh(c, hit);
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net.catch(() => fetch(r));
    })());
  }
});
