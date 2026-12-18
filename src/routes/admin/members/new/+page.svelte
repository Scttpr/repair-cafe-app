<script lang="ts">
	import MemberForm from '$lib/components/MemberForm.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<MemberForm data={{ member: null, user: data.user }} {form} />
