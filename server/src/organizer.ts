import { timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';

function isDirectLocalRequest(req: Request): boolean {
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
  const { remoteAddress, localAddress, localPort } = req.socket;
  if (!loopback.includes(remoteAddress ?? '') || !loopback.includes(localAddress ?? '')) return false;
  if (Object.keys(req.headers).some(name => name === 'forwarded' || name.startsWith('x-forwarded-'))) return false;

  const host = req.get('Host')?.toLowerCase();
  const match = /^(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/.exec(host ?? '');
  if (!match || Number(match[2] ?? 80) !== localPort) return false;

  const origin = req.get('Origin');
  const expectedOrigin = `http://${match[1]}${localPort === 80 ? '' : `:${localPort}`}`;
  return origin === undefined || origin === expectedOrigin;
}

export function organizerAvailability(token = process.env.TANK_BATTLE_ADMIN_TOKEN): RequestHandler {
  return (req, res) => {
    res.set('Cache-Control', 'no-store').json({ localStart: Boolean(token && isDirectLocalRequest(req)) });
  };
}

export function requireOrganizer(token = process.env.TANK_BATTLE_ADMIN_TOKEN): RequestHandler {
  const expected = token ? Buffer.from(`Bearer ${token}`) : undefined;
  return (req, res, next) => {
    const supplied = Buffer.from(req.get('Authorization') ?? '');
    if (!isDirectLocalRequest(req) || !expected || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.status(403).json({ error: 'This action requires local access on the server host and a valid organiser token.' });
    }
    next();
  };
}
