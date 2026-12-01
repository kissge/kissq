<script lang="ts">
	import 'toastify-js/src/toastify.css';
	import './global.css';

	import { onMount } from 'svelte';
	import Toastify from 'toastify-js';
	// @ts-expect-error PWA
	import { pwaInfo } from 'virtual:pwa-info';

	import { isSafari } from '$lib/browser';

	let { children } = $props();

	onMount(() => {
		if (isSafari) {
			Toastify({ text: 'SafariじゃなくてChromeかEdgeを使ってください＞＜' }).showToast();
		}
	});
</script>

<svelte:head>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pwaInfo?.webManifest.linkTag}
</svelte:head>

{@render children?.()}
