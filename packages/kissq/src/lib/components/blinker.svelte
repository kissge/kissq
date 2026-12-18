<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	import { getLayoutContext } from '$lib/layout.svelte';

	let { texts }: { texts: string[] } = $props();

	const Layout = getLayoutContext();

	let span: HTMLSpanElement;

	onMount(() => {
		const uid = Math.random();
		const callback = () => {
			span.style.maxWidth = '';
			span.style.maxHeight = '';
			setTimeout(() => {
				const { width, height } = span.getBoundingClientRect();
				span.style.maxWidth = `${width}px`;
				span.style.maxHeight = `${height}px`;
			}, 10);
		};
		Layout.subscribe(uid, callback);

		const observer = new ResizeObserver(() => Layout.callbackAll());
		observer.observe(span.closest('.attendant')!);

		return () => {
			Layout.unsubscribe(uid);
			observer.disconnect();
		};
	});
</script>

<span class="blinker" bind:this={span}>
	{#key Layout.clock}
		<span in:fade>{texts[Layout.clock]}</span>
	{/key}
</span>

<style>
	.blinker {
		position: relative;
		display: inline-block;
		overflow: visible;

		span {
			position: relative;
			left: 50%;
			display: inline-block;
			width: auto;
			line-height: 1;
			text-align: center;
			white-space: nowrap;
			pointer-events: none;
			transform: translateX(-50%);
		}
	}
</style>
