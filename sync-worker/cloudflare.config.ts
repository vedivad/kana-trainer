import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "kana-sync",
		compatibilityDate: "2026-11-10",
		entrypoint,
		env: {
			DB: bindings.d1({ name: "kana-sync" }),
			// Browsers on these addresses may call the Worker (localhost is always allowed, for checks).
			ALLOWED_ORIGINS: bindings.text("https://vedivad.github.io"),
		},
	},
});
