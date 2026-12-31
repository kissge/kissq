<script lang="ts">
	let { url, theme = 'light' } = $props();

	let container: HTMLDivElement;

	$effect(() => {
		if (!container || !url) return;

		const renderTweet = () => {
			window.twttr?.widgets?.load(container);
		};

		const scriptSrc = 'https://platform.x.com/widgets.js';

		if (window.twttr) {
			renderTweet();
		} else if (!document.querySelector(`script[src="${scriptSrc}"]`)) {
			const script = document.createElement('script');
			script.src = scriptSrc;
			script.async = true;
			script.onload = renderTweet;
			document.body.appendChild(script);
		}
	});
</script>

<div bind:this={container}>
	{#key url}
		<blockquote class="twitter-tweet" data-theme={theme}>
			<a href={url}>Xのポストを読み込み中……</a>
		</blockquote>
	{/key}
</div>

<style>
	a {
		color: inherit;
	}
</style>
