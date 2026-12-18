<script lang="ts">
	import '../app.css';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();
</script>

<svelte:head>
	<title>{data.assocName} — Gestion</title>
	<meta
		name="description"
		content="Application de gestion associative : membres, cotisations, réparations, dons."
	/>
</svelte:head>

<a class="skip-link" href="#main-content">Aller au contenu</a>

{@render children()}
