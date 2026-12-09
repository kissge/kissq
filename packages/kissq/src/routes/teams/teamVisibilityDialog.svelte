<script lang="ts">
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';

	import { getTeamGameContext } from './game.svelte';

	const Game = getTeamGameContext();

	let dialog: HTMLDialogElement;

	let dragging = $state<number | null>(null);
	let dropTarget = $state<number | null>(null);

	let orderedTeams = $derived(
		Game.teams
			.map((team, ti) => ({ team, ti }))
			.sort((a, b) => a.team.manualOrder - b.team.manualOrder)
	);

	function onDragEnd() {
		if (dragging != null && dropTarget != null) {
			orderedTeams[dragging].team.manualOrder = dropTarget - 0.5;
			orderedTeams.forEach(({ team }, ti) => (team.manualOrder = ti));
		}

		dragging = null;
		dropTarget = null;
	}
</script>

<button disabled={Game.teams.length === 0} onclick={() => dialog.showModal()}>
	チーム入れ替え
</button>

<dialog closedby="any" transition:fade={{ duration: 100 }} bind:this={dialog}>
	<h1>チームの表示・非表示と表示順</h1>

	<div class="team-list">
		{#each orderedTeams as { team, ti }, ord (team.name + ti)}
			<div
				class={['team', { 'drop-target': dropTarget === ord }]}
				role="listitem"
				ondragstart={() => {
					dragging = ord;
				}}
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
				<div class="team-name">{team.name || 'チーム' + (ti + 1)}</div>
				<label>
					<input
						type="checkbox"
						checked={!team.hidden}
						onchange={() => (team.hidden = !team.hidden)}
					/>
					表示
				</label>
			</div>
		{/each}

		<div
			class="dummy-drop-target"
			class:drop-target={dropTarget === orderedTeams.length}
			role="listitem"
			ondragover={(event) => {
				event.preventDefault();
				dropTarget = orderedTeams.length;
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
	dialog {
		width: 20em;
		user-select: none;
	}

	h1 {
		margin-top: 0;
		margin-bottom: 0.5em;
		font-size: 1em;
	}

	.team-list {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
	}

	.team {
		position: relative;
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

	.team-name {
		flex: 1;
		cursor: grab;
	}

	label {
		padding: 0.125em 0.5em;

		&:hover {
			background: unset;
		}
	}

	input[type='checkbox'] {
		width: 1.5em;
		height: 1.5em;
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
