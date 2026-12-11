import { sveltekit } from '@sveltejs/kit/vite';
import { SvelteKitPWA } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';
import devtoolsJson from 'vite-plugin-devtools-json';

export default defineConfig({
	plugins: [
		sveltekit(),
		SvelteKitPWA({
			base: process.argv.includes('dev') ? '' : '/kissq/',
			registerType: 'autoUpdate',
			manifest: {
				name: 'kissQ',
				short_name: 'kissQ',
				description: 'クイズ得点板のkissQ。各種早押しクイズルールに対応、休み数管理も',
				theme_color: '#0d2540',
				icons: [
					{
						src: 'kissq-pwa.png',
						sizes: 'any',
						type: 'image/png',
						purpose: 'any maskable'
					}
				]
			}
		}),
		devtoolsJson()
	]
});
