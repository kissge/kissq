<script lang="ts">
	import 'toastify-js/src/toastify.css';
	import './global.css';

	import { onMount } from 'svelte';
	import Toastify from 'toastify-js';
	// @ts-expect-error PWA
	import { pwaInfo } from 'virtual:pwa-info';

	import { isSafari } from '$lib/browser';

	let { children } = $props();

	const knownErrors = {
		'Failed to fetch': '通信エラー',
		'Uncaught TypeError: Failed to fetch': '通信エラー',
		'ResizeObserver loop completed with undelivered notifications.': false
	} as Record<string, string | false>;
	function handleError(event: ErrorEvent | PromiseRejectionEvent) {
		event.preventDefault();
		console.error('Error event:', event);
		const rawMessage = 'message' in event ? event.message : event.reason.message;

		if (knownErrors[rawMessage] === false) {
			// Ignore
			return;
		}

		Toastify({
			text: `エラーが発生しました: ${knownErrors[rawMessage] ?? rawMessage}`
		}).showToast();
	}

	onMount(() => {
		if (isSafari) {
			Toastify({ text: 'SafariじゃなくてChromeかEdgeを使ってください＞＜' }).showToast();
		}

		window.addEventListener('error', handleError);
		window.addEventListener('unhandledrejection', handleError);

		return () => {
			window.removeEventListener('error', handleError);
			window.removeEventListener('unhandledrejection', handleError);
		};
	});
</script>

<svelte:head>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pwaInfo?.webManifest.linkTag}
</svelte:head>

{@render children?.()}
