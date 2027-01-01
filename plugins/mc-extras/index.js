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

// Diagnostics: report which wiring the plugin can actually reach —
// node agent, file API, server.properties, whitelist.json, icon.
async function diag(ctx) {
  var out = { ok: true, checks: [] };
  function add(name, ok, detail) {
    out.checks.push({ name: name, ok: !!ok, detail: detail || "" });
  }
  var server;
  try {
    server = await getServer(ctx);
    add("Panel database", true, "server row found");
  } catch (e) {
    add("Panel database", false, String(e && e.message || e));
    return out;
  }
  add("Node assigned", !!server.node, server.node ? server.node.name : "no node");
  if (!server.node) return out;
  add("Node agent", server.node.lastSeenAt ? true : false,
    server.node.lastSeenAt ? "last seen " + new Date(server.node.lastSeenAt).toISOString().slice(0, 16).replace("T", " ") + "Z" : "never seen");

  // Agent reachability + file API probe.
  try {
    var health = await agentCall(ctx, server, "GET", "/health");
    add("Agent API", health && health.ok !== false, "responding");
  } catch (e) {
    add("Agent API", false, String(e && e.message || e).slice(0, 120));
    return out;
  }

  var files = ["server.properties", "whitelist.json", "server-icon.png", "eula.txt"];
  try {
    var d = await agentCall(ctx, server, "GET", "/v1/servers/" + server.uuid + "/files?path=");
    var names = (d.entries || []).map(function (e) { return e.name; });
    for (var i = 0; i < files.length; i++) {
      var has = names.indexOf(files[i]) !== -1;
      add("File: " + files[i], has, has ? "present" : "missing");
    }
  } catch (e) {
    add("File API", false, String(e && e.message || e).slice(0, 120));
  }
  return out;
}

// ---------- page ----------

var CSS =
  ".mx-card{background:var(--card,#11161d);border:1px solid var(--border,#232b36);border-radius:12px;padding:20px;margin-bottom:16px}" +
  ".mx-card h3{margin:0 0 4px;font-size:15px}" +
  ".mx-card p.hint{margin:0 0 14px;font-size:12px;color:var(--muted,#8b93a3)}" +
  ".mx-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}" +
  ".mx-in{background:var(--bg,#0b0f14);border:1px solid var(--border,#232b36);border-radius:8px;color:inherit;padding:8px 10px;font-size:14px;min-width:0}" +
  ".mx-btn{background:var(--accent,#5b8cff);color:#fff;border:0;border-radius:8px;padding:8px 14px;font-size:14px;font-weight:600;cursor:pointer}" +
  ".mx-btn:disabled{opacity:.5;cursor:default}" +
  ".mx-btn.ghost{background:transparent;border:1px solid var(--border,#232b36);color:inherit}" +
  ".mx-btn.danger{background:transparent;border:1px solid #ef4444;color:#ef4444}" +
  ".mx-msg{font-size:13px;margin-top:10px;min-height:1em}" +
  ".mx-msg.err{color:#ef4444}.mx-msg.ok{color:#34d399}" +
  ".mx-wl{list-style:none;margin:12px 0 0;padding:0;max-height:280px;overflow:auto}" +
  ".mx-wl li{display:flex;justify-content:space-between;align-items:center;padding:7px 4px;border-bottom:1px solid var(--border,#232b36);font-size:14px}" +
  ".mx-wl .uuid{color:var(--muted,#8b93a3);font-size:11px;font-family:monospace}" +
  ".mx-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}" +
  "textarea.mx-in{width:100%;min-height:90px;font-family:inherit}" +
  ".mx-icon{width:64px;height:64px;border-radius:8px;border:1px solid var(--border,#232b36);object-fit:cover;background:#000}" +
  ".mx-checks{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}" +
  ".mx-checks li{display:flex;align-items:center;gap:9px;font-size:13px;padding:7px 10px;border:1px solid var(--border,#232b36);border-radius:8px;background:var(--bg,#0b0f14)}" +
  ".mx-checks .st{width:9px;height:9px;border-radius:50%;flex:none}" +
  ".mx-checks .st.ok{background:#34d399;box-shadow:0 0 6px #34d39988}" +
  ".mx-checks .st.bad{background:#ef4444}" +
  ".mx-checks .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
  ".mx-checks .dt{color:var(--muted,#8b93a3);font-size:11px;flex:none}" +
  ".mx-checks .sum{margin-left:auto;font-size:11px;color:var(--muted,#8b93a3);flex:none}";

function page(ctx) {
  return {
    title: "Minecraft Extras",
    html:
      '<style>' + CSS + '</style>' +
      '<div class="mx-card"><h3>Wiring</h3>' +
      '<p class="hint">Live check of everything this tab connects to — node agent, file API and the files each feature uses.</p>' +
      '<ul class="mx-checks" id="mx-diag"><li><span class="st"></span><span class="nm">Checking…</span></li></ul>' +
      '<div class="mx-msg" id="mx-diag-msg"></div></div>' +

      '<div class="mx-card"><h3>Server MOTD</h3>' +
      '<p class="hint">The message shown in the server list. Supports § color codes and \n for line breaks. Requires a restart to apply.</p>' +
      '<div class="mx-row"><input id="mx-motd" class="mx-in" style="flex:1;min-width:220px" maxlength="120" placeholder="Loading…" />' +
      '<button class="mx-btn" id="mx-motd-save">Save MOTD</button>' +
      '<label style="font-size:13px;color:var(--muted,#8b93a3)"><input type="checkbox" id="mx-motd-restart" /> restart after save</label></div>' +
      '<div class="mx-msg" id="mx-motd-msg"></div></div>' +

      '<div class="mx-card"><h3>Server icon</h3>' +
      '<p class="hint">PNG image, 64×64 recommended. Saved as server-icon.png — shows in the server list within a minute.</p>' +
      '<div class="mx-row"><img id="mx-icon-img" class="mx-icon" alt="current icon" />' +
      '<input type="file" id="mx-icon-file" accept="image/png" class="mx-in" style="max-width:280px" />' +
      '<button class="mx-btn" id="mx-icon-save">Upload icon</button></div>' +
      '<div class="mx-msg" id="mx-icon-msg"></div></div>' +

      '<div class="mx-card"><h3>Whitelist</h3>' +
      '<p class="hint">Players allowed to join. Names get offline-mode UUIDs automatically — for online-mode servers paste <code>Name|uuid</code> pairs. Changes need a restart or <code>/whitelist reload</code>.</p>' +
      '<div class="mx-row"><input id="mx-wl-name" class="mx-in" style="flex:1;min-width:180px" maxlength="16" placeholder="Player name" />' +
      '<button class="mx-btn" id="mx-wl-add">Add</button>' +
      '<label style="font-size:13px;color:var(--muted,#8b93a3)"><input type="checkbox" id="mx-wl-restart" /> restart after change</label></div>' +
      '<ul class="mx-wl" id="mx-wl-list"></ul>' +
      '<div class="mx-msg" id="mx-wl-msg"></div>' +
      '<div style="margin-top:16px;border-top:1px solid var(--border,#232b36);padding-top:14px">' +
      '<p class="hint" style="margin-bottom:8px">Bulk sync — paste names (one per line or comma-separated, optional <code>Name|uuid</code>) to merge into the whitelist:</p>' +
      '<textarea id="mx-wl-sync" class="mx-in" placeholder="Notch\nAlex|069a79f4-44e9-4726-a5be-fca90e38aaf5"></textarea>' +
      '<div class="mx-row" style="margin-top:8px"><button class="mx-btn ghost" id="mx-wl-sync-btn">Sync list</button></div>' +
      '<div class="mx-msg" id="mx-wl-sync-msg"></div></div></div>' +

      '<div class="mx-card"><h3>Plan size (no reinstall)</h3>' +
      '<p class="hint">Resize RAM/CPU/disk without recreating the server — files and world are untouched. Applies live where the agent supports it.</p>' +
      '<div class="mx-grid" id="mx-resize-grid"></div>' +
      '<div class="mx-msg" id="mx-resize-msg"></div></div>' +

      '<scr' + 'ipt>' +
      '(function(){' +
      'var SID = ' + JSON.stringify(ctx.serverId || "") + ';' +
      'var API = "/api/plugins/mc-extras?server=" + encodeURIComponent(SID);' +
      'var FILES = "/api/servers/" + encodeURIComponent(SID) + "/files";' +
      'function $(id){return document.getElementById(id);}' +
      'function msg(id, t, ok){var e=$(id);e.textContent=t||"";e.className="mx-msg "+(ok===true?"ok":ok===false?"err":"");}' +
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

      // ---- wiring diagnostics ----' +
      'call("diag").then(function(d){' +
      '  var ul = $("mx-diag"); ul.innerHTML = "";' +
      '  if(!d || !d.checks){ ul.innerHTML = \'<li><span class="st bad"></span><span class="nm">Diagnostics unavailable</span></li>\'; return; }' +
      '  var pass = 0;' +
      '  d.checks.forEach(function(c){' +
      '    var li = document.createElement("li");' +
      '    li.innerHTML = \'<span class="st \'+(c.ok?"ok":"bad")+\'"></span>\' +' +
      '      \'<span class="nm">\'+c.name+\'</span>\' +' +
      '      \'<span class="dt">\'+(c.detail||"")+\'</span>\';' +
      '    if(c.ok) pass++;' +
      '    ul.appendChild(li);' +
      '  });' +
      '  msg("mx-diag-msg", pass + "/" + d.checks.length + " checks passing", pass === d.checks.length);' +
      '}).catch(function(){ $("mx-diag").innerHTML = \'<li><span class="st bad"></span><span class="nm">Diagnostics request failed</span></li>\'; });' +

      // ---- MOTD ----' +
      'readFile("server.properties").then(function(d){' +
      '  if(d && typeof d.content === "string"){' +
      '    var m = d.content.match(/^motd\\s*=\\s*(.*)$/m);' +
      '    $("mx-motd").value = m ? m[1] : "";' +
      '  } else { $("mx-motd").value = ""; }' +
      '}).catch(function(){});' +
      '$("mx-motd-save").onclick = function(){' +
      '  var v = $("mx-motd").value;' +
      '  msg("mx-motd-msg","Saving…");' +
      '  readFile("server.properties").then(function(d){' +
      '    if(!d || typeof d.content !== "string") return {error:"server.properties not found"};' +
      '    var c = d.content;' +
      '    var line = "motd=" + v;' +
      '    if(/^motd\\s*=.*$/m.test(c)){ c = c.replace(/^motd\\s*=.*$/m, line); }' +
      '    else { c = c.replace(/\\s*$/, "\\n") + line + "\\n"; }' +
      '    return writeFile("server.properties", c);' +
      '  }).then(function(r){' +
      '    if(r && r.ok !== false){ msg("mx-motd-msg","Saved" + ($("mx-motd-restart").checked?" — restarting":" — restart the server to apply"), true); restartIf($("mx-motd-restart").checked); }' +
      '    else { msg("mx-motd-msg", (r && r.error) || "Save failed", false); }' +
      '  }).catch(function(e){ msg("mx-motd-msg", String(e), false); });' +
      '};' +

      // ---- icon ----' +
      '// (binary preview isn\'t possible through the text file API — show a badge instead)' +
      'fetch(FILES + "?path=").then(function(r){return r.json();}).then(function(d){' +
      '  var has = d && d.entries && d.entries.some(function(e){return e.name === "server-icon.png";});' +
      '  if(has){ var img=$("mx-icon-img"); img.style.display="none";' +
      '    var badge=document.createElement("span"); badge.textContent="custom icon set";' +
      '    badge.style.cssText="font-size:12px;color:#34d399;align-self:center"; img.parentNode.insertBefore(badge,img.nextSibling); }' +
      '}).catch(function(){});' +
      '$("mx-icon-save").onclick = function(){' +
      '  var f = $("mx-icon-file").files[0];' +
      '  if(!f){ msg("mx-icon-msg","Pick a PNG first.", false); return; }' +
      '  if(f.size > 1024*1024){ msg("mx-icon-msg","Icon must be under 1 MB.", false); return; }' +
      '  msg("mx-icon-msg","Uploading…");' +
      '  var rd = new FileReader();' +
      '  rd.onload = function(){' +
      '    var b64 = String(rd.result).split(",")[1] || "";' +
      '    writeFile("server-icon.png", b64, "base64").then(function(r){' +
      '      if(r && r.ok !== false){ msg("mx-icon-msg","Icon uploaded — may take a minute to show in the server list.", true); location.reload(); }' +
      '      else { msg("mx-icon-msg",(r&&r.error)||"Upload failed", false); }' +
      '    }).catch(function(e){ msg("mx-icon-msg", String(e), false); });' +
      '  };' +
      '  rd.readAsDataURL(f);' +
      '};' +

      // ---- whitelist ----' +
      'function wlRefresh(){' +
      '  call("wlList").then(function(d){' +
      '    var ul = $("mx-wl-list"); ul.innerHTML = "";' +
      '    if(!d || !d.entries || !d.entries.length){ ul.innerHTML = \'<li style="color:var(--muted,#8b93a3)">Whitelist is empty</li>\'; return; }' +
      '    d.entries.forEach(function(e){' +
      '      var li = document.createElement("li");' +
      '      li.innerHTML = \'<span>\' + e.name + \' <span class="uuid">\' + e.uuid + \'</span></span>\';' +
      '      var b = document.createElement("button");' +
      '      b.className = "mx-btn danger"; b.textContent = "Remove"; b.style.padding = "4px 10px";' +
      '      b.onclick = function(){' +
      '        call("wlRemove", {uuid: e.uuid, restart: $("mx-wl-restart").checked ? "1" : "0"}).then(function(r){' +
      '          msg("mx-wl-msg", r.ok ? "Removed " + e.name : (r.error||"Failed"), r.ok); if(r.ok) wlRefresh();' +
      '        });' +
      '      };' +
      '      li.appendChild(b); ul.appendChild(li);' +
      '    });' +
      '  }).catch(function(){ $("mx-wl-list").innerHTML = \'<li style="color:#ef4444">Failed to load whitelist</li>\'; });' +
      '}' +
      '$("mx-wl-add").onclick = function(){' +
      '  var n = $("mx-wl-name").value.trim(); if(!n) return;' +
      '  call("wlAdd", {name: n, restart: $("mx-wl-restart").checked ? "1" : "0"}).then(function(r){' +
      '    msg("mx-wl-msg", r.ok ? "Added " + n : (r.error||"Failed"), r.ok); if(r.ok){ $("mx-wl-name").value=""; wlRefresh(); }' +
      '  });' +
      '};' +
      '$("mx-wl-sync-btn").onclick = function(){' +
      '  var names = $("mx-wl-sync").value; if(!names.trim()) return;' +
      '  msg("mx-wl-sync-msg","Syncing…");' +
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
      '    wrap.innerHTML = "<label style=\'font-size:12px;color:var(--muted,#8b93a3)\'>" + f[0] + "</label>" +' +
      '      "<input class=\'mx-in\' type=\'number\' data-k=\'" + f[0] + "\' value=\'" + f[2] + "\' min=\'" + f[3] + "\' max=\'" + f[4] + "\' step=\'" + f[5] + "\' style=\'width:100%;margin-top:4px\' />";' +
      '    grid.appendChild(wrap);' +
      '  });' +
      '  var btn = document.createElement("div");' +
      '  btn.style.gridColumn = "1 / -1";' +
      '  btn.innerHTML = \'<button class="mx-btn" id="mx-resize-go" style="width:100%">Apply new size</button>\';' +
      '  grid.appendChild(btn);' +
      '  $("mx-resize-go").onclick = function(){' +
      '    var mem = grid.querySelector(\'[data-k="memoryMb"]\').value;' +
      '    var cpu = grid.querySelector(\'[data-k="cpuPercent"]\').value;' +
      '    var disk = grid.querySelector(\'[data-k="diskMb"]\').value;' +
      '    if(!confirm("Resize server to " + mem + "MB RAM / " + cpu + "% CPU / " + disk + "MB disk? The container limits update live — no reinstall.")) return;' +
      '    msg("mx-resize-msg","Applying…");' +
      '    call("resize", {memoryMb: mem, cpuPercent: cpu, diskMb: disk}).then(function(r){' +
      '      msg("mx-resize-msg", r.ok ? "Size updated." : (r.error||"Failed"), r.ok);' +
      '      if(r.ok) setTimeout(function(){ location.reload(); }, 800);' +
      '    });' +
      '  };' +
      '}).catch(function(){});' +
      '})();' +
      '</scr' + 'ipt>'
  };
}

module.exports = {
  pages: { extras: page },
  diag: diag,
  info: info,
  resize: resize,
  power: power,
  wlList: wlList,
  wlAdd: wlAdd,
  wlRemove: wlRemove,
  wlSync: wlSync,
};
