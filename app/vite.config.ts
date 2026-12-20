import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ out: 'build' }),
			// Versionsnummer aus package.json, angezeigt in den Einstellungen
			version: { name: pkg.version },
			// Herkunftsprüfung für Formulare machen wir selbst in hooks.server.ts,
			// damit wir bei Ablehnung eine verständliche Meldung anzeigen können.
			csrf: { trustedOrigins: ['*'] },
			// Content Security Policy: nur eigene Skripte, keine fremden Quellen.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'form-action': ['self'],
					'base-uri': ['self'],
					'frame-ancestors': ['none'],
					'object-src': ['none']
				}
			}
		})
	]
});
