<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// Sous-titre de marque : la ville si configurée, sinon le nom de l'association.
	let subtitle = $derived(data.assocTown || data.assocName);
</script>

<div class="min-h-screen flex flex-col bg-white">
	<!-- Hero : fond navy, texte blanc, CTA corail -->
	<div class="flex-1 flex flex-col items-center justify-center bg-primary text-white px-4 py-16">
		<div class="w-full max-w-md text-center">
			<h1 class="text-5xl font-black mb-2">Repair Café</h1>
			<p class="text-accent font-bold uppercase tracking-widest text-sm mb-8">{subtitle}</p>

			<div class="bg-white rounded-card p-8 shadow-card text-left">
				<h2 class="text-xl font-black text-primary text-center mb-2">Gestion associative</h2>
				<p class="text-sm text-primary/70 text-center mb-8">
					Membres, cotisations, réparations, dons — tout au même endroit.
				</p>

				<div class="space-y-3">
					<a href="/login" class="btn-primary w-full">Se connecter</a>
					<a href="/inscription" class="btn-outline w-full">S'inscrire à une séance</a>
					<a href="/accueil" class="btn-outline w-full">Arrivée en permanence</a>
				</div>
			</div>

			<p class="text-center text-sm text-white/60 mt-8 font-bold">
				Jeter ? Pas question !
			</p>
		</div>
	</div>
</div>
