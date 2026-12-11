// Geçmiş kota kayıtlarından tüketim hızı (%/saat) ve tahmini tükenme süresi hesabı

/**
 * history: [{ ts, geminiPct, claudePct }]
 * Döner: { ratePerHour, minutesLeft, status: "safe" | "warn" | "critical" | "unknown" }
 */
export function estimateBurnRate(history, currentPct, resetIso, field = "geminiPct", nowMs = Date.now()) {
  const pts = (history || [])
    .map((p) => ({ t: new Date(p.ts).getTime(), v: p[field] }))
    .filter((p) => Number.isFinite(p.t) && p.v !== null && p.v !== undefined);

  if (currentPct === null || currentPct === undefined) {
    return { ratePerHour: 0, minutesLeft: null, status: "unknown" };
  }
  if (currentPct <= 0) {
    return { ratePerHour: 0, minutesLeft: 0, status: "critical" };
  }
  if (pts.length < 2) {
    return { ratePerHour: 0, minutesLeft: null, status: "unknown" };
  }

  // Son düşüş penceresinden (en az 1 dakikalık aralık) tüketim hızını bul
  const latest = pts[pts.length - 1];
  let earliest = pts[0];
  for (let i = pts.length - 2; i >= 0; i--) {
    if (pts[i].v >= latest.v) earliest = pts[i];
    else break; // Sıfırlama/yenilenme noktasını geçme
  }

  const drop = earliest.v - latest.v;
  const hours = (latest.t - earliest.t) / 3600000;
  if (drop <= 0 || hours < 1 / 60) {
    return { ratePerHour: 0, minutesLeft: null, status: "safe" };
  }

  const ratePerHour = drop / hours;
  const minutesLeft = Math.round((currentPct / ratePerHour) * 60);

  let status = "safe";
  if (resetIso) {
    const minsToReset = (new Date(resetIso).getTime() - nowMs) / 60000;
    if (Number.isFinite(minsToReset) && minsToReset > 0 && minutesLeft < minsToReset) {
      status = minutesLeft <= 30 ? "critical" : "warn";
    }
  } else if (minutesLeft <= 45) {
    status = "warn";
  }

  return { ratePerHour: Number(ratePerHour.toFixed(1)), minutesLeft, status };
}
