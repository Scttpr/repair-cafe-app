<script lang="ts">
	import ArrivalValidation from '$lib/components/ArrivalValidation.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<ArrivalValidation {data} {form} />
