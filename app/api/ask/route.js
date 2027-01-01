import { json, readRequest } from '@/lib/apiGuard';
import { generateText } from '@/lib/gemini';

// Server-only: Google Gemini "what-if" box. Unlike /api/guidance (which only
// summarizes numbers already on screen), this lets the driver/manager ask a
// free-form question — but the model is still forbidden from inventing figures:
// it may only reason over the trip numbers and calibration coefficients it's given,
// and must say so. On any failure it returns a plain refusal, never a guessed answer.
const SYSTEM_PROMPT = `You are a what-if assistant for an EV truck trip planner. You are given the
CURRENT trip's numbers (already computed by a deterministic physics model plus a learned
calibration correction) and the calibration model's coefficients. Answer the driver/fleet
manager's question in 2-3 short sentences.
Rules:
- You may reason qualitatively about how a change (more payload, later departure, a different
  vehicle, etc.) would likely move the given numbers, using the coefficients' signs/magnitudes
  as a guide.
- NEVER state a new precise number (kWh/km, range, arrival %, cost) that was not already present
  in the input — you are not allowed to compute new figures, only reason about direction and
  rough magnitude in words (e.g. "would use somewhat more energy", not "would use 0.91 kWh/km").
- Always end by noting that an exact answer requires re-running the trip planner.
- If the question is unrelated to this trip, say so briefly and decline.
- Stay factual and concise. No markdown, no bullet points — plain sentences.`;

const MAX_QUESTION = 300;
const UNAVAILABLE = 'Ask is unavailable right now. The numbers above are still accurate.';

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'ask', 10);
  if (refused) return refused;
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > MAX_QUESTION) {
    return json({ error: `Ask a question of up to ${MAX_QUESTION} characters.` }, 400);
  }
  if (!body.trip || typeof body.trip !== 'object') return json({ error: 'Plan a trip first.' }, 400);

  const answer = await generateText({
    system: SYSTEM_PROMPT,
    text: JSON.stringify({ trip: body.trip, calibration: body.calibration, question }),
    maxOutputTokens: 300,
  });
  return json(answer ? { answer } : { answer: UNAVAILABLE, fallback: true });
}
