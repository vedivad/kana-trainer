import { env } from "cloudflare:workers";

// Sync for Kana Trainer: a store of encrypted records, one space per sync key.
//
// There are no accounts. A device that turns sync on makes a random key and
// derives two things from it: a token, sent with every request, and an
// encryption key, which never leaves the device. The server keeps only the
// token's hash (the space) and, per record, an opaque id, the encrypted data
// and the record's updatedAt, which decides which copy wins. It can't read
// what it stores, and new tables in the app need no change here.

const MAX_PUSH = 500;
const MAX_DATA = 32_768;
const MAX_RECORDS_PER_SPACE = 500_000;
const PULL_PAGE = 1000;

interface PushedRecord {
	rid: string;
	data: string;
	updatedAt: string;
}

let schemaReady: Promise<unknown> | null = null;

/** Creates the table on first use, once per isolate. */
function ensureSchema(): Promise<unknown> {
	schemaReady ??= env.DB.batch([
		env.DB.prepare(
			`CREATE TABLE IF NOT EXISTS records (
				space TEXT NOT NULL,
				rid TEXT NOT NULL,
				data TEXT NOT NULL,
				updated_at TEXT NOT NULL,
				seq INTEGER NOT NULL,
				PRIMARY KEY (space, rid)
			)`,
		),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS records_by_seq ON records (space, seq)"),
	]).catch((error: unknown) => {
		schemaReady = null;
		throw error;
	});
	return schemaReady;
}

export default {
	async fetch(request) {
		const origin = request.headers.get("Origin");
		const respond = (body: BodyInit | null, init?: ResponseInit) => withCors(new Response(body, init), origin);
		const json = (value: unknown, status = 200) =>
			withCors(Response.json(value, { status }), origin);

		if (request.method === "OPTIONS") return respond(null, { status: 204 });

		const space = await spaceOf(request);
		if (!space) return json({ error: "Missing or malformed sync token." }, 401);
		await ensureSchema();

		const url = new URL(request.url);
		if (request.method === "POST" && url.pathname === "/push") {
			const body = await request.json<{ records?: unknown }>().catch(() => null);
			const records = body?.records;
			if (!Array.isArray(records) || records.length > MAX_PUSH || !records.every(isPushedRecord)) {
				return json({ error: `Send at most ${MAX_PUSH} records, each with rid, data and updatedAt.` }, 400);
			}
			const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM records WHERE space = ?")
				.bind(space)
				.first<{ n: number }>();
			if ((count?.n ?? 0) + records.length > MAX_RECORDS_PER_SPACE) {
				return json({ error: "This sync space is full." }, 413);
			}
			// Statements in a batch run in order in one transaction, so each
			// stored change gets the next number in its space. A copy that
			// isn't newer than the stored one changes nothing.
			if (records.length > 0) {
				await env.DB.batch(
					records.map((r) =>
						env.DB.prepare(
							`INSERT INTO records (space, rid, data, updated_at, seq)
							 VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(seq), 0) + 1 FROM records WHERE space = ?1))
							 ON CONFLICT (space, rid) DO UPDATE SET
							   data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq
							 WHERE excluded.updated_at > records.updated_at`,
						).bind(space, r.rid, r.data, r.updatedAt),
					),
				);
			}
			return json({ ok: true });
		}

		if (request.method === "GET" && url.pathname === "/pull") {
			const since = Number(url.searchParams.get("since") ?? 0);
			if (!Number.isSafeInteger(since) || since < 0) return json({ error: "Bad cursor." }, 400);
			const { results } = await env.DB.prepare(
				`SELECT rid, data, updated_at AS updatedAt, seq FROM records
				 WHERE space = ? AND seq > ? ORDER BY seq LIMIT ?`,
			)
				.bind(space, since, PULL_PAGE)
				.all<PushedRecord & { seq: number }>();
			return json({
				records: results.map(({ rid, data, updatedAt }) => ({ rid, data, updatedAt })),
				cursor: results.at(-1)?.seq ?? since,
				more: results.length === PULL_PAGE,
			});
		}

		// Leaving a space for good (a new key): everything in it goes.
		if (request.method === "DELETE" && url.pathname === "/space") {
			await env.DB.prepare("DELETE FROM records WHERE space = ?").bind(space).run();
			return json({ ok: true });
		}

		return json({ error: "Not found." }, 404);
	},
} satisfies ExportedHandler;

function isPushedRecord(r: unknown): r is PushedRecord {
	if (typeof r !== "object" || r === null) return false;
	const { rid, data, updatedAt } = r as Record<string, unknown>;
	return (
		typeof rid === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(rid) &&
		typeof data === "string" && data.length <= MAX_DATA &&
		typeof updatedAt === "string" && !Number.isNaN(Date.parse(updatedAt))
	);
}

/** The space is the hash of the token, so the database alone can't be used to sync. */
async function spaceOf(request: Request): Promise<string | null> {
	const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
	if (!token) return null;
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only the app's own addresses may call this from a browser. */
function withCors(response: Response, origin: string | null): Response {
	const allowed = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());
	const local = origin !== null && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
	if (origin && (allowed.includes(origin) || local)) {
		response.headers.set("Access-Control-Allow-Origin", origin);
		response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
		response.headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
		response.headers.set("Access-Control-Max-Age", "86400");
		response.headers.set("Vary", "Origin");
	}
	return response;
}
