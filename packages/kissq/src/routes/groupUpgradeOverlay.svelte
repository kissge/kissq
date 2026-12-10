<script lang="ts">
	import { fade, slide } from 'svelte/transition';

	import { getGameContext } from '$lib/gameContext';
	import { getGroupSymbol } from '$lib/utils';

	import type { AttendantID } from '$lib/types';

	let Game = getGameContext();

	let shown = $state(false);
	let attendants = $state<{ attendantID: AttendantID; groupID: number }[]>([]);

	export function show(
		targets: { attendantID: AttendantID; beforeGroupID: number; afterGroupID: number }[]
	) {
		attendants = targets.map((target) => ({
			attendantID: target.attendantID,
			groupID: target.beforeGroupID
		}));
		shown = true;

		setTimeout(() => {
			attendants = targets.map((target) => ({
				attendantID: target.attendantID,
				groupID: target.afterGroupID
			}));
		}, 1000);

		setTimeout(() => {
			shown = false;
		}, 3000);
	}
</script>

{#if shown}
	<div class="overlay" transition:fade>
		<div class="table">
			{#each attendants as { attendantID, groupID }, i (i)}
				<div class="name">
					{Game.attendants[attendantID].name || `プレイヤー${attendantID + 1}`}
				</div>

				{#key groupID}
					<div class="group" style:background-color={Game.getGroupColor(groupID)} in:slide>
						{getGroupSymbol(groupID)}
					</div>
				{/key}
			{/each}
		</div>
	</div>
{/if}

<style>
	.overlay {
		position: fixed;
		inset: 0;
		z-index: 9998;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		font-size: 3em;
		font-weight: bold;
		color: white;
		user-select: none;
		background-color: rgba(0, 0, 0, 0.6);
	}

	.table {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.25em 2em;
	}

	.name {
		text-shadow: 0 0 0.5em black;
	}

	.group {
		width: 1em;
		padding: 0 0.5em;
		text-align: center;
		border-radius: 0.25em;
	}
</style>
