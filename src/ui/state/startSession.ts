import type { KanaDb } from '../../db/schema.ts';
import { LearnSessionController } from './LearnSessionController.ts';
import { ReviewSessionController } from './ReviewSessionController.ts';
import type { CoreOptions } from './sessionCore.ts';
import type { SessionController, SessionKind } from './sessionTypes.ts';

export function startSession(
  db: KanaDb,
  options: CoreOptions & { kind: SessionKind; sets?: readonly string[] },
): Promise<SessionController> {
  return options.kind === 'learn'
    ? LearnSessionController.start(db, options)
    : ReviewSessionController.start(db, { ...options, kind: options.kind });
}
