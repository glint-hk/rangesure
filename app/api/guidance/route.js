import { json, readRequest } from '@/lib/apiGuard';
import { generateText } from '@/lib/gemini';

// Server-only: Google Gemini. The model may ONLY explain numbers the physics model
// already produced — it must never compute or change a number. Key stays server-side
// (process.env.GEMINI_API_KEY). If the call fails or the key is missing, falls back to
// a rule-based summary built only from the input numbers, so the UI never breaks.
const SYSTEM_PROMPT = `You write short driver notes for an electric-truck trip planner.
You receive numbers ALREADY computed by a deterministic physics model with a learned calibration.
Write 3-4 short, plain-language bullets a truck driver or fleet manager can act on.
Rules:
- NEVER compute, estimate, round differently or change any number. Only quote numbers exactly as
  they appear in the input, with their units.
- Cover, in this order where present: whether the battery lasts and the arrival battery; the
  charging plan (where, from what % to what %, how long); the steepest climb and the suggested
  speed; anything weather-related (heat, wind, wet road).
- No markdown, no headings, no numbering. One sentence per bullet, each on its own line.
- Be calm and factual; never overstate confidence.`;

// Rule-based notes built only from the input numbers — used whenever the model is
// unavailable, so the panel never sits empty or invents anything.
function fallbackTips(t) {
  const tips = [];
  if (t.charging === 'no stop needed' && t.arrival_battery_pct != null) {
    tips.push(`No charging stop is needed. You should arrive with about ${t.arrival_battery_pct}% battery.`);
  } else if (typeof t.charging === 'string' && t.charging.startsWith('not possible')) {
    tips.push('This trip cannot be completed as planned. Start with more charge or carry less load.');
  } else if (typeof t.charging === 'string' && t.charging.startsWith('unknown')) {
    tips.push('A charging stop is needed, but live charger data did not load. Plan the trip again before setting off.');
  } else if (typeof t.charging === 'string' && t.charging) {
    tips.push(`Charging plan: ${t.charging}.`);
  }
  if (t.steepest_climb) {
    const c = t.steepest_climb;
    const where = c.near ? ` near ${c.near}` : '';
    const speed = c.suggested_speed_kmh ? `; hold about ${c.suggested_speed_kmh} km/h` : '';
    tips.push(`The steepest climb${where} runs ${c.length_km} km at ${c.avg_grade_pct}% on average${speed}.`);
  }
  if (t.kwh_per_km != null && t.cost_per_km_inr != null) {
    tips.push(`Expect ${t.kwh_per_km} kWh/km, about ₹${t.cost_per_km_inr}/km in electricity.`);
  }
  if (t.weather) {
    const w = t.weather;
    const parts = [`around ${w.temp_c}°C`];
    if (w.max_wind_kmh != null) parts.push(`winds up to ${w.max_wind_kmh} km/h`);
    if (w.wet_road) parts.push('wet roads, which raise energy use');
    tips.push(`Conditions on the route: ${parts.join(', ')}.`);
  }
  return tips.slice(0, 4);
}

export async function POST(req) {
  const { body: trip, refused } = await readRequest(req, 'guidance', 30);
  if (refused) return refused;

  const text = await generateText({ system: SYSTEM_PROMPT, text: JSON.stringify(trip), maxOutputTokens: 400 });
  const tips = (text || '')
    .split('\n')
    // Strip only list markers ("- ", "* ", "• ", "1. ", "2) "), never a leading number like "156 km".
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
    .slice(0, 4);
  return json(tips.length ? { tips } : { tips: fallbackTips(trip), fallback: true });
}
