// Server-only: single-place geocoding for the Charging page's location search.
import { failure, json, placeText, readRequest } from '@/lib/apiGuard';
import { geocodePlace } from '@/lib/ors';

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'geocode', 40);
  if (refused) return refused;
  const place = placeText(body.place);
  if (!place) return json({ error: 'Enter a place name.' }, 400);

  try {
    return json(await geocodePlace(place));
  } catch (err) {
    return failure(err, 'Location lookup failed. Please try again.');
  }
}
