// Prints every line of every scene as JSON, for story.py: [{ id, speaker, kana, written, meaning }].
import { sceneClipLines } from '../../src/engine/story.ts';

console.log(JSON.stringify(sceneClipLines()));
