<script lang="ts">
	import MemberForm from '$lib/components/MemberForm.svelte';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();
</script>

<MemberForm data={{ member: null }} {form} />
