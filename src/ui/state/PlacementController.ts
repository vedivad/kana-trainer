import { getKana } from '../../data/kana.ts';
import { SETS_BY_ID, setsForScript } from '../../data/sets.ts';
import sentencesJson from '../../data/sentences.json';
import wordsJson from '../../data/words.json';
import { placeKana, placementDays, placementKanaIds, setsOf } from '../../engine/placement.ts';
import { normalizeTypedAnswer, rateTyped } from '../../engine/rating.ts';
import { shuffle } from '../../engine/rng.ts';
import { eligibleSentences } from '../../engine/sentences.ts';
import { nextLearnSet } from '../../engine/session.ts';
import { eligibleWords } from '../../engine/words.ts';
import { type PlacementInput, recordPlacement, saveSettings } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { IntroducedRecord, Kana, KanaSet, Script, Sentence, Word } from '../../types.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';

/** A set on the start page: how many of its characters are still open. */
export interface PlacementSet {
  set: KanaSet;
  /** Characters not introduced yet (0: nothing to check). */
  left: number;
}

export type PlacementStatus =
  /** Typed right: introduced as known. */
  | 'known'
  /** Typed wrong, given up on or not reached: left for Learn. */
  | 'left'
  /** Introduced before the check. */
  | 'earlier';

export type PlacementView =
  | { status: 'pick'; script: Script; sets: PlacementSet[] }
  | { status: 'check'; script: Script; kana: Kana; position: number; total: number }
  | {
      status: 'done';
      script: Script;
      /** The chosen sets with what became of each character. */
      sets: { set: KanaSet; entries: { kana: Kana; status: PlacementStatus }[] }[];
      known: number;
      /** Characters the check covered, reached or not. */
      asked: number;
      /** Days over which the known characters' other cards first come up (0 with none known). */
      days: number;
      /** The set Learn teaches next, or null when every set has been started. */
      nextSet: KanaSet | null;
      /** Words and sentences that can now be read. */
      wordCount: number;
      sentenceCount: number;
      /** False until the result is stored. */
      saved: boolean;
      error: string | null;
    };

interface Typed {
  answer: string;
  responseMs: number;
  at: Date;
}

/**
 * "Kana I already know": the learner chooses a script (the active one at
 * first) and sets of it, and types the romaji of each of their characters
 * once, without feedback. What is typed right is introduced as known
 * (engine/placement.ts) when the check ends or is stopped; the rest stays for
 * Learn. A check that stored something leaves its script as the active one,
 * so the Kana tab shows what changed. Leaving before the end stores nothing.
 */
export class PlacementController extends Observable<PlacementView> {
  private readonly core: SessionCore;
  private script: Script;
  private readonly activeScript: Script;
  private readonly introducedBefore: readonly IntroducedRecord[];
  private setIds: string[] = [];
  /** The check's characters in the order asked. */
  private order: string[] = [];
  private index = 0;
  private readonly known = new Map<string, Typed>();
  private finished = false;

  private constructor(core: SessionCore, script: Script, introduced: readonly IntroducedRecord[]) {
    super();
    this.core = core;
    this.script = script;
    this.activeScript = script;
    this.introducedBefore = introduced;
    this.renderPick();
  }

  private renderPick(): void {
    const { introducedIds } = this.core;
    this.publish({
      status: 'pick',
      script: this.script,
      sets: setsForScript(this.script).map((set) => ({ set, left: set.kanaIds.filter((id) => !introducedIds.has(id)).length })),
    });
  }

  /** Which script the check is about (before it starts). */
  chooseScript(script: Script): void {
    if (this.view.status !== 'pick' || script === this.script) return;
    this.script = script;
    this.renderPick();
  }

  static async start(db: KanaDb, options: CoreOptions = {}): Promise<PlacementController> {
    const { core, state } = await SessionCore.load(db, options);
    return new PlacementController(core, state.script, state.introduced);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Starts the check on these sets (those of another script or without open characters are ignored). */
  begin(setIds: readonly string[]): void {
    if (this.view.status !== 'pick') return;
    const kanaIds = placementKanaIds(
      setIds.filter((id) => SETS_BY_ID.get(id)?.script === this.script),
      this.core.introducedIds,
    );
    if (kanaIds.length === 0) return;
    this.setIds = setsOf(kanaIds);
    this.order = shuffle(this.core.rng, kanaIds);
    this.render();
  }

  /** Only an exact match counts (ignoring case and surrounding spaces), as in Learn's quick check. */
  submit(answer: string, responseMs: number): void {
    if (this.view.status !== 'check') return;
    const kana = this.view.kana;
    if (rateTyped(answer, kana.romaji).exact) {
      this.known.set(kana.id, { answer: normalizeTypedAnswer(answer), responseMs, at: this.core.clock() });
    }
    this.advance();
  }

  dontKnow(): void {
    if (this.view.status === 'check') this.advance();
  }

  /** Ends the check early: what was typed right so far is kept, the rest stays for Learn. */
  stop(): void {
    if (this.view.status === 'check') this.finish();
  }

  private advance(): void {
    this.index++;
    if (this.index >= this.order.length) this.finish();
    else this.render();
  }

  private render(): void {
    this.publish({
      status: 'check',
      script: this.script,
      kana: getKana(this.order[this.index]!),
      position: this.index + 1,
      total: this.order.length,
    });
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const now = this.core.clock();
    // Course order, so the first rows come up first.
    const knownIds = placementKanaIds(this.setIds, this.core.introducedIds).filter((id) => this.known.has(id));
    const days = placementDays(knownIds);
    const placements = knownIds.map((kanaId): PlacementInput => {
      const typed = this.known.get(kanaId)!;
      const placed = placeKana(getKana(kanaId), typed.at, days.get(kanaId)!, { enabledModes: this.core.enabledModes, countFrom: now });
      return { kanaId, ...placed, ...typed };
    });
    for (const p of placements) {
      this.core.introducedIds.add(p.kanaId);
      for (const card of [p.recognition, ...p.others]) this.core.cards.set(card.id, card);
    }

    const introduced: IntroducedRecord[] = [
      ...this.introducedBefore,
      ...placements.map((p) => ({ kanaId: p.kanaId, at: p.at.toISOString(), updatedAt: now.toISOString(), placed: true })),
    ];
    const done = (saved: boolean): PlacementView => ({
      status: 'done',
      script: this.script,
      sets: this.setIds.map((id) => {
        const set = SETS_BY_ID.get(id)!;
        return {
          set,
          entries: set.kanaIds.map((kanaId) => ({
            kana: getKana(kanaId),
            status: this.known.has(kanaId) ? ('known' as const) : this.order.includes(kanaId) ? ('left' as const) : ('earlier' as const),
          })),
        };
      }),
      known: placements.length,
      asked: this.order.length,
      days: Math.max(0, ...days.values()),
      nextSet: nextLearnSet(introduced, this.script),
      wordCount: eligibleWords(wordsJson as Word[], this.core.introducedIds, this.script).length,
      sentenceCount: eligibleSentences(sentencesJson as Sentence[], this.core.introducedIds, this.script).length,
      saved,
      error: this.core.error,
    });

    this.core.onError = () => this.publish(done(false));
    this.publish(done(placements.length === 0));
    if (placements.length === 0) return;
    this.core.persist(async () => {
      await recordPlacement(this.core.db, placements, setsOf(knownIds), now);
      if (this.script !== this.activeScript) await saveSettings(this.core.db, { activeScript: this.script }, now);
    });
    void this.core.flush().then(() => {
      if (!this.core.error) this.publish(done(true));
    });
  }
}
