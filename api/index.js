export default async function handler(req, res) {
  try {
    const ticker = req.query.ticker || "SPY";

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=10y&interval=1d`;

    const response = await fetch(url);
    const json = await response.json();

    const result = json.chart.result[0];
    const quotes = result.indicators.quote[0];

    const data = result.timestamp.map((t, i) => ({
      open: quotes.open[i],
      high: quotes.high[i],
      low: quotes.low[i],
      close: quotes.close[i],
    })).filter(c => c.open && c.high && c.low && c.close);

    // ---------------- FVG DETECTION ----------------
    const fvgs = [];

    for (let i = 2; i < data.length; i++) {
      const c1 = data[i - 2];
      const c3 = data[i];

      if (c3.low > c1.high) {
        fvgs.push({ type: "LONG", top: c3.low, bottom: c1.high, index: i });
      }

      if (c3.high < c1.low) {
        fvgs.push({ type: "SHORT", top: c1.low, bottom: c3.high, index: i });
      }
    }

    // ---------------- BACKTEST ----------------
    const trades = [];

    for (const fvg of fvgs) {
      for (let i = fvg.index + 1; i < data.length; i++) {
        const price = data[i].close;

        if (price >= fvg.bottom && price <= fvg.top) {
          const entry = price;

          const sl = fvg.type === "LONG"
            ? fvg.bottom * 0.999
            : fvg.top * 1.001;

          const tp = fvg.type === "LONG"
            ? entry * 1.02
            : entry * 0.98;

          let outcome = "NONE";

          for (let j = i + 1; j < data.length; j++) {
            const high = data[j].high;
            const low = data[j].low;

            if (fvg.type === "LONG") {
              if (low <= sl) {
                outcome = "LOSS";
                break;
              }
              if (high >= tp) {
                outcome = "WIN";
                break;
              }
            }

            if (fvg.type === "SHORT") {
              if (high >= sl) {
                outcome = "LOSS";
                break;
              }
              if (low <= tp) {
                outcome = "WIN";
                break;
              }
            }
          }

          trades.push({
            type: fvg.type,
            entry,
            sl,
            tp,
            outcome
          });

          break;
        }
      }
    }

    const wins = trades.filter(t => t.outcome === "WIN").length;
    const winrate = trades.length ? ((wins / trades.length) * 100).toFixed(2) : 0;

    const rows = trades.map((t, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${t.type}</td>
        <td>${t.entry.toFixed(2)}</td>
        <td>${t.sl.toFixed(2)}</td>
        <td>${t.tp.toFixed(2)}</td>
        <td>${t.outcome}</td>
      </tr>
    `).join("");

    res.setHeader("Content-Type", "text/html");

    res.end(`
      <html>
        <head>
          <title>FVG Backtest</title>
          <style>
            body { font-family: Arial; padding: 20px; }
            table { border-collapse: collapse; width: 100%; }
            th, td { border: 1px solid #ddd; padding: 8px; }
            th { background: black; color: white; }
            tr:nth-child(even) { background: #f2f2f2; }
          </style>
        </head>
        <body>

          <h1>FVG Backtest - ${ticker}</h1>

          <form>
            <input name="ticker" value="${ticker}" />
            <button type="submit">Run</button>
          </form>

          <p><b>Total Trades:</b> ${trades.length}</p>
          <p><b>Winrate:</b> ${winrate}%</p>

          <table>
            <tr>
              <th>#</th>
              <th>Type</th>
              <th>Entry</th>
              <th>SL</th>
              <th>TP</th>
              <th>Outcome</th>
            </tr>
            ${rows}
          </table>

        </body>
      </html>
    `);

  } catch (err) {
    res.setHeader("Content-Type", "text/html");
    res.end(`<h1>Error: ${err.message}</h1>`);
  }
}
