<script lang="ts">
	import MemberForm from '$lib/components/MemberForm.svelte';
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let confirmDelete = $state(false);
</script>

<MemberForm data={{ member: data.member, user: data.user }} {form} />

<!-- Zone danger (admin uniquement) -->
{#if data.user?.role === 'admin'}
	<div class="max-w-3xl mx-auto mt-8">
		<section class="card border-red-200 p-6">
			<h2 class="font-black text-red-700 mb-2">Zone danger</h2>
			<p class="text-sm text-primary/60 mb-4">
				La suppression d'un membre est irréversible. Les cotisations, réparations et participations
				associées seront également supprimées.
			</p>
			{#if confirmDelete}
				<form method="POST" action="?/delete" use:enhance class="flex items-center gap-3 flex-wrap">
					<p class="text-sm text-red-700 font-medium">Confirmer la suppression de {data.member.firstname} {data.member.lastname} ?</p>
					<button type="submit" class="btn-danger text-sm">Oui, supprimer</button>
					<button type="button" class="btn-outline text-sm" onclick={() => (confirmDelete = false)}>Annuler</button>
				</form>
			{:else}
				<button type="button" class="btn-danger text-sm" onclick={() => (confirmDelete = true)}>
					Supprimer ce membre
				</button>
			{/if}
		</section>
	</div>
{/if}
