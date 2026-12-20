import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [cloudflare()],
	// The Worker answers CORS itself; the dev server's own handling would hide it.
	server: { cors: false },
});
