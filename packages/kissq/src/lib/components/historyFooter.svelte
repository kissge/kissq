<script lang="ts">
	import { flip } from 'svelte/animate';
	import { fade, slide } from 'svelte/transition';

	import { getGameContext } from '$lib/gameContext';
	import { getDisplayText } from '$lib/historyEntry';

	const Game = getGameContext();

	let wrapper: HTMLDivElement;

	$effect(() => {
		if (Game.history.length > 0) {
			wrapper.scrollLeft = wrapper.scrollWidth;
		}
	});
</script>

<div class="wrapper" bind:this={wrapper} transition:fade>
	{#each Game.history as entry, i (entry.uid)}
		<div
			class={['history-entry', entry.type]}
			animate:flip
			in:slide={{ axis: 'x', delay: i === 0 ? 0 : 300, duration: 100 }}
		>
			{getDisplayText(entry, Game.currentState)}
		</div>
	{:else}
		<div class="empty" in:fade>まだ何もないよ</div>
	{/each}

	{#if Game.rules[0]?.questionLimit != null && Game.currentState.questionCount > Game.rules[0].questionLimit}
		<div class="history-entry finished" in:slide={{ axis: 'x', delay: 300, duration: 100 }}>
			問題終了
		</div>
	{/if}

	<div class="fader"></div>
</div>

<style>
	.wrapper {
		position: absolute;
		top: 0;
		right: calc(anchor(--other-menu-button left) + 3px);
		bottom: 0;
		left: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		position-anchor: --other-menu-button;
		overflow: hidden;
		font-size: 0.6em;
		white-space: nowrap;
		user-select: none;
		background: #eee;
	}

	.empty {
		color: #ccc;
	}

	.fader {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		width: 5em;
		pointer-events: none;
		background: linear-gradient(to right, #eee 0%, #eee0 100%);
	}
</style>
