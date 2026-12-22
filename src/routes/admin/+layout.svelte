<script lang="ts">
	import { page } from '$app/stores';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();

	// Sous-titre de marque : la ville si configurée, sinon le nom de l'association.
	let subtitle = $derived(data.assocTown || data.assocName);

	const navItems: Array<{
		href: string;
		label: string;
		icon: string;
	}> = [
		{
			href: '/admin',
			label: 'Tableau de bord',
			icon: 'M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z'
		},
		{
			href: '/accueil',
			label: "Formulaire d'accueil",
			icon: 'M18 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM3 19.235v-.11a6.375 6.375 0 0112.75 0v.109A12.318 12.318 0 019.374 21c-2.331 0-4.512-.645-6.374-1.766z'
		},
		{
			href: '/admin/arrivals/scan',
			label: 'Valider un accueil',
			icon: 'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M7 12h10'
		},
		{
			href: '/admin/arrivals',
			label: "Demandes d'accueil",
			icon: 'M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm-.375 5.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z'
		},
		{
			href: '/admin/members',
			label: 'Membres',
			icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z'
		},
		{
			href: '/admin/memberships',
			label: 'Cotisations',
			icon: 'M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z'
		},
		{
			href: '/admin/sessions',
			label: 'Séances',
			icon: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5'
		},
		{
			href: '/admin/trainings',
			label: 'Formations',
			icon: 'M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5'
		},
		{
			href: '/admin/repairs',
			label: 'Réparations',
			icon: 'M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z'
		},
		{
			href: '/admin/donations',
			label: 'Dons & CERFA',
			icon: 'M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H4.5a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V7.5m-1.5-5.25v5.25m0 0H12m0 0h1.5m-1.5 0H12m3.75 6H12m0 0H8.25m3.75 0v3m0-3v-3m0 3h3.75m-3.75 0h-3.75m0-3h3.75m-3.75 0H8.25m9 3.75v3m0-3v-3m0 3h3.75m-3.75 0h-3.75'
		},
		{
			href: '/admin/audit',
			label: "Journal d'audit",
			icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z'
		},
		{
			href: '/admin/settings',
			label: 'Paramètres',
			icon: 'M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z M15 12a3 3 0 11-6 0 3 3 0 016 0z'
		}
	];

	let mobileMenuOpen = $state(false);

	function isActive(href: string): boolean {
		if (href === '/admin') return $page.url.pathname === '/admin';
		// « Valider un accueil » (scan) et « Demandes d'accueil » (liste + validation par id)
		// partagent le préfixe /admin/arrivals : on les distingue explicitement.
		const path = $page.url.pathname;
		if (href === '/admin/arrivals/scan') return path.startsWith(href);
		if (href === '/admin/arrivals') return path === href || path.startsWith('/admin/arrivals/requests');
		return $page.url.pathname.startsWith(href);
	}

	function getInitials(name: string | undefined): string {
		if (!name) return '?';
		return name
			.split(' ')
			.map((n) => n[0])
			.join('')
			.toUpperCase()
			.slice(0, 2);
	}
</script>

<div class="min-h-screen bg-lavender-light">
	<!-- Overlay mobile -->
	{#if mobileMenuOpen}
		<button
			type="button"
			class="fixed inset-0 z-40 bg-primary/30 backdrop-blur-sm lg:hidden cursor-default"
			onclick={() => (mobileMenuOpen = false)}
			aria-label="Fermer le menu"
			tabindex="-1"
		></button>
	{/if}

	<!-- Sidebar -->
	<aside
		class="fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-lavender flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 {mobileMenuOpen
			? 'translate-x-0'
			: '-translate-x-full'}"
	>
		<!-- Brand -->
		<div class="flex items-center gap-3 px-6 h-20 border-b border-lavender shrink-0">
			<a href="/admin" class="flex items-center gap-3 group" onclick={() => (mobileMenuOpen = false)}>
				<span
					class="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white font-black text-lg shrink-0 group-hover:bg-accent transition-colors"
				>
					R
				</span>
				<span class="leading-tight">
					<span class="block font-black text-primary group-hover:text-accent transition-colors">Repair Café</span>
					<span class="block text-[10px] font-bold text-accent uppercase tracking-widest">{subtitle}</span>
				</span>
			</a>
			<!-- Close button mobile -->
			<button
				type="button"
				class="ml-auto lg:hidden p-2 rounded-lg hover:bg-lavender-light text-primary transition-colors"
				onclick={() => (mobileMenuOpen = false)}
				aria-label="Fermer"
			>
				<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<!-- Navigation -->
		<nav class="flex-1 overflow-y-auto px-4 py-6" aria-label="Navigation principale">
			<p class="px-3 mb-3 text-[10px] font-bold text-primary/40 uppercase tracking-widest">Menu</p>
			<ul class="space-y-1">
				{#each navItems as item}
					<li>
						<a
							href={item.href}
							class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold transition-all {isActive(
								item.href
							)
								? 'bg-primary text-white shadow-card'
								: 'text-primary/70 hover:bg-lavender-light hover:text-primary'}"
							onclick={() => (mobileMenuOpen = false)}
							aria-current={isActive(item.href) ? 'page' : undefined}
						>
							<svg
								class="w-5 h-5 shrink-0 {isActive(item.href) ? 'text-white' : 'text-primary/50'}"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="1.8"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d={item.icon} />
							</svg>
							{item.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<!-- User section -->
		<div class="border-t border-lavender p-4 shrink-0">
			<div class="flex items-center gap-3 px-2 py-2 rounded-xl bg-lavender-light">
				<span
					class="w-10 h-10 rounded-full bg-accent text-white flex items-center justify-center text-sm font-black shrink-0"
				>
					{getInitials(data.user?.name)}
				</span>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-bold text-primary truncate">{data.user?.name}</p>
					<p class="text-xs text-primary/50 truncate">Bureau</p>
				</div>
			</div>
			<form method="POST" action="/logout" class="mt-2">
				<button
					type="submit"
					class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-primary/60 hover:bg-lavender-light hover:text-primary transition-colors"
				>
					<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"
						/>
					</svg>
					Déconnexion
				</button>
			</form>
		</div>
	</aside>

	<!-- Main content -->
	<div class="lg:pl-72 flex flex-col min-h-screen">
		<!-- Top bar mobile -->
		<header
			class="lg:hidden sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-lavender px-4 h-16 flex items-center justify-between"
		>
			<button
				type="button"
				class="p-2 rounded-lg hover:bg-lavender-light text-primary transition-colors"
				onclick={() => (mobileMenuOpen = true)}
				aria-label="Ouvrir le menu"
			>
				<svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
			</button>
			<span class="font-black text-primary">Repair Café</span>
			<span
				class="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center text-xs font-black"
			>
				{getInitials(data.user?.name)}
			</span>
		</header>

		<main id="main-content" class="flex-1 px-4 sm:px-6 lg:px-10 py-8 max-w-7xl w-full mx-auto">
			{@render children()}
		</main>
	</div>
</div>
