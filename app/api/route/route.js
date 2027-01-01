// Server-only: geocodes origin/destination (restricted to India), then requests a
// driving-hgv route with elevation from OpenRouteService.
import { failure, json, placeText, readRequest } from '@/lib/apiGuard';
import { geocodePlace, truckRoute } from '@/lib/ors';

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'route', 20);
  if (refused) return refused;
  const origin = placeText(body.origin);
  const destination = placeText(body.destination);
  if (!origin || !destination) return json({ error: 'Enter a starting point and a destination.' }, 400);

  try {
    const [start, end] = await Promise.all([geocodePlace(origin), geocodePlace(destination)]);
    return json({ start, end, ...(await truckRoute(start, end)) });
  } catch (err) {
    return failure(err, 'Route lookup failed. Please try again.');
  }
}
