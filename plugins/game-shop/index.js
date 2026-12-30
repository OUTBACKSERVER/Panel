function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function money(cents) {
  return "$" + (Number(cents || 0) / 100).toFixed(2);
}

module.exports = {
  init(ctx) {
    ctx.log("game-shop loaded");
  },

  pages: {
    async shop(ctx) {
      const products = ctx.panel
        ? await ctx.panel.prisma.product.findMany({
            where: { active: true },
            orderBy: { priceCents: "asc" },
          })
        : [];

      const rows = products
        .map(
          (p) => `<tr>
            <td><strong>${esc(p.name)}</strong><br><span style="color:var(--muted-foreground);font-size:.8rem">${esc(p.description ?? "")}</span></td>
            <td>${p.memoryMb ?? "-"} MB</td>
            <td>${p.cpuPercent ?? "-"}%</td>
            <td>${Math.round((p.diskMb ?? 0) / 1024)} GB</td>
            <td>${money(p.priceCents)}<br><span style="color:var(--muted-foreground);font-size:.8rem">/${esc(p.interval ?? "mo")}</span></td>
            <td><a href="http://localhost:3001/shop">Buy</a></td>
          </tr>`,
        )
        .join("");

      return {
        title: "Game Shop",
        html: `
          <p>Hosting plans available on OutbackServers. Purchases are completed on the main site — your subscription will appear on your dashboard once activated.</p>
          ${products.length === 0 ? "<p>No plans available right now.</p>" : `
          <table>
            <tr><th>Plan</th><th>RAM</th><th>CPU</th><th>Disk</th><th>Price</th><th></th></tr>
            ${rows}
          </table>`}
        `,
      };
    },
  },
};
