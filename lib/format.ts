export const usd = (n: number, d = 0) =>
  (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (n: number, sign = true) => (sign && n > 0 ? "+" : "") + (n * 100).toFixed(2) + "%";
export const tone = (n: number) => (n > 0.00005 ? "up" : n < -0.00005 ? "down" : "flat");
export const when = (t: number) =>
  new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
