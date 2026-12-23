import { saveBattle } from '@data/queries/game-data';
import { Hono } from 'hono';
import { expect, it, vi } from 'vitest';
import { gameData } from '../../src/app/game-data';

vi.mock('@data/queries/game-data', () => ({ saveBattle: vi.fn() }));

const app = new Hono().route('/', gameData);
const origin = 'https://html.itch.zone';
const report = {
  attempt: 'a0fcb973-587b-46c9-b60d-0dc73238da21',
  player: '9e4e67e2-f16e-412b-ac79-0d8cbb22e704',
  revision: 1,
  battle: 'start_tick,end_tick,',
  details: 'tick,event,phase,',
  combos: '',
};

it('permits a Unity WebGL preflight only on the report path', async () => {
  const preflight = {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-unity-version',
    },
  };
  const res = await app.request('/game/data', preflight);
  expect(res.status).toBe(204);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(res.headers.get('Access-Control-Allow-Methods')).toBe('POST,OPTIONS');
  expect(res.headers.get('Access-Control-Allow-Headers')).toBe(
    'Content-Type,X-Unity-Version',
  );
  expect(res.headers.has('Access-Control-Allow-Credentials')).toBe(false);
  const other = await app.request('/game/other', preflight);
  expect(other.headers.has('Access-Control-Allow-Origin')).toBe(false);
  expect(saveBattle).not.toHaveBeenCalled();
});

it('exposes report responses to WebGL without changing validation', async () => {
  const post = (body: object) =>
    app.request('/game/data', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-Unity-Version': '7000.0',
      },
      body: JSON.stringify(body),
    });
  const invalid = await post({ ...report, revision: 0 });
  expect(invalid.status).toBe(400);
  expect(invalid.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(saveBattle).not.toHaveBeenCalled();
  const saved = await post(report);
  expect(saved.status).toBe(204);
  expect(saved.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(saveBattle).toHaveBeenCalledWith(report);
  vi.mocked(saveBattle).mockRejectedValueOnce(new Error('offline'));
  const failed = await post(report);
  expect(failed.status).toBe(503);
  expect(failed.headers.get('Access-Control-Allow-Origin')).toBe('*');
});
