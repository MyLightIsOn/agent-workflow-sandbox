import { setMockPacing } from '@/lib/execution/mock-pacing';

// Mock agents pause and type out their replies so a run looks like one. Tests
// want the reply at once; the ones about pacing turn it back on themselves.
setMockPacing({ thinkMs: 0, streamMs: 0, judgeMs: 0, nodeMs: 0 });
