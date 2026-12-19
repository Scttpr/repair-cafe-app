import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	test: {
		include: ['src/**/*.{test,spec}.{js,ts}'],
		environment: 'node',
		// Les tests d'intégration DB partagent la même base de test :
		// pas de parallélisme entre fichiers pour éviter les interférences.
		fileParallelism: false
	}
});
