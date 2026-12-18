import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({
			out: 'build'
		})
		// CSRF : comportement par défaut de SvelteKit (vérification d'origine
		// sur les POST de formulaires). En production derrière un proxy,
		// définir la variable d'environnement ORIGIN et, si besoin,
		// csrf.trustedOrigins pour des origins supplémentaires.
	}
};

export default config;
