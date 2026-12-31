module.exports = {
  init: function(ctx) {
    // Track which servers are currently online
    const onlineServers = new Set();
    
    // Main health check loop - runs every 60 seconds
    const healthCheck = setInterval(async function() {
      try {
        // Fetch all servers from the panel database
        const servers = await ctx.panel.prisma.server.findMany({});
        
        for (const server of servers) {
          const serverId = server.id;
          const currentStatus = server.status;
          
          // Check if server status changed from online to offline/crashed
          if (onlineServers.has(serverId) && (currentStatus === 'offline' || currentStatus === 'crashed')) {
            // Server just went offline or crashed - notify all admins
            await ctx.notify(null, 'Server Down Alert', `Server ${server.name} (ID: ${serverId}) has gone ${currentStatus}.`);
            onlineServers.delete(serverId);
          } else if (!onlineServers.has(serverId) && currentStatus === 'online') {
            // Server just came back online - optional: could notify here too
            onlineServers.add(serverId);
          }
        }
      } catch (error) {
        ctx.log('Health check error: ' + error.message);
      }
    }, 60000);
    
    return {
      name: 'Server Status Monitor',
      version: '1.0.0'
    };
  },

  // Rendered inside the server manager as a "Mods" tab — only on servers
  // whose game is in this tab's `games` list (minecraft-java here).
  pages: {
    mods: function(ctx) {
      var s = ctx.server || {};
      return {
        title: 'Mod Manager',
        html: '<h2>Mod Manager</h2>' +
          '<p>Server: <strong>' + (s.name || 'unknown') + '</strong></p>' +
          '<p>Game: <code>' + (s.gameSlug || 'unknown') + '</code></p>' +
          '<p class="text-sm">This tab only appears on Minecraft Java servers. ' +
          'Install mods here — this is a demo page provided by the test plugin.</p>' +
          '<div class="card"><strong>Example mod list</strong><ul>' +
          '<li>fabric-api — required</li><li>sodium — performance</li><li>lithium — optimization</li></ul></div>'
      };
    }
  }
};