<script lang="ts">
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';

	import { getGameContext } from '$lib/gameContext';

	const Game = getGameContext();

	let dialog: HTMLDialogElement;

	let show = $state(false);
	let dragging = $state<number | null>(null);
	let dropTarget = $state<number | null>(null);
	let timer: ReturnType<typeof setTimeout> | null = null;

	function onDragEnd() {
		if (dragging != null && dropTarget != null) {
			if (dragging > dropTarget) {
				const entry = Game.history.splice(dragging, 1)[0];
				Game.history.splice(dropTarget, 0, entry);
			} else if (dragging < dropTarget) {
				Game.history.splice(dropTarget, 0, Game.history[dragging]);
				Game.history.splice(dragging, 1);
			}
		}

		dragging = null;
		dropTarget = null;
	}

	function onmouseenter() {
		show = true;
		if (timer) {
			clearTimeout(timer);
		}
	}

	function onmouseleave() {
		timer = setTimeout(() => (show = false), 200);
	}
</script>

<button
	class="undo-button"
	onclick={() => Game.clickUndo()}
	{onmouseenter}
	{onmouseleave}
	disabled={Game.history.length === 0}
>
	{#key Game.history.length}
		↩
		<span in:fade>
			{Game.history.at(-1)?.toString(Game.currentState) || 'この世の始まり'}
		</span>を元に戻す
	{/key}
</button>

{#if show && Game.history.length > 0}
	<div
		class="popover"
		role="tooltip"
		transition:fade={{ duration: 100 }}
		{onmouseenter}
		{onmouseleave}
	>
		<button class="edit-button" onclick={() => dialog.showModal()}>歴史を改ざんする</button>

		{#each Game.history.slice(-5, -1) as entry, i (i)}
			<div>{entry.toString(Game.currentState)}</div>
			<div class="arrow">▼</div>
		{/each}
	</div>
{/if}

<dialog bind:this={dialog}>
	<h1>歴史を改ざんする</h1>

	<div class="history-list">
		{#each Game.history as entry, ord (entry.uid)}
			<div
				class={['entry', { 'drop-target': dropTarget === ord }]}
				role="listitem"
				ondragstart={() => (dragging = ord)}
				ondragover={(event) => {
					event.preventDefault();
					dropTarget = ord;
				}}
				ondragend={onDragEnd}
				animate:flip={{ duration: 500 }}
				style:opacity={dragging === ord ? 0.25 : 1}
				draggable="true"
			>
				<div class="drag-handle">⠿</div>
				<div class="entry-name">
					{entry.toString(Game.currentState)}

					{#if ord === 0}
						（一番最初）
					{:else if ord === Game.history.length - 1}
						（最新）
					{/if}
				</div>
				<button onclick={() => Game.history.splice(ord, 1)}>削除</button>
			</div>
		{:else}
			まだ歴史がありません。
		{/each}

		<div
			class="dummy-drop-target"
			class:drop-target={dropTarget === Game.history.length}
			role="listitem"
			ondragover={(event) => {
				event.preventDefault();
				dropTarget = Game.history.length;
			}}
			ondragend={onDragEnd}
		></div>
	</div>

	<div class="buttons">
		<div class="spacer"></div>
		<button onclick={() => dialog.close()}>閉じる</button>
	</div>
</dialog>

<style>
	.undo-button {
		max-width: 25dvw !important;
		anchor-name: --undo-button;
	}

	.popover {
		position: absolute;
		right: anchor(right);
		bottom: calc(anchor(top) + 0.25em);
		left: anchor(left);
		z-index: 9999;
		min-width: 10em;
		padding: 0.5em;
		position-anchor: --undo-button;
		font-size: 0.8em;
		text-align: center;
		text-wrap: pretty;
		background: rgb(255 255 255 / 50%);
		border-radius: 0.25rem;
		box-shadow: 0 2px 30px rgba(0, 0, 0, 0.5);
		backdrop-filter: blur(0.5em);
	}

	.arrow {
		padding: 0.25em;
		font-size: 0.6em;
		font-weight: bold;
		opacity: 0.4;
	}

	.edit-button {
		width: 100%;
		max-width: unset;
		margin-bottom: 0.5em;
	}

	dialog[open] {
		display: grid;
		grid-template-rows: 1fr auto;
		gap: 0.5em;
		width: 30em;
		user-select: none;
	}

	.history-list {
		overflow-y: auto;
	}

	dialog .entry {
		position: relative;
		box-sizing: border-box;
		display: flex;
		gap: 0.5em;
		align-items: center;
		width: 100%;
		padding: 0.125em 0.25em;

		&:hover {
			background-color: #00000020;
		}
	}

	.drag-handle {
		cursor: grab;
	}

	.entry-name {
		flex: 1;
		cursor: grab;
	}

	.dummy-drop-target {
		position: relative;
		width: 100%;
		height: 10px;
	}

	.drop-target::before {
		position: absolute;
		top: 0px;
		box-sizing: border-box;
		display: inline-block;
		width: 90%;
		pointer-events: none;
		content: '';
		border-top: 10px dashed red;
	}
</style>
