import { NextResponse } from 'next/server';
import { isDemo } from './demo';

/**
 * The answer every API route gives in the demo, or null outside it. The demo
 * has no database and no server keys, and must not look as if it had.
 */
export function demoBlocked(): NextResponse | null {
  return isDemo() ? NextResponse.json({ error: 'Not available in the demo' }, { status: 404 }) : null;
}
