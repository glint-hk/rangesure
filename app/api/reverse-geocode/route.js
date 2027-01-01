// Server-only: names the place nearest a point, used for the biggest climb on a route.
import { failure, json, readRequest, toPoint } from '@/lib/apiGuard';
import { reverseGeocode } from '@/lib/ors';

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'reverse', 20);
  if (refused) return refused;
  const point = toPoint(body);
  if (!point) return json({ error: 'A valid lat and lon are required.' }, 400);

  try {
    return json(await reverseGeocode(point));
  } catch (err) {
    return failure(err, 'Place lookup failed.');
  }
}
