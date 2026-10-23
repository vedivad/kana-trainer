// A local page for recording your own clips to replace generated ones (CLAUDE.md §8).
//
//   npm run audio:record                 # then open http://127.0.0.1:5190
//   npm run audio:record -- --port=5191
//
// Takes are trimmed and levelled like the generated clips and kept in
// .cache/recordings/. "Keep" copies a take to public/audio/overrides/<id>.mp3
// (for kana: both あ and ア) and refreshes the manifest; committing it is up to
// you. "Back to VOICEVOX" deletes the override again. Stop with Ctrl+C.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { join } from 'node:path';
import { KANA } from '../src/data/kana.ts';
import type { Sentence, Word } from '../src/types.ts';
import { PROCESSING, VOICE, recordItems } from './audio/lib.ts';
import { ROOT, processRecording } from './audio/render.ts';

const PAGE = join(ROOT, 'scripts/audio/record.html');
const OVERRIDES = join(ROOT, 'public/audio/overrides');
const TAKES = join(ROOT, '.cache/recordings');
const MANIFEST = join(ROOT, 'src/data/audioManifest.json');
const WORDS: Word[] = JSON.parse(readFileSync(join(ROOT, 'src/data/words.json'), 'utf8'));
const SENTENCES: Sentence[] = JSON.parse(readFileSync(join(ROOT, 'src/data/sentences.json'), 'utf8'));
const ITEMS = recordItems(KANA, WORDS, SENTENCES);
const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.ids[0]!, item]));
const MAX_UPLOAD = 10 * 1024 * 1024;
const TAKE_NAME = /^[a-z0-9-]+-\d+\.mp3$/;

const port = Number(process.argv.find((a) => a.startsWith('--port='))?.slice('--port='.length) ?? 5190);

interface ManifestClip {
  file: string;
  override: boolean;
}

function manifest(): Record<string, ManifestClip> {
  return (JSON.parse(readFileSync(MANIFEST, 'utf8')) as { clips: Record<string, ManifestClip> }).clips;
}

function itemsView() {
  const clips = manifest();
  return ITEMS.map((item) => {
    const id = item.ids[0]!;
    const generated = `audio/${id}.mp3`;
    return {
      ...item,
      id,
      voicevox: existsSync(join(ROOT, 'public', generated)) ? `/public/${generated}` : null,
      override: clips[id]?.override ? `/public/${clips[id].file}` : null,
    };
  });
}

/** Rebuilds the manifest and checklist from the files on disk (no engine needed). */
function refreshManifest(): void {
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts/gen-audio.ts'), '--manifest-only'], { cwd: ROOT });
  if (run.status !== 0) throw new Error(`gen-audio --manifest-only failed:\n${run.stderr.toString()}`);
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json'): void {
  const data = type === 'application/json' ? JSON.stringify(body) : (body as Buffer | string);
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(data);
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_UPLOAD) {
        reject(new Error('Recording too large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveFile(res: ServerResponse, path: string): void {
  if (!existsSync(path)) return send(res, 404, { error: 'Not found' });
  send(res, 200, readFileSync(path), path.endsWith('.mp3') ? 'audio/mpeg' : 'text/html; charset=utf-8');
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);

  if (req.method === 'GET') {
    if (path === '/') return serveFile(res, PAGE);
    if (path === '/api/items') return send(res, 200, { voice: VOICE.credit, items: itemsView() });
    // Only clips: generated ones, overrides and takes.
    const clip = /^\/public\/(audio\/(?:overrides\/)?[A-Za-z0-9'_-]+\.mp3)$/.exec(path);
    if (clip) return serveFile(res, join(ROOT, 'public', clip[1]!));
    const take = /^\/takes\/(.+)$/.exec(path);
    if (take && TAKE_NAME.test(take[1]!)) return serveFile(res, join(TAKES, take[1]!));
    return send(res, 404, { error: 'Not found' });
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const item = ITEM_BY_ID.get(url.searchParams.get('id') ?? '');
  if (!item) return send(res, 400, { error: 'Unknown id' });
  const id = item.ids[0]!;

  if (path === '/api/takes') {
    mkdirSync(TAKES, { recursive: true });
    const stamp = Date.now();
    const raw = join(TAKES, `${id}-${stamp}.raw`);
    writeFileSync(raw, await readBody(req));
    const name = `${id}-${stamp}.mp3`;
    try {
      const seconds = processRecording(raw, join(TAKES, name), PROCESSING);
      return send(res, 200, { take: name, url: `/takes/${name}`, seconds });
    } catch (e) {
      return send(res, 422, { error: e instanceof Error ? e.message.split('\n')[0] : String(e) });
    } finally {
      rmSync(raw, { force: true });
      rmSync(join(TAKES, `${id}-${stamp}.wav`), { force: true });
    }
  }

  if (path === '/api/keep') {
    const take = url.searchParams.get('take') ?? '';
    if (!TAKE_NAME.test(take) || !take.startsWith(`${id}-`) || !existsSync(join(TAKES, take))) {
      return send(res, 400, { error: 'Unknown take' });
    }
    mkdirSync(OVERRIDES, { recursive: true });
    for (const target of item.ids) copyFileSync(join(TAKES, take), join(OVERRIDES, `${target}.mp3`));
    refreshManifest();
    return send(res, 200, { items: itemsView() });
  }

  if (path === '/api/remove') {
    for (const target of item.ids) rmSync(join(OVERRIDES, `${target}.mp3`), { force: true });
    refreshManifest();
    return send(res, 200, { items: itemsView() });
  }

  return send(res, 404, { error: 'Not found' });
}

createServer((req, res) => {
  handle(req, res).catch((e: unknown) => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  });
}).listen(port, '127.0.0.1', () => {
  // 127.0.0.1 counts as a secure context, so the browser allows the microphone.
  console.log(`Recording page: http://127.0.0.1:${port}  (Ctrl+C to stop)`);
});
