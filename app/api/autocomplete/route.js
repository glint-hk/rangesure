// Server-only: place-name suggestions for the search-as-you-type inputs.
import { json, placeText, readRequest } from '@/lib/apiGuard';
import { autocompletePlaces } from '@/lib/ors';

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'autocomplete', 80);
  if (refused) return refused;
  const query = placeText(body.query);
  if (!query || query.length < 2) return json({ suggestions: [] });

  try {
    return json({ suggestions: await autocompletePlaces(query) });
  } catch {
    // Suggestions are a nice-to-have: an empty list, not an error over a search box.
    return json({ suggestions: [] });
  }
}
