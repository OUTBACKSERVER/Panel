// Outback Plugins — Paper/Purpur/Spigot plugin browser + installer.
// Source: Hangar (hangar.papermc.io). Projects mirrored from Modrinth are
// resolved through the Modrinth API automatically.
// The "Plugins" tab only renders on minecraft-java servers with a
// paper/purpur/spigot loader (see plugin.json ui.serverTabs).

var HANGAR_API = "https://hangar.papermc.io/api/v1";

function detectLoader(ctx) {
  var l = (ctx.server && ctx.server.loader || "").toLowerCase();
  if (l.indexOf("purpur") !== -1) return "purpur";
  if (l.indexOf("spigot") !== -1) return "spigot";
  if (l.indexOf("paper") !== -1) return "paper";
  var cfg = (ctx.config && ctx.config.defaultLoader) || "paper";
  return ["paper", "purpur", "spigot"].indexOf(cfg) !== -1 ? cfg : "paper";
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
  return String(s == null ? "" : s).replace(/[^a-zA-Z0-9._/-]/g, "");
}

function fmt(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return String(n);
}

async function hangarGet(ctx, path) {
  var res = await ctx.http.get(HANGAR_API + path, { headers: { "User-Agent": "OutbackPanel/1.0" } });
  if (!res.ok) throw new Error("Hangar HTTP " + res.status);
  return res.json();
}

async function fetchHangar(ctx, query, limit) {
  var q = "?limit=" + limit + "&platform=PAPER";
  if (query) q += "&query=" + encodeURIComponent(query);
  var data = await hangarGet(ctx, "/projects" + q);
  return {
    items: (data.result || [])
      .filter(function (p) { return p.namespace && p.stats; })
      .map(function (p) {
        var owner = p.namespace.owner, slug = p.namespace.slug;
        return {
          id: owner + "/" + slug,
          name: p.name,
          summary: p.description || "",
          downloads: p.stats.downloads,
          url: "https://hangar.papermc.io/" + owner + "/" + slug,
          icon: p.avatarUrl,
        };
      }),
  };
}

function installButton(serverId, id) {
  var sid = safeId(serverId);
  var iid = safeId(id);
  var js =
    "(function(b){b.disabled=true;b.textContent='Installing…';" +
    "fetch('/api/plugins/outback-plugins?server=" + sid + "&action=install&id=" + iid + "',{method:'POST'})" +
    ".then(function(r){return r.json()})" +
    ".then(function(j){b.textContent=j.ok?(j.restarted?'Installed · restarted':'Installed — restart to apply'):'Failed: '+(j.error||'error')})" +
    ".catch(function(){b.textContent='Failed'})})";
  return "<button class=\"btn\" onclick=\"" + js.replace(/"/g, "&quot;") + "\">Install</button>";
}

function resultsHtml(items, serverId, query) {
  var h = "<h3>Hangar" + (query ? " — “" + esc(query) + "”" : " — popular") + "</h3>";
  if (!items.length) return h + '<p class="muted">No plugins found.</p>';
  var rows = items
    .map(function (m) {
      var icon = m.icon ? '<img src="' + esc(m.icon) + '" width="24" height="24" style="border-radius:4px;vertical-align:middle"> ' : "";
      return "<tr><td>" + icon + "<a href=\"" + esc(m.url) + "\" target=\"_blank\" rel=\"noopener\"><strong>" + esc(m.name) + "</strong></a></td>" +
        "<td>" + esc(m.summary) + "</td><td>" + fmt(m.downloads) + "</td><td>" +
        "<a class=\"btn\" href=\"" + esc(m.url) + "\" target=\"_blank\" rel=\"noopener\">View</a> " +
        installButton(serverId, m.id) + "</td></tr>";
    })
    .join("");
  return h + '<table><thead><tr><th>Plugin</th><th>Description</th><th>Downloads</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>";
}

async function runSearch(ctx, query) {
  var cfg = ctx.config || {};
  var limit = Math.min(Math.max(parseInt(cfg.resultsPerPage, 10) || 15, 1), 50);
  var data = await fetchHangar(ctx, query || "", limit);
  return resultsHtml(data.items, ctx.serverId || "", query || "");
}

function searchBoxHtml(serverId) {
  var js =
    "(function(i){var d=document.getElementById('obp-results');var q=i.value.trim();" +
    "d.innerHTML='<p class=&quot;muted&quot;>Searching…</p>';" +
    "fetch('/api/plugins/outback-plugins?server=" + safeId(serverId) + "&action=search&q='+encodeURIComponent(q))" +
    ".then(function(r){return r.json()})" +
    ".then(function(j){d.innerHTML=j.html||'<p class=&quot;muted&quot;>No results</p>'})" +
    ".catch(function(){d.innerHTML='<p class=&quot;muted&quot;>Search failed</p>'})})";
  return "<div style=\"margin:.75rem 0\">" +
    "<input id=\"obp-q\" type=\"text\" placeholder=\"Search Hangar plugins…\" " +
    "onchange=\"" + js.replace(/"/g, "&quot;") + "(this)\" " +
    "onkeydown=\"if(event.key==='Enter'){this.blur()}\" " +
    "style=\"width:100%;max-width:420px;padding:.5rem .75rem;border-radius:6px;border:1px solid var(--border);background:var(--background);color:var(--foreground)\"></div>";
}

// ---- install resolution ----

async function resolveViaModrinth(ctx, slug, mcVer) {
  var q = "";
  if (mcVer) q = "?game_versions=" + encodeURIComponent(JSON.stringify([mcVer]));
  var res = await ctx.http.get("https://api.modrinth.com/v2/project/" + slug + "/version" + q, {
    headers: { "User-Agent": "OutbackPanel/1.0" },
  });
  if (!res.ok) throw new Error("Modrinth lookup failed: HTTP " + res.status);
  var versions = await res.json();
  if (!versions.length) throw new Error("no compatible version on Modrinth");
  var files = versions[0].files || [];
  var file = files.filter(function (f) { return f.primary && /\.jar$/i.test(f.filename || ""); })[0] ||
             files.filter(function (f) { return /\.jar$/i.test(f.filename || ""); })[0];
  if (!file) throw new Error("no jar file found");
  return { url: file.url, path: "plugins/" + file.filename, restart: true };
}

async function resolveHangar(ctx, id, mcVer) {
  var parts = String(id || "").split("/");
  if (parts.length !== 2) throw new Error("invalid plugin id");
  var owner = parts[0], slug = parts[1];
  var data = await hangarGet(ctx, "/projects/" + owner + "/" + slug + "/versions?limit=10&platform=PAPER");
  var versions = data.result || [];
  if (!versions.length) throw new Error("no Paper versions found for this plugin");

  // Prefer a version that supports the server's MC version.
  var pick = versions[0];
  if (mcVer) {
    var match = versions.filter(function (v) {
      var plats = (v.platformDependenciesFormatted && v.platformDependenciesFormatted.PAPER) || [];
      return plats.some(function (p) {
        return p === mcVer || p.indexOf(mcVer + "-") === 0 || mcVer.indexOf(p + "-") === 0;
      });
    })[0];
    if (match) pick = match;
  }

  var dl = (pick.downloads && pick.downloads.PAPER) || {};
  var versionName = pick.name;

  // Projects mirrored from Modrinth expose externalUrl instead of a file.
  if (!dl.downloadUrl && dl.externalUrl && dl.externalUrl.indexOf("modrinth.com") !== -1) {
    var m = dl.externalUrl.match(/modrinth\.com\/(?:plugin|mod)\/([a-zA-Z0-9_-]+)/);
    if (m) return resolveViaModrinth(ctx, m[1], mcVer);
    throw new Error("plugin is hosted externally and could not be resolved");
  }

  var url = dl.downloadUrl ||
    HANGAR_API + "/projects/" + owner + "/" + slug + "/versions/" +
    encodeURIComponent(versionName) + "/PAPER/download";
  var filename = (dl.fileInfo && dl.fileInfo.name) || slug + "-" + versionName + ".jar";
  return { url: url, path: "plugins/" + filename, restart: true };
}

module.exports = {
  pages: {
    plugins: async function (ctx) {
      var s = ctx.server || {};
      var loader = detectLoader(ctx);
      var version = mcVersion(ctx);
      var initial = await runSearch(ctx, "");
      return {
        title: "Plugin Manager",
        html:
          "<h2>Plugin Manager</h2>" +
          "<p>Server: <strong>" + esc(s.name || "unknown") + "</strong> · Software: <code>" + esc(loader) + "</code>" +
          (version ? " · MC " + esc(version) : "") + " · Source: <a href=\"https://hangar.papermc.io\" target=\"_blank\" rel=\"noopener\">Hangar</a></p>" +
          searchBoxHtml(ctx.serverId || "") +
          '<div id="obp-results">' + initial + "</div>",
      };
    },
  },

  // Called by GET /api/plugins/outback-plugins?action=search&q=...
  search: async function (ctx, params) {
    return { html: await runSearch(ctx, String(params.q || "").slice(0, 100)) };
  },

  // Called by POST /api/plugins/outback-plugins?action=install&id=Owner/Slug
  resolve: async function (ctx, params) {
    return resolveHangar(ctx, String(params.id || ""), mcVersion(ctx));
  },
};
