<script lang="ts">
	import { enhance } from '$app/forms';
	import { onDestroy, tick } from 'svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	type QRDetector = {
		detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
	};
	type QRDetectorConstructor = new (options: { formats: string[] }) => QRDetector;

	let tokenOrUrl = $state('');
	let videoElement: HTMLVideoElement | null = null;
	let formElement: HTMLFormElement | null = null;
	let stream: MediaStream | null = null;
	let scanning = $state(false);
	let scanError = $state('');

	async function stopScan() {
		scanning = false;
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		if (videoElement) videoElement.srcObject = null;
	}

	async function detectLoop(detector: QRDetector) {
		while (scanning && videoElement) {
			try {
				const codes = await detector.detect(videoElement);
				const value = codes.find((code) => code.rawValue)?.rawValue;
				if (value) {
					tokenOrUrl = value;
					await stopScan();
					await tick();
					formElement?.requestSubmit();
					return;
				}
			} catch {
				scanError = 'La lecture caméra a été interrompue. Vous pouvez coller le token ci-dessous.';
				await stopScan();
				return;
			}
			await new Promise<void>((resolve) => setTimeout(resolve, 150));
		}
	}

	async function startScan() {
		scanError = '';
		const detectorConstructor = (
			window as unknown as { BarcodeDetector?: QRDetectorConstructor }
		).BarcodeDetector;
		if (!detectorConstructor || !navigator.mediaDevices?.getUserMedia) {
			scanError = 'Le scan caméra n’est pas supporté par ce navigateur. Collez le contenu du QR code ci-dessous.';
			return;
		}

		try {
			stream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: { ideal: 'environment' } },
				audio: false
			});
			if (!videoElement) throw new Error('Video element unavailable');
			videoElement.srcObject = stream;
			await videoElement.play();
			scanning = true;
			void detectLoop(new detectorConstructor({ formats: ['qr_code'] }));
		} catch {
			await stopScan();
			scanError = 'Caméra inaccessible. Autorisez-la dans le navigateur ou collez le token ci-dessous.';
		}
	}

	onDestroy(() => {
		void stopScan();
	});
</script>

<svelte:head><title>Scanner un accueil — {data.assocName}</title></svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div>
		<a href="/admin" class="text-sm text-primary/60 hover:text-primary">← Tableau de bord</a>
		<h1 class="text-2xl font-black text-primary mt-1">Valider une demande d'accueil</h1>
		<p class="text-sm text-primary/60 mt-2">
			Scan réservé aux membres du bureau connectés. QR code perdu ou caméra indisponible ?
			<a href="/admin/arrivals" class="underline">Retrouvez la demande dans la liste des demandes d'accueil</a>.
		</p>
	</div>

	<section class="card p-6 space-y-4">
		<h2 class="text-lg font-black text-primary">1. Scanner le QR code du visiteur</h2>
		<p class="text-sm text-primary/70">
			Utilisez l'appareil photo de votre appareil authentifié pour ouvrir le lien du QR code.
			Si le scan intégré n'est pas disponible (Safari, Firefox), l'appareil photo natif du téléphone ouvre le QR code directement.
			Si la connexion est demandée, utilisez votre magic link : vous reviendrez automatiquement à cette demande.
		</p>
		<div class="rounded-lg bg-lavender-light px-4 py-3 text-sm text-primary/70">
			Vous pouvez aussi coller ci-dessous le contenu du QR code ou son token. Ne transmettez jamais ce lien à une personne non authentifiée.
		</div>
		{#if form?.error}<p class="text-sm text-red-700" role="alert">{form.error}</p>{/if}
		{#if scanError}<p class="text-sm text-red-700" role="alert">{scanError}</p>{/if}
		<video
			bind:this={videoElement}
			class={scanning ? 'w-full rounded-lg bg-black' : 'hidden'}
			muted
			playsinline
			aria-label="Aperçu de la caméra pour scanner le QR code"
		></video>
		<button
			type="button"
			class="btn-outline w-full"
			onclick={scanning ? stopScan : startScan}
		>
			{scanning ? 'Arrêter la caméra' : 'Activer la caméra et scanner le QR code'}
		</button>
		<form bind:this={formElement} method="POST" use:enhance class="space-y-3">
			<label for="tokenOrUrl" class="label">Contenu du QR code ou token</label>
			<textarea id="tokenOrUrl" name="tokenOrUrl" required rows="3" class="input font-mono text-xs" placeholder="https://.../admin/arrivals/..." bind:value={tokenOrUrl}></textarea>
			<button type="submit" class="btn-primary w-full">Ouvrir la demande à valider</button>
		</form>
	</section>

	<section class="card p-6 space-y-3">
		<h2 class="text-lg font-black text-primary">2. Vérifier avec le visiteur</h2>
		<ol class="list-decimal list-inside space-y-2 text-sm text-primary/70">
			<li>Comparez l'identité, l'email, l'adresse et l'objet déclarés.</li>
			<li>Confirmez uniquement les règlements réellement encaissés.</li>
			<li>Choisissez la séance et la table, puis validez. Le QR code devient inutilisable pour toute nouvelle écriture.</li>
		</ol>
	</section>
</div>
