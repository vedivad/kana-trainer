import { useEffect, useState } from 'react';
import { decodeSyncCode, normalizeSyncCode, syncCodeFrom } from '../../engine/sync.ts';
import { joinLink, joinSync, newSyncCode, startSync, stopSync, syncNow, useSyncStatus } from '../sync.ts';
import { Button } from './Button.tsx';
import { Sheet } from './Sheet.tsx';

type Open = { kind: 'code' } | { kind: 'join'; code: string } | { kind: 'stop' } | { kind: 'newCode' } | null;

const CARD = 'flex flex-col gap-4 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
const MUTED = 'text-sm text-stone-500 dark:text-stone-400';

/**
 * Sync between devices, without an account: a code links them. Off, it
 * offers to start (this device gets a code) or to enter a code from another
 * device; on, it shows when it last synced, the code, and how to stop.
 * `join` is a code from a link (`#/sync/<code>`), asked about at once.
 */
export function SyncCard({ join }: { join?: string }) {
  const status = useSyncStatus();
  // A code from a link: asked about at once (or shown as not a code).
  const fromLink = join ? normalizeSyncCode(syncCodeFrom(join)) : null;
  const linkOk = fromLink !== null && decodeSyncCode(fromLink) !== null;
  const [open, setOpen] = useState<Open>(linkOk ? { kind: 'join', code: fromLink } : null);
  const [entering, setEntering] = useState(join !== undefined && !linkOk);
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(join !== undefined && !linkOk);

  // The code goes out of the address bar and the history right away.
  useEffect(() => {
    if (join) history.replaceState(null, '', '#/settings');
  }, [join]);

  if (!status.available) return null;

  const submitTyped = () => {
    const code = normalizeSyncCode(syncCodeFrom(typed));
    if (!code || !decodeSyncCode(code)) {
      setInvalid(true);
      return;
    }
    setOpen({ kind: 'join', code });
  };

  return (
    <section className={CARD}>
      <h2 className="text-lg font-semibold">Sync</h2>
      {!status.on ? (
        <>
          <p className={MUTED}>
            Keep your progress the same on your phone and computer. There’s no account: a code links your devices, and your progress is
            encrypted before it leaves this one.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" disabled={status.syncing} onClick={() => void startSync().then(() => setOpen({ kind: 'code' }))}>
              Start syncing
            </Button>
            <Button variant="secondary" onClick={() => setEntering(true)}>
              Enter a code
            </Button>
          </div>
          {entering && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submitTyped();
              }}
            >
              <label htmlFor="sync-code" className="text-sm font-medium">
                The code from your other device, or its link
              </label>
              <div className="flex gap-2">
                <input
                  id="sync-code"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setInvalid(false);
                  }}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="K7Q2-MX9F-…"
                  aria-invalid={invalid}
                  aria-describedby={invalid ? 'sync-code-error' : undefined}
                  className="min-h-12 min-w-0 flex-1 rounded-xl bg-white px-3 font-mono tracking-wider ring-1 ring-stone-300 focus:ring-2 focus:ring-accent-600 focus:outline-none dark:bg-stone-900 dark:ring-stone-600"
                />
                <Button type="submit">Join</Button>
              </div>
              {invalid && (
                <p id="sync-code-error" className="text-sm text-red-700 dark:text-red-400">
                  That isn’t a sync code. Check it for typos: it has 28 letters and digits.
                </p>
              )}
            </form>
          )}
        </>
      ) : (
        <>
          <p role="status" className={status.error ? 'text-sm text-red-700 dark:text-red-400' : MUTED}>
            {status.syncing ? 'Syncing…' : status.error ? status.error : status.lastSyncAt ? `Synced ${ago(status.lastSyncAt)}.` : 'Not synced yet.'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" disabled={status.syncing} onClick={() => void syncNow()}>
              Sync now
            </Button>
            <Button variant="secondary" onClick={() => setOpen({ kind: 'code' })}>
              Show code
            </Button>
          </div>
          <Button variant="ghost" onClick={() => setOpen({ kind: 'stop' })} className="text-red-700! dark:text-red-400!">
            Stop syncing on this device…
          </Button>
        </>
      )}

      {open?.kind === 'code' && status.code && <CodeSheet code={status.code} onNewCode={() => setOpen({ kind: 'newCode' })} onClose={() => setOpen(null)} />}

      {open?.kind === 'join' && (
        <Sheet title="Join your other devices?" onClose={() => setOpen(null)}>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            This device’s progress and theirs are put together; nothing is deleted. Where the same thing was changed on both, the later
            change counts.
          </p>
          <p className="font-mono tracking-wider">{open.code.match(/.{1,4}/g)!.join('-')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setOpen(null)} autoFocus>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const code = open.code;
                setOpen(null);
                setEntering(false);
                setTyped('');
                void joinSync(code);
              }}
            >
              Join
            </Button>
          </div>
        </Sheet>
      )}

      {open?.kind === 'stop' && (
        <Sheet title="Stop syncing on this device?" onClose={() => setOpen(null)}>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            Your progress stays on this device, and your other devices go on syncing with each other. You can join again later with the code.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setOpen(null)} autoFocus>
              Cancel
            </Button>
            <Button onClick={() => void stopSync().then(() => setOpen(null))} className="bg-red-700! hover:bg-red-800!">
              Stop
            </Button>
          </div>
        </Sheet>
      )}

      {open?.kind === 'newCode' && (
        <Sheet title="Switch to a new code?" onClose={() => setOpen(null)}>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            For when the code got into the wrong hands. Everything stored under the old code is deleted from the server, and this device’s
            progress goes up under a new one. Your other devices stop syncing until you enter the new code on them.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setOpen(null)} autoFocus>
              Cancel
            </Button>
            <Button onClick={() => void newSyncCode().then(() => setOpen({ kind: 'code' }))}>New code</Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/** The code to carry to another device: as text, as a link, and how to use it. */
function CodeSheet({ code, onNewCode, onClose }: { code: string; onNewCode: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const copy = (what: 'code' | 'link') =>
    void navigator.clipboard.writeText(what === 'code' ? code : joinLink(code)).then(() => setCopied(what), () => setCopied(null));

  return (
    <Sheet title="Your sync code" onClose={onClose}>
      <p className="text-center font-mono text-xl tracking-wider select-all sm:text-2xl">
        {code.split('-').map((group, i, all) => (
          <span key={i} className="inline-block whitespace-nowrap">
            {group}
            {i < all.length - 1 && '-'}
          </span>
        ))}
      </p>
      <p className="text-sm text-stone-600 dark:text-stone-300">
        On your other device, open Kana Trainer, go to Settings, Sync, and choose Enter a code. Or send yourself the link and open it there.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => copy('code')}>
          {copied === 'code' ? 'Copied' : 'Copy code'}
        </Button>
        <Button variant="secondary" onClick={() => copy('link')}>
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      <p className={MUTED}>Anyone with this code can see and change your progress, so keep it to your own devices.</p>
      <Button variant="ghost" onClick={onNewCode}>
        New code…
      </Button>
    </Sheet>
  );
}

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `on ${new Date(iso).toLocaleDateString()}`;
}
