// Outback Mods — live mod/modpack browser + installer for the server manager.
// Sources: Modrinth (free API) + CurseForge (needs API key in plugin config).
// The "Mods" tab only renders on minecraft-java servers with a
// fabric/forge/neoforge loader (see plugin.json ui.serverTabs).
//
// Interactive bits: dropdowns call /api/plugins/outback-mods (GET, action=
// search|...) and Install buttons POST action=install which invokes this
// plugin's `resolve(ctx, params)` → { url, path } — the panel then downloads
// the file and writes it into the server's mods/ folder via the node agent.

var CF_LOADER_TYPE = { fabric: 4, forge: 1, neoforge: 6 }; // CurseForge ModLoaderType
var CF_CLASS = { mod: 6, modpack: 4471 };                // CurseForge classId
var MR_TYPE = { mod: "mod", modpack: "modpack" };         // Modrinth project_type

function detectLoader(ctx) {
  var l = (ctx.server && ctx.server.loader || "").toLowerCase();
  if (l.indexOf("neoforge") !== -1) return "neoforge";
  if (l.indexOf("fabric") !== -1) return "fabric";
  if (l.indexOf("forge") !== -1) return "forge";
  var cfg = (ctx.config && ctx.config.defaultLoader) || "fabric";
  return CF_LOADER_TYPE[cfg] ? cfg : "fabric";
}

function mcVersion(ctx) {
  var m = String((ctx.server && ctx.server.version) || "").match(/\d+\.\d+(\.\d+)?/);
  return m ? m[0] : null;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function safeId(s) {
  return String(s == null ? "" : s).replace(/[^a-zA-Z0-9._-]/g, "");
}

function fmt(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return String(n);
}

async function fetchModrinth(ctx, loader, version, limit, type) {
  var facets = [["project_type:" + (MR_TYPE[type] || "mod")], ["categories:" + loader]];
  if (version) facets.push(["versions:" + version]);
  var url = "https://api.modrinth.com/v2/search?limit=" + limit +
    "&facets=" + encodeURIComponent(JSON.stringify(facets));
  var res = await ctx.http.get(url, { headers: { "User-Agent": "OutbackPanel/1.0" } });
  if (!res.ok) return { error: "Modrinth HTTP " + res.status };
  var data = await res.json();
  return {
    items: (data.hits || []).map(function (h) {
      return {
        id: h.slug,
        name: h.title,
        summary: h.description,
        downloads: h.downloads,
        url: "https://modrinth.com/" + (type === "modpack" ? "modpack" : "mod") + "/" + h.slug,
        icon: h.icon_url,
      };
    }),
  };
}

async function fetchCurseforge(ctx, loader, version, limit, type) {
  var key = String((ctx.config && ctx.config.curseforgeApiKey) || "").trim();
  if (!key) return { skipped: true };
  var q = "https://api.curseforge.com/v1/mods/search?gameId=432" +
    "&classId=" + (CF_CLASS[type] || 6) +
    "&pageSize=" + limit + "&sortField=6&sortOrder=desc";
  var lt = CF_LOADER_TYPE[loader];
  if (lt && version) {
    // CurseForge requires modLoaderType paired with gameVersion.
    q += "&modLoaderType=" + lt + "&gameVersion=" + encodeURIComponent(version);
  } else if (version) {
    q += "&gameVersion=" + encodeURIComponent(version);
  }
  var res = await ctx.http.get(q, { headers: { "x-api-key": key, "Accept": "application/json" } });
  if (!res.ok) return { error: "CurseForge HTTP " + res.status };
  var data = await res.json();
  return {
    items: (data.data || []).map(function (m) {
      return {
        id: String(m.id),
        name: m.name,
        summary: m.summary,
        downloads: m.downloadCount,
        url: (m.links && m.links.websiteUrl) || "https://www.curseforge.com/minecraft/mc-mods/" + m.id,
        icon: m.logo && m.logo.thumbnailUrl,
      };
    }),
  };
}

function installButton(serverId, source, id) {
  var sid = safeId(serverId);
  var js =
    "(function(b){b.disabled=true;b.textContent='Installing…';" +
    "fetch('/api/plugins/outback-mods?server=" + sid + "&action=install&source=" + source + "&id=" + safeId(id) + "',{method:'POST'})" +
    ".then(function(r){return r.json()})" +
    ".then(function(j){b.textContent=j.ok?(j.restarted?'Installed · restarted':'Installed — restart to apply'):'Failed: '+(j.error||'error')})" +
    ".catch(function(){b.textContent='Failed'})})";
  return "<button class=\"btn\" onclick=\"" + js.replace(/"/g, "&quot;") + "\">Install</button>";
}

function section(title, result, serverId, sourceKey, installable) {
  var h = "<h3>" + esc(title) + "</h3>";
  if (result.skipped) return h + '<p class="muted">Add a CurseForge API key in the plugin config to enable this source.</p>';
  if (result.error) return h + '<p class="muted">' + esc(result.error) + "</p>";
  if (!result.items || !result.items.length) return h + '<p class="muted">No results for this loader/version.</p>';
  var rows = result.items
    .map(function (m) {
      var icon = m.icon ? '<img src="' + esc(m.icon) + '" width="24" height="24" style="border-radius:4px;vertical-align:middle"> ' : "";
      var actions =
        "<a class=\"btn\" href=\"" + esc(m.url) + "\" target=\"_blank\" rel=\"noopener\">View</a> " +
        (installable ? installButton(serverId, sourceKey, m.id) : "");
      return "<tr><td>" + icon + "<a href=\"" + esc(m.url) + "\" target=\"_blank\" rel=\"noopener\"><strong>" + esc(m.name) + "</strong></a></td>" +
        "<td>" + esc(m.summary) + "</td><td>" + fmt(m.downloads) + "</td><td>" + actions + "</td></tr>";
    })
    .join("");
  return h + '<table><thead><tr><th>Name</th><th>Description</th><th>Downloads</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>";
}

async function resultsHtml(ctx, source, type) {
  var cfg = ctx.config || {};
  var loader = detectLoader(ctx);
  var version = mcVersion(ctx);
  var limit = Math.min(Math.max(parseInt(cfg.resultsPerSource, 10) || 12, 1), 50);
  var serverId = ctx.serverId || "";
  var sources = source === "both" ? ["modrinth", "curseforge"] : [source];
  var installable = type === "mod"; // modpacks are manual installs for now

  var jobs = sources.map(function (s) {
    var p = s === "modrinth"
      ? (cfg.modrinthEnabled === false ? Promise.resolve({ skipped: true }) : fetchModrinth(ctx, loader, version, limit, type))
      : fetchCurseforge(ctx, loader, version, limit, type);
    return p.then(function (r) { return [s === "modrinth" ? "Modrinth" : "CurseForge", r, s]; });
  });
  var settled = await Promise.all(jobs);
  return settled
    .map(function (pair) { return section(pair[0], pair[1], serverId, pair[2], installable); })
    .join("");
}

function controlsHtml(serverId) {
  var api = "/api/plugins/outback-mods";
  var reload =
    "(function(s,t){var d=document.getElementById('obm-results');" +
    "d.innerHTML='<p class=&quot;muted&quot;>Loading…</p>';" +
    "fetch('" + api + "?server=" + encodeURIComponent(serverId) + "&source='+s.value+'&type='+t.value)" +
    ".then(function(r){return r.json()})" +
    ".then(function(j){d.innerHTML=j.html||'<p class=&quot;muted&quot;>No results</p>'})" +
    ".catch(function(){d.innerHTML='<p class=&quot;muted&quot;>Failed to load results</p>'})})";
  return "<div style=\"display:flex;gap:12px;flex-wrap:wrap;margin:.75rem 0\">" +
    "<label style=\"font-size:.85rem\">Source " +
    "<select id=\"obm-source\" onchange=\"" + reload + "(this,document.getElementById('obm-type'))\">" +
    "<option value=\"modrinth\" selected>Modrinth</option><option value=\"curseforge\">CurseForge</option><option value=\"both\">Both</option>" +
    "</select></label>" +
    "<label style=\"font-size:.85rem\">Type " +
    "<select id=\"obm-type\" onchange=\"" + reload + "(this,document.getElementById('obm-source'))\">" +
    "<option value=\"mod\" selected>Mods</option><option value=\"modpack\">Modpacks</option>" +
    "</select></label></div>";
}

// ---- install resolution: pick the right file for this server ----

async function resolveModrinth(ctx, id, loader, version) {
  var q = "loaders=" + encodeURIComponent(JSON.stringify([loader]));
  if (version) q += "&game_versions=" + encodeURIComponent(JSON.stringify([version]));
  var res = await ctx.http.get("https://api.modrinth.com/v2/project/" + id + "/version?" + q, {
    headers: { "User-Agent": "OutbackPanel/1.0" },
  });
  if (!res.ok) throw new Error("Modrinth version lookup failed: HTTP " + res.status);
  var versions = await res.json();
  if (!versions.length) throw new Error("no " + loader + (version ? " " + version : "") + " version found");
  var files = versions[0].files || [];
  var file = files.filter(function (f) { return f.primary && /\.jar$/i.test(f.filename || ""); })[0] ||
             files.filter(function (f) { return /\.jar$/i.test(f.filename || ""); })[0];
  if (!file) throw new Error("no jar file in latest version");
  return { url: file.url, path: "mods/" + file.filename, restart: true };
}

async function resolveCurseforge(ctx, id, loader, version) {
  var key = String((ctx.config && ctx.config.curseforgeApiKey) || "").trim();
  if (!key) throw new Error("CurseForge API key required for installs");
  var res = await ctx.http.get("https://api.curseforge.com/v1/mods/" + id, {
    headers: { "x-api-key": key, "Accept": "application/json" },
  });
  if (!res.ok) throw new Error("CurseForge mod lookup failed: HTTP " + res.status);
  var mod = await res.json();
  var indexes = mod.latestFilesIndexes || [];
  var lt = CF_LOADER_TYPE[loader];
  var pick =
    indexes.filter(function (i) { return version && i.gameVersion === version && lt && i.modLoader && i.modLoader.type === lt; })[0] ||
    indexes.filter(function (i) { return lt && i.modLoader && i.modLoader.type === lt; })[0] ||
    indexes[0];
  if (!pick || !pick.fileId) throw new Error("no compatible file found on CurseForge");
  var fid = pick.fileId;
  var url = "https://mediafilez.forgecdn.net/files/" + Math.floor(fid / 1000) + "/" + (fid % 1000) + "/" + fid + "/" + pick.filename;
  return { url: url, path: "mods/" + pick.filename, restart: true };
}

module.exports = {
  pages: {
    mods: async function (ctx) {
      var s = ctx.server || {};
      var loader = detectLoader(ctx);
      var version = mcVersion(ctx);
      var initial = await resultsHtml(ctx, "modrinth", "mod");
      return {
        title: "Mod Browser",
        html:
          "<h2>Mod Browser</h2>" +
          "<p>Server: <strong>" + esc(s.name || "unknown") + "</strong> · Loader: <code>" + esc(loader) + "</code>" +
          (version ? " · MC " + esc(version) : " · MC version unknown") + "</p>" +
          controlsHtml(ctx.serverId || "") +
          '<div id="obm-results">' + initial + "</div>",
      };
    },
  },

  // Called by /api/plugins/outback-mods (GET) when a dropdown changes.
  search: async function (ctx, params) {
    var source = ["modrinth", "curseforge", "both"].indexOf(params.source) !== -1 ? params.source : "modrinth";
    var type = params.type === "modpack" ? "modpack" : "mod";
    return { html: await resultsHtml(ctx, source, type) };
  },

  // Called by POST /api/plugins/outback-mods?action=install.
  // params: { source: 'modrinth'|'curseforge', id: project slug or mod id }
  resolve: async function (ctx, params) {
    var loader = detectLoader(ctx);
    var version = mcVersion(ctx);
    if (params.source === "curseforge") {
      return resolveCurseforge(ctx, String(params.id || ""), loader, version);
    }
    return resolveModrinth(ctx, String(params.id || ""), loader, version);
  },
};
