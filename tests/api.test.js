import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as ask } from '@/app/api/ask/route';
import { POST as charging } from '@/app/api/charging/route';
import { POST as guidance } from '@/app/api/guidance/route';
import { POST as reverse } from '@/app/api/reverse-geocode/route';
import { POST as route } from '@/app/api/route/route';
import { POST as weather } from '@/app/api/weather/route';

let ip = 0;
const call = (handler, body, headers = {}) =>
  handler(
    new Request('https://rangesure.test/api/x', {
      method: 'POST',
      headers: { host: 'rangesure.test', origin: 'https://rangesure.test', 'x-real-ip': String(ip), ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
const upstream = (fn) => vi.stubGlobal('fetch', vi.fn(fn));
const ok = (data) => new Response(JSON.stringify(data));

beforeEach(() => {
  ip += 1;
  vi.stubEnv('ORS_KEY', 'secret-ors');
  vi.stubEnv('GEMINI_API_KEY', 'secret-gemini');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('every route', () => {
  it('refuses other sites, bad JSON and huge bodies before calling anything', async () => {
    upstream(() => ok({}));
    expect((await call(weather, { lat: 1, lon: 1 }, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await call(weather, '{nope')).status).toBe(400);
    expect((await call(guidance, { a: 'x'.repeat(30_000) })).status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('slows down a burst', async () => {
    upstream(() => ok({}));
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await call(ask, { question: 'Hi?', trip: {} })).status);
    expect(statuses.filter((s) => s === 429)).toHaveLength(2);
  });
});

describe('inputs', () => {
  it('only lets real coordinates into an upstream address', async () => {
    upstream(() => ok([]));
    for (const lat of ['19&key=x', null, 91, '19']) {
      expect((await call(charging, { lat, lon: 73 })).status).toBe(400);
      expect((await call(reverse, { lat, lon: 73 })).status).toBe(400);
    }
    expect((await call(weather, { points: Array(11).fill({ lat: 19, lon: 73 }) })).status).toBe(400);
    expect((await call(route, { origin: { a: 1 }, destination: 'Pune' })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('failures', () => {
  it('never pass on upstream detail or keys', async () => {
    upstream(() => new Response('quota for secret-ors exceeded', { status: 403 }));
    const res = await call(route, { origin: 'Mumbai', destination: 'Pune' });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('secret');
  });

  it('say when part of the route could not be searched for chargers', async () => {
    let n = 0;
    upstream(() => (n++ ? ok([{ ID: 1, AddressInfo: { Latitude: 19, Longitude: 73 } }]) : new Response('', { status: 500 })));
    const points = [{ lat: 19, lon: 73 }, { lat: 18.5, lon: 73.8 }];
    expect(await (await call(charging, { points })).json()).toMatchObject({ complete: false, stations: [{ id: 1 }] });
  });

  it('fall back to notes made from the trip itself', async () => {
    upstream(() => new Response('', { status: 503 }));
    const data = await (await call(guidance, { charging: 'no stop needed', arrival_battery_pct: 22 })).json();
    expect(data).toMatchObject({ fallback: true, tips: [expect.stringContaining('22%')] });
  });

  it('try the next model when one is overloaded', async () => {
    let n = 0;
    upstream(() => (n++ ? ok({ candidates: [{ content: { parts: [{ text: '- 156 km, fine.' }] }, finishReason: 'STOP' }] }) : new Response('', { status: 503 })));
    expect(await (await call(guidance, {})).json()).toEqual({ tips: ['156 km, fine.'] });
  });
});
