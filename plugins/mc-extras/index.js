// Minecraft Extras — adds an "MC Extras" tab to Minecraft servers with:
//   • MOTD editor (server.properties motd=)
//   • Server icon upload (server-icon.png)
//   • Whitelist sync (whitelist.json add/remove/bulk-paste)
//   • Plan resize without reinstall (RAM/CPU/disk via agent /resources)
//
// File reads/writes go through the panel's /api/servers/:id/files proxy
// (session auth) for properties/icon, while whitelist ops and resizing run
// as plugin actions so the node agent secret never reaches the browser.

var crypto = require("crypto");

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------- server-side helpers ----------

async function getServer(ctx) {
  var prisma = ctx.panel && ctx.panel.prisma;
  if (!prisma) throw new Error("panel access unavailable");
  return prisma.server.findUnique({
    where: { id: ctx.serverId },
    include: { node: true, user: { select: { id: true } } },
  });
}

function isOwnerOrStaff(ctx, server) {
  var u = ctx.user || {};
  return u.isStaff === true || (u.id && server.userId === u.id) || server.user.id === u.id;
}

async function agentCall(ctx, server, method, path, body) {
  if (!server.node) throw new Error("server has no node assigned");
  var base = server.node.scheme + "://" + server.node.fqdn;
  var headers = { Authorization: "Bearer " + server.node.secret };
  var res;
  if (method === "GET") {
    res = await ctx.http.get(base + path, { headers: headers });
  } else {
    res = await ctx.http.fetch(base + path, {
      method: method,
      headers: Object.assign({ "Content-Type": "application/json" }, headers),
      body: body === undefined ? "{}" : JSON.stringify(body),
    });
  }
  var data = await res.json().catch(function () { return {}; });
  if (!res.ok) throw new Error(data.error || ("agent HTTP " + res.status));
  return data;
}

async function readAgentFile(ctx, server, rel) {
  var data = await agentCall(ctx, server, "GET", "/v1/servers/" + server.uuid + "/file?path=" + encodeURIComponent(rel));
  return typeof data.content === "string" ? data.content : null;
}

async function writeAgentFile(ctx, server, rel, content) {
  return agentCall(ctx, server, "PUT", "/v1/servers/" + server.uuid + "/file", {
    path: rel, content: content,
  });
}

// Offline-mode UUID (name-based MD5), matching vanilla's OfflinePlayer derivation.
function offlineUuid(name) {
  var h = crypto.createHash("md5").update("OfflinePlayer:" + name, "utf8").digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  var hex = h.toString("hex");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

var UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
var NAME_RE = /^[A-Za-z0-9_]{1,16}$/;

async function loadWhitelist(ctx, server) {
  var raw = await readAgentFile(ctx, server, "whitelist.json");
  if (!raw) return [];
  try {
    var list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

async function saveWhitelist(ctx, server, list, restart) {
  await writeAgentFile(ctx, server, "whitelist.json", JSON.stringify(list, null, 2) + "\n");
  if (restart) await agentCall(ctx, server, "POST", "/v1/servers/" + server.uuid + "/restart").catch(function () {});
  return { ok: true, count: list.length };
}

// ---------- plugin actions (called via /api/plugins/mc-extras?action=..) ----------

async function info(ctx) {
  var server = await getServer(ctx);
  return {
    ok: true,
    memoryMb: server.memoryMb,
    cpuPercent: server.cpuPercent,
    diskMb: server.diskMb,
    status: server.status,
    node: server.node ? server.node.name : null,
  };
}

async function resize(ctx, p) {
  var server = await getServer(ctx);
  if (!isOwnerOrStaff(ctx, server)) return { ok: false, error: "Only the server owner can resize." };
  var mem = Math.floor(Number(p.memoryMb));
  var cpu = Math.floor(Number(p.cpuPercent));
  var disk = Math.floor(Number(p.diskMb));
  if (!(mem >= 512 && mem <= 65536)) return { ok: false, error: "RAM must be 512–65536 MB." };
  if (!(cpu >= 10 && cpu <= 800)) return { ok: false, error: "CPU must be 10–800%." };
  if (!(disk >= 1024 && disk <= 1048576)) return { ok: false, error: "Disk must be 1024–1048576 MB." };
  await agentCall(ctx, server, "POST", "/v1/servers/" + server.uuid + "/resources", {
    memoryMb: mem, cpuPercent: cpu,
  });
  await ctx.panel.prisma.server.update({
    where: { id: server.id },
    data: { memoryMb: mem, cpuPercent: cpu, diskMb: disk },
  });
  return { ok: true };
}

async function power(ctx, p) {
  var server = await getServer(ctx);
  if (!isOwnerOrStaff(ctx, server)) return { ok: false, error: "Forbidden" };
  var action = String(p.action || "");
  if (["start", "stop", "restart"].indexOf(action) === -1) return { ok: false, error: "invalid action" };
  await agentCall(ctx, server, "POST", "/v1/servers/" + server.uuid + "/" + action);
  var status = action === "stop" ? "STOPPING" : "STARTING";
  await ctx.panel.prisma.server.update({ where: { id: server.id }, data: { status: status } });
  return { ok: true };
}

async function wlList(ctx) {
  var server = await getServer(ctx);
  var list = await loadWhitelist(ctx, server);
  return { ok: true, entries: list.map(function (e) { return { uuid: e.uuid, name: e.name }; }) };
}

function findEntry(list, key) {
  var k = String(key || "").toLowerCase();
  for (var i = 0; i < list.length; i++) {
    if (String(list[i].uuid || "").toLowerCase() === k || String(list[i].name || "").toLowerCase() === k) return i;
  }
  return -1;
}

async function wlAdd(ctx, p) {
  var server = await getServer(ctx);
  if (!isOwnerOrStaff(ctx, server)) return { ok: false, error: "Forbidden" };
  var name = String(p.name || "").trim();
  var uuid = String(p.uuid || "").trim();
  if (!NAME_RE.test(name) && !UUID_RE.test(name)) return { ok: false, error: "Invalid player name." };
  var playerName = NAME_RE.test(name) ? name : null;
  var playerUuid = UUID_RE.test(uuid) ? uuid.toLowerCase() : null;
  if (!playerUuid && playerName) playerUuid = offlineUuid(playerName);
  if (!playerUuid) return { ok: false, error: "A UUID is required when adding by UUID-only." };
  if (!playerName) playerName = name;

  var list = await loadWhitelist(ctx, server);
  var idx = findEntry(list, playerUuid) !== -1 ? findEntry(list, playerUuid) : findEntry(list, playerName);
  if (idx === -1) {
    list.push({ uuid: playerUuid, name: playerName });
  } else {
    list[idx] = { uuid: playerUuid, name: playerName };
  }
  return saveWhitelist(ctx, server, list, p.restart === "1");
}

async function wlRemove(ctx, p) {
  var server = await getServer(ctx);
  if (!isOwnerOrStaff(ctx, server)) return { ok: false, error: "Forbidden" };
  var list = await loadWhitelist(ctx, server);
  var idx = findEntry(list, p.uuid || p.name || "");
  if (idx === -1) return { ok: false, error: "Player not on the whitelist." };
  list.splice(idx, 1);
  return saveWhitelist(ctx, server, list, p.restart === "1");
}

async function wlSync(ctx, p) {
  var server = await getServer(ctx);
  if (!isOwnerOrStaff(ctx, server)) return { ok: false, error: "Forbidden" };
  // Paste names (one per line or comma-separated) to merge into the whitelist.
  var names = String(p.names || "")
    .split(/[\s,;]+/)
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; })
    .slice(0, 500);
  if (!names.length) return { ok: false, error: "Paste at least one player name." };
  var list = await loadWhitelist(ctx, server);
  var added = 0;
  names.forEach(function (raw) {
    // Accept "Name" or "Name,uuid" pairs.
    var parts = raw.split("|");
    var nm = (parts[0] || "").trim();
    var uu = parts[1] && UUID_RE.test(parts[1].trim()) ? parts[1].trim().toLowerCase() : null;
    if (!nm || !NAME_RE.test(nm)) return;
    uu = uu || offlineUuid(nm);
    var idx = findEntry(list, uu);
    if (idx === -1) { list.push({ uuid: uu, name: nm }); added++; }
  });
  var res = await saveWhitelist(ctx, server, list, p.restart === "1");
  res.added = added;
  return res;
}

// ---------- page ----------

var CSS =
  ".mx-wrap{max-width:860px}" +
  ".mx-hero{position:relative;overflow:hidden;border-radius:16px;padding:26px 24px;margin-bottom:20px;" +
  "background:linear-gradient(135deg,#0e1a2b 0%,#101a12 55%,#0b0f14 100%);border:1px solid #1f2f3d}" +
  ".mx-hero::before{content:'';position:absolute;top:-60px;right:-40px;width:220px;height:220px;border-radius:50%;" +
  "background:radial-gradient(circle,rgba(52,211,153,.14),transparent 70%)}" +
  ".mx-hero::after{content:'';position:absolute;bottom:-70px;left:30%;width:200px;height:200px;border-radius:50%;" +
  "background:radial-gradient(circle,rgba(91,140,255,.12),transparent 70%)}" +
  ".mx-hero h2{margin:0;font-size:22px;font-weight:700;letter-spacing:-.02em;position:relative}" +
  ".mx-hero .sub{margin:4px 0 0;font-size:13px;color:#8b93a3;position:relative}" +
  ".mx-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;position:relative}" +
  ".mx-chip{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);" +
  "border-radius:999px;padding:5px 12px;font-size:12px;color:#c7cedb}" +
  ".mx-chip b{color:#fff;font-weight:600}" +
  ".mx-chip .dot{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 8px #34d399}" +
  ".mx-chip .dot.off{background:#64748b;box-shadow:none}" +
  ".mx-card{position:relative;background:linear-gradient(180deg,#11161d,#0e1319);border:1px solid #1f2937;border-radius:14px;" +
  "padding:20px 22px;margin-bottom:16px;overflow:hidden}" +
  ".mx-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,#34d399,#5b8cff);opacity:.7}" +
  ".mx-card h3{margin:0 0 3px;font-size:15px;font-weight:650;display:flex;align-items:center;gap:9px}" +
  ".mx-card h3 .ic{width:26px;height:26px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;" +
  "background:rgba(91,140,255,.12);border:1px solid rgba(91,140,255,.25);flex:none}" +
  ".mx-card h3 .ic svg{width:14px;height:14px;stroke:#7ea6ff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}" +
  ".mx-card p.hint{margin:0 0 16px;font-size:12.5px;color:#8b93a3;line-height:1.55}" +
  ".mx-card p.hint code,.mx-wl code{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);border-radius:5px;padding:1px 6px;font-size:11.5px}" +
  ".mx-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}" +
  ".mx-in{background:#0a0e13;border:1px solid #273244;border-radius:10px;color:#e6eaf2;padding:9px 12px;font-size:14px;min-width:0;transition:border-color .15s,box-shadow .15s}" +
  ".mx-in:focus{outline:none;border-color:#5b8cff;box-shadow:0 0 0 3px rgba(91,140,255,.15)}" +
  ".mx-btn{background:linear-gradient(135deg,#5b8cff,#4361e0);color:#fff;border:0;border-radius:10px;padding:9px 18px;font-size:13.5px;font-weight:600;cursor:pointer;transition:filter .15s,transform .1s}" +
  ".mx-btn:hover{filter:brightness(1.12)}.mx-btn:active{transform:translateY(1px)}" +
  ".mx-btn:disabled{opacity:.45;cursor:default;filter:none;transform:none}" +
  ".mx-btn.ghost{background:rgba(255,255,255,.04);border:1px solid #2a3648;color:#c7cedb}" +
  ".mx-btn.ghost:hover{background:rgba(255,255,255,.08);filter:none}" +
  ".mx-btn.danger{background:transparent;border:1px solid rgba(239,68,68,.5);color:#f87171}" +
  ".mx-btn.danger:hover{background:rgba(239,68,68,.1);filter:none}" +
  ".mx-msg{font-size:13px;margin-top:12px;min-height:1.1em;font-weight:500}" +
  ".mx-msg.err{color:#f87171}.mx-msg.ok{color:#34d399}" +
  ".mx-msg.busy{color:#7ea6ff}" +
  ".mx-wl{list-style:none;margin:14px 0 0;padding:0;max-height:300px;overflow:auto;border:1px solid #1f2937;border-radius:10px;background:#0a0e13}" +
  ".mx-wl li{display:flex;justify-content:space-between;align-items:center;padding:9px 14px;border-bottom:1px solid #161d27;font-size:14px}" +
  ".mx-wl li:last-child{border-bottom:0}" +
  ".mx-wl .who{display:flex;align-items:center;gap:10px}" +
  ".mx-av{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,#2dd4bf,#5b8cff);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}" +
  ".mx-wl .uuid{color:#5f6b7d;font-size:10.5px;font-family:ui-monospace,monospace}" +
  ".mx-wl .mx-btn{padding:4px 11px;font-size:12px}" +
  ".mx-wl .empty{color:#5f6b7d;font-size:13px;justify-content:center}" +
  ".mx-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}" +
  ".mx-grid label{font-size:11.5px;color:#8b93a3;text-transform:uppercase;letter-spacing:.06em;font-weight:600;display:block;margin-bottom:5px}" +
  ".mx-presets{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}" +
  ".mx-preset{background:rgba(52,211,153,.08);border:1px solid rgba(52,211,153,.3);color:#34d399;border-radius:999px;padding:4px 12px;font-size:12px;cursor:pointer;font-weight:600}" +
  ".mx-preset:hover{background:rgba(52,211,153,.16)}" +
  ".mx-iconwrap{display:flex;align-items:center;gap:16px}" +
  ".mx-icon{width:72px;height:72px;border-radius:14px;border:1px solid #273244;object-fit:cover;background:radial-gradient(circle at 30% 30%,#1c2530,#0a0e13);display:flex;align-items:center;justify-content:center;color:#3d4a5c;font-size:11px;text-align:center}" +
  "textarea.mx-in{width:100%;min-height:96px;font-family:inherit;resize:vertical}" +
  ".mx-check{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:#aab3c2;cursor:pointer;user-select:none}" +
  ".mx-check input{accent-color:#5b8cff;width:15px;height:15px}" +
  ".mx-foot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:6px}" +
  ".mx-hint-sm{font-size:11.5px;color:#5f6b7d}";

var ICONS = {
  motd: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>',
  icon: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L9 18"/></svg>',
  wl: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  size: '<svg viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>',
};

function page(ctx) {
  var srvName = "";
  try { srvName = (ctx.server && ctx.server.name) || ""; } catch (e) {}
  return {
    title: "Minecraft Extras",
    html:
      '<div class="mx-wrap">' +
      '<div class="mx-hero"><h2>Minecraft Extras</h2>' +
      '<p class="sub">' + esc(srvName || "Server") + ' · MOTD, icon, whitelist and plan size — no reinstall needed.</p>' +
      '<div class="mx-chips">' +
      '<span class="mx-chip"><span class="dot" id="mx-dot"></span><b id="mx-status">…</b></span>' +
      '<span class="mx-chip">RAM <b id="mx-chip-ram">—</b></span>' +
      '<span class="mx-chip">CPU <b id="mx-chip-cpu">—</b></span>' +
      '<span class="mx-chip">Disk <b id="mx-chip-disk">—</b></span>' +
      '</div></div>' +

      '<div class="mx-card"><h3><span class="ic">' + ICONS.motd + '</span>Server MOTD</h3>' +
      '<p class="hint">Shown in the Minecraft server list. § color codes and the two characters \\n make line breaks. Requires a restart (or /reload on some setups) to apply.</p>' +
      '<div class="mx-row"><input id="mx-motd" class="mx-in" style="flex:1;min-width:220px" maxlength="120" placeholder="Loading…" />' +
      '<button class="mx-btn" id="mx-motd-save">Save MOTD</button>' +
      '<label class="mx-check"><input type="checkbox" id="mx-motd-restart" /> restart after save</label></div>' +
      '<div class="mx-msg" id="mx-motd-msg"></div></div>' +

      '<div class="mx-card"><h3><span class="ic">' + ICONS.icon + '</span>Server icon</h3>' +
      '<p class="hint">PNG, 64×64 recommended, under 1&nbsp;MB. Saved as <code>server-icon.png</code> — appears in the server list within a minute, no restart needed.</p>' +
      '<div class="mx-iconwrap">' +
      '<div class="mx-icon" id="mx-icon-img">no<br/>icon</div>' +
      '<div style="flex:1;min-width:220px"><div class="mx-row"><input type="file" id="mx-icon-file" accept="image/png" class="mx-in" style="flex:1" />' +
      '<button class="mx-btn" id="mx-icon-save">Upload</button></div>' +
      '<div class="mx-msg" id="mx-icon-msg"></div></div></div></div>' +

      '<div class="mx-card"><h3><span class="ic">' + ICONS.wl + '</span>Whitelist</h3>' +
      '<p class="hint">Players allowed to join. Names get offline-mode UUIDs automatically — for online-mode servers use <code>Name|uuid</code>. Changes need a restart or <code>/whitelist reload</code>.</p>' +
      '<div class="mx-row"><input id="mx-wl-name" class="mx-in" style="flex:1;min-width:180px" maxlength="16" placeholder="Player name" />' +
      '<button class="mx-btn" id="mx-wl-add">Add player</button>' +
      '<label class="mx-check"><input type="checkbox" id="mx-wl-restart" /> restart after change</label></div>' +
      '<ul class="mx-wl" id="mx-wl-list"></ul>' +
      '<div class="mx-msg" id="mx-wl-msg"></div>' +
      '<div style="margin-top:18px;border-top:1px solid #1f2937;padding-top:16px">' +
      '<p class="hint" style="margin-bottom:10px"><b style="color:#c7cedb">Bulk sync</b> — paste names (one per line or comma-separated, optional <code>Name|uuid</code>) to merge into the whitelist:</p>' +
      '<textarea id="mx-wl-sync" class="mx-in" placeholder="Notch\nAlex|069a79f4-44e9-4726-a5be-fca90e38aaf5"></textarea>' +
      '<div class="mx-row" style="margin-top:10px"><button class="mx-btn ghost" id="mx-wl-sync-btn">Sync list</button>' +
      '<span class="mx-hint-sm" id="mx-wl-count"></span></div>' +
      '<div class="mx-msg" id="mx-wl-sync-msg"></div></div></div>' +

      '<div class="mx-card"><h3><span class="ic">' + ICONS.size + '</span>Plan size — no reinstall</h3>' +
      '<p class="hint">Resize RAM, CPU and disk without recreating the server. Files and world stay untouched; RAM/CPU limits apply live on the node.</p>' +
      '<div class="mx-grid" id="mx-resize-grid"></div>' +
      '<div class="mx-presets" id="mx-presets"></div>' +
      '<div class="mx-msg" id="mx-resize-msg"></div></div>' +

      '<div class="mx-foot"><span class="mx-hint-sm">Minecraft Extras · runs entirely through your panel session</span></div>' +

      '<scr' + 'ipt>' +
      '(function(){' +
      'var SID = ' + JSON.stringify(ctx.serverId || "") + ';' +
      'var API = "/api/plugins/mc-extras?server=" + encodeURIComponent(SID);' +
      'var FILES = "/api/servers/" + encodeURIComponent(SID) + "/files";' +
      'function $(id){return document.getElementById(id);}' +
      'function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}' +
      'function msg(id, t, ok){var e=$(id);if(!e)return;e.textContent=t||"";e.className="mx-msg "+(ok===true?"ok":ok===false?"err":ok==="busy"?"busy":"");}' +
      'function call(action, params){' +
      '  var q = API + "&action=" + action;' +
      '  if(params){for(var k in params){q += "&" + encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);}}' +
      '  return fetch(q).then(function(r){return r.json();});' +
      '}' +
      'function readFile(path){return fetch(FILES + "?file=" + encodeURIComponent(path)).then(function(r){return r.json();});}' +
      'function writeFile(path, content, encoding){' +
      '  return fetch(FILES, {method:"PUT",headers:{"Content-Type":"application/json"},' +
      '    body: JSON.stringify({path:path, content:content, encoding:encoding})}).then(function(r){return r.json();});}' +
      'function restartIf(on){if(on){call("power",{action:"restart"}).catch(function(){});}}' +
      'function fmtMb(mb){mb=Number(mb)||0;if(mb>=1024)return (mb/1024).toFixed(mb%1024?1:0)+" GB";return mb+" MB";}' +

      // ---- header stats ----' +
      'call("info").then(function(d){' +
      '  if(!d||!d.ok)return;' +
      '  $("mx-status").textContent = d.status || "—";' +
      '  $("mx-dot").className = "dot" + (d.status === "ONLINE" ? "" : " off");' +
      '  $("mx-chip-ram").textContent = fmtMb(d.memoryMb);' +
      '  $("mx-chip-cpu").textContent = (d.cpuPercent||0) + "%";' +
      '  $("mx-chip-disk").textContent = fmtMb(d.diskMb);' +
      '}).catch(function(){});' +

      // ---- MOTD ----' +
      'readFile("server.properties").then(function(d){' +
      '  if(d && typeof d.content === "string"){' +
      '    var m = d.content.match(/^motd\\s*=\\s*(.*)$/m);' +
      '    $("mx-motd").value = m ? m[1] : "";' +
      '  }' +
      '}).catch(function(){});' +
      '$("mx-motd-save").onclick = function(){' +
      '  var v = $("mx-motd").value;' +
      '  msg("mx-motd-msg","Saving…","busy");' +
      '  readFile("server.properties").then(function(d){' +
      '    if(!d || typeof d.content !== "string") return {error:"server.properties not found"};' +
      '    var c = d.content;' +
      '    var line = "motd=" + v;' +
      '    if(/^motd\\s*=.*$/m.test(c)){ c = c.replace(/^motd\\s*=.*$/m, line); }' +
      '    else { c = c.replace(/\\s*$/, "\\n") + line + "\\n"; }' +
      '    return writeFile("server.properties", c);' +
      '  }).then(function(r){' +
      '    if(r && r.ok !== false){ msg("mx-motd-msg","Saved" + ($("mx-motd-restart").checked?" — restarting now":" — restart the server to apply"), true); restartIf($("mx-motd-restart").checked); }' +
      '    else { msg("mx-motd-msg", (r && r.error) || "Save failed", false); }' +
      '  }).catch(function(e){ msg("mx-motd-msg", String(e), false); });' +
      '};' +

      // ---- icon ----' +
      'fetch(FILES + "?path=").then(function(r){return r.json();}).then(function(d){' +
      '  var has = d && d.entries && d.entries.some(function(e){return e.name === "server-icon.png";});' +
      '  if(has){ var ic=$("mx-icon-img"); ic.textContent="custom icon set"; ic.style.color="#34d399"; ic.style.fontSize="12px"; }' +
      '}).catch(function(){});' +
      '$("mx-icon-save").onclick = function(){' +
      '  var f = $("mx-icon-file").files[0];' +
      '  if(!f){ msg("mx-icon-msg","Pick a PNG first.", false); return; }' +
      '  if(f.size > 1024*1024){ msg("mx-icon-msg","Icon must be under 1 MB.", false); return; }' +
      '  msg("mx-icon-msg","Uploading…","busy");' +
      '  var rd = new FileReader();' +
      '  rd.onload = function(){' +
      '    var b64 = String(rd.result).split(",")[1] || "";' +
      '    writeFile("server-icon.png", b64, "base64").then(function(r){' +
      '      if(r && r.ok !== false){ msg("mx-icon-msg","Icon uploaded — may take a minute to show in the server list.", true); setTimeout(function(){location.reload();},900); }' +
      '      else { msg("mx-icon-msg",(r&&r.error)||"Upload failed", false); }' +
      '    }).catch(function(e){ msg("mx-icon-msg", String(e), false); });' +
      '  };' +
      '  rd.readAsDataURL(f);' +
      '};' +

      // ---- whitelist ----' +
      'function wlRefresh(){' +
      '  call("wlList").then(function(d){' +
      '    var ul = $("mx-wl-list"); ul.innerHTML = "";' +
      '    if(!d || !d.entries || !d.entries.length){ ul.innerHTML = \'<li class="empty">Whitelist is empty</li>\'; $("mx-wl-count").textContent=""; return; }' +
      '    $("mx-wl-count").textContent = d.entries.length + " entr" + (d.entries.length===1?"y":"ies");' +
      '    d.entries.forEach(function(e){' +
      '      var li = document.createElement("li");' +
      '      var who = document.createElement("span"); who.className="who";' +
      '      var av = document.createElement("span"); av.className="mx-av"; av.textContent=(e.name||"?").charAt(0).toUpperCase();' +
      '      var nm = document.createElement("span"); nm.innerHTML = esc(e.name) + \' <span class="uuid">\' + e.uuid + \'</span>\';' +
      '      who.appendChild(av); who.appendChild(nm);' +
      '      var b = document.createElement("button");' +
      '      b.className = "mx-btn danger"; b.textContent = "Remove";' +
      '      b.onclick = function(){' +
      '        call("wlRemove", {uuid: e.uuid, restart: $("mx-wl-restart").checked ? "1" : "0"}).then(function(r){' +
      '          msg("mx-wl-msg", r.ok ? "Removed " + e.name : (r.error||"Failed"), r.ok); if(r.ok) wlRefresh();' +
      '        });' +
      '      };' +
      '      li.appendChild(who); li.appendChild(b); ul.appendChild(li);' +
      '    });' +
      '  }).catch(function(){ $("mx-wl-list").innerHTML = \'<li class="empty" style="color:#f87171">Failed to load whitelist</li>\'; });' +
      '}' +
      '$("mx-wl-add").onclick = function(){' +
      '  var n = $("mx-wl-name").value.trim(); if(!n) return;' +
      '  msg("mx-wl-msg","Adding…","busy");' +
      '  call("wlAdd", {name: n, restart: $("mx-wl-restart").checked ? "1" : "0"}).then(function(r){' +
      '    msg("mx-wl-msg", r.ok ? "Added " + n : (r.error||"Failed"), r.ok); if(r.ok){ $("mx-wl-name").value=""; wlRefresh(); }' +
      '  });' +
      '};' +
      '$("mx-wl-sync-btn").onclick = function(){' +
      '  var names = $("mx-wl-sync").value; if(!names.trim()) return;' +
      '  msg("mx-wl-sync-msg","Syncing…","busy");' +
      '  call("wlSync", {names: names, restart: $("mx-wl-restart").checked ? "1" : "0"}).then(function(r){' +
      '    msg("mx-wl-sync-msg", r.ok ? ("Synced — added " + (r.added||0) + " new entr" + ((r.added||0)===1?"y":"ies")) : (r.error||"Failed"), r.ok);' +
      '    if(r.ok){ $("mx-wl-sync").value=""; wlRefresh(); }' +
      '  });' +
      '};' +
      'wlRefresh();' +

      // ---- resize ----' +
      'call("info").then(function(d){' +
      '  if(!d || !d.ok) return;' +
      '  var fields = [[' +
      '    ["memoryMb","RAM (MB)", d.memoryMb, 512, 65536, 512],' +
      '    ["cpuPercent","CPU (%)", d.cpuPercent, 10, 800, 100],' +
      '    ["diskMb","Disk (MB)", d.diskMb, 1024, 1048576, 5120]' +
      '  ]];' +
      '  var grid = $("mx-resize-grid");' +
      '  fields.forEach(function(f){' +
      '    var wrap = document.createElement("div");' +
      '    wrap.innerHTML = "<label>" + f[0] + "</label>" +' +
      '      "<input class=\'mx-in\' type=\'number\' data-k=\'" + f[0] + "\' value=\'" + f[2] + "\' min=\'" + f[3] + "\' max=\'" + f[4] + "\' step=\'" + f[5] + "\' style=\'width:100%\' />";' +
      '    grid.appendChild(wrap);' +
      '  });' +
      '  var presets = [["1024","100","10240","Small"],["2048","200","20480","Medium"],["4096","300","40960","Large"],["8192","400","81920","XL"]];' +
      '  var pr = $("mx-presets");' +
      '  presets.forEach(function(pr2){' +
      '    var b = document.createElement("button");' +
      '    b.className="mx-preset"; b.textContent=pr2[3]+" · "+fmtMb(pr2[0])+" / "+pr2[1]+"%";' +
      '    b.onclick=function(){' +
      '      grid.querySelector("[data-k=memoryMb]").value=pr2[0];' +
      '      grid.querySelector("[data-k=cpuPercent]").value=pr2[1];' +
      '      grid.querySelector("[data-k=diskMb]").value=pr2[2];' +
      '    };' +
      '    pr.appendChild(b);' +
      '  });' +
      '  var btn = document.createElement("div");' +
      '  btn.style.gridColumn = "1 / -1";' +
      '  btn.innerHTML = \'<button class="mx-btn" id="mx-resize-go" style="width:100%">Apply new size</button>\';' +
      '  grid.appendChild(btn);' +
      '  $("mx-resize-go").onclick = function(){' +
      '    var mem = grid.querySelector("[data-k=memoryMb]").value;' +
      '    var cpu = grid.querySelector("[data-k=cpuPercent]").value;' +
      '    var disk = grid.querySelector("[data-k=diskMb]").value;' +
      '    if(!confirm("Resize server to " + fmtMb(mem) + " RAM / " + cpu + "% CPU / " + fmtMb(disk) + " disk? Container limits update live — no reinstall.")) return;' +
      '    msg("mx-resize-msg","Applying…","busy");' +
      '    call("resize", {memoryMb: mem, cpuPercent: cpu, diskMb: disk}).then(function(r){' +
      '      msg("mx-resize-msg", r.ok ? "Size updated — refresh to see new values." : (r.error||"Failed"), r.ok);' +
      '      if(r.ok) setTimeout(function(){ location.reload(); }, 1200);' +
      '    });' +
      '  };' +
      '}).catch(function(){});' +
      '})();' +
      '</scr' + 'ipt>' +
      '</div>'
  };
}

module.exports = {
  pages: { extras: page },
  info: info,
  resize: resize,
  power: power,
  wlList: wlList,
  wlAdd: wlAdd,
  wlRemove: wlRemove,
  wlSync: wlSync,
};
