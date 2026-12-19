<script lang="ts">
	import MemberForm from '$lib/components/MemberForm.svelte';
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let confirmDelete = $state(false);
</script>

{#if !data.member.deletedAt}
	<MemberForm data={{ member: data.member, user: data.user }} {form} />
{/if}

{#if data.member.deletedAt}
	<div class="max-w-3xl mx-auto mt-8">
		<section class="card border-accent-200 bg-accent-50 p-6">
			<h2 class="font-black text-accent-800 mb-2">Fiche archivée</h2>
			<p class="text-sm text-primary/70 mb-4">Les pièces comptables et l'historique sont conservés. La réactivation est journalisée.</p>
			<form method="POST" action="?/reactivate" use:enhance>
				<button type="submit" class="btn-primary text-sm">Réactiver cette fiche</button>
			</form>
		</section>
	</div>
{/if}

<!-- Zone danger (admin uniquement) -->
{#if data.user?.role === 'admin' && !data.member.deletedAt}
	<div class="max-w-3xl mx-auto mt-8">
		<section class="card border-red-200 p-6">
			<h2 class="font-black text-red-700 mb-2">Zone danger</h2>
			<p class="text-sm text-primary/60 mb-4">
				L'archivage masque la fiche des listes et des sélections, sans supprimer ses cotisations,
				réparations, participations ou reçus fiscaux.
			</p>
			{#if confirmDelete}
				<form method="POST" action="?/delete" use:enhance class="flex items-center gap-3 flex-wrap">
					<p class="text-sm text-red-700 font-medium">Confirmer l'archivage de {data.member.firstname} {data.member.lastname} ?</p>
					<button type="submit" class="btn-danger text-sm">Oui, archiver</button>
					<button type="button" class="btn-outline text-sm" onclick={() => (confirmDelete = false)}>Annuler</button>
				</form>
			{:else}
				<button type="button" class="btn-danger text-sm" onclick={() => (confirmDelete = true)}>
					Archiver ce membre
				</button>
			{/if}
		</section>
	</div>
{/if}
