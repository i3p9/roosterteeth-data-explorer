import { defineConfig, transformWithOxc } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

function jsxInJsPlugin() {
	return {
		name: "jsx-in-js",
		enforce: "pre",
		async transform(code, id) {
			if (!id.includes("/src/") || !id.endsWith(".js")) return null;
			return transformWithOxc(code, id, {
				lang: "jsx",
				jsx: { runtime: "automatic" },
			});
		},
	};
}

export default defineConfig({
	plugins: [jsxInJsPlugin(), react(), tailwindcss()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "src"),
		},
	},
	optimizeDeps: {
		rolldownOptions: {
			moduleTypes: {
				".js": "jsx",
			},
		},
	},
	build: {
		outDir: "dist/client",
		emptyOutDir: true,
	},
	server: {
		port: 3000,
		proxy: {
			"/api": {
				target: "http://127.0.0.1:8787",
				changeOrigin: true,
			},
		},
	},
});
