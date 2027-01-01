// Server-only: one call to Google Gemini, shared by /api/guidance and /api/ask. Tries the
// next model when one is overloaded, out of quota or retired. Returns null on any failure,
// so callers fall back to text built from the trip's own numbers.
const MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
const TIMEOUT_MS = 9_000;
const TOTAL_MS = 20_000;

export async function generateText({ system, text, maxOutputTokens }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const startedAt = Date.now();

  for (const model of MODELS) {
    if (Date.now() - startedAt > TOTAL_MS - TIMEOUT_MS) break;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            temperature: 0.4,
            // gemini-2.5-flash spends hidden reasoning tokens out of maxOutputTokens, which cut
            // replies short. These are short explain-only tasks, so thinking is switched off.
            // The other models don't take that setting, so they get more room instead.
            ...(model === 'gemini-2.5-flash'
              ? { maxOutputTokens, thinkingConfig: { thinkingBudget: 0 } }
              : { maxOutputTokens: maxOutputTokens * 3 }),
          },
        }),
      });
      if (!res.ok) {
        console.error(`Gemini ${model} answered ${res.status}`);
        continue;
      }
      const candidate = (await res.json()).candidates?.[0];
      const reply = (candidate?.content?.parts || [])
        .filter((p) => !p.thought)
        .map((p) => p.text || '')
        .join('')
        .trim();
      // A reply cut off mid-sentence could misstate the number it was quoting.
      if (reply && candidate.finishReason !== 'MAX_TOKENS') return reply;
    } catch (err) {
      console.error(`Gemini ${model} failed: ${err.name}`);
    }
  }
  return null;
}
