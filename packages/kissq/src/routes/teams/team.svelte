<script lang="ts">
	import { fade } from 'svelte/transition';

	import { getQuestionConsoleContext } from '$lib/questionConsole.svelte';
	import { tooltip } from '$lib/tooltip.svelte';
	import { BrandedArray, TeamID } from '$lib/types';

	import { getDnDContext } from './dnd.svelte';
	import { getTeamGameContext } from './game.svelte';
	import Seat from './seat.svelte';

	import type { Attendant } from '$lib/attendant';
	import type { AttendantID } from '$lib/types';

	let {
		seats,
		ti
	}: {
		seats: ({ att: Attendant; ai: AttendantID }[] | undefined)[];
		ti: TeamID;
	} = $props();

	let Game = getTeamGameContext();
	let DnD = getDnDContext();
	let QuestionConsole = getQuestionConsoleContext();

	let maxSeat = $derived(
		seats.reduce(
			(max, atts) => Math.max(max, atts?.reduce((m, { att }) => Math.max(m, att.seat), 0) ?? 0),
			0
		)
	);
</script>

<div class="life">
	{#if QuestionConsole.showTotalStats}
		{Game.latestTeamDetails[ti].totalStats.won}勝{Game.latestTeamDetails[ti].totalStats.lost}敗{Game
			.latestTeamDetails[ti].totalStats.draw}分
	{:else if Game.currentState.teams[ti].teamLife === 'won' || Game.currentState.ifFinished}
		<div class="won">{Game.currentState.teamRanks[ti]} 位</div>
	{:else if Game.currentState.teams[ti].teamLife === 'lost'}
		<div class="lost">失格</div>
	{/if}
</div>

<div class="team-name">
	<input placeholder={`チーム${ti + 1}`} bind:value={Game.teams[ti].name} />
</div>

{#if !QuestionConsole.showTotalStats}
	<div
		class="team-score"
		style:background={`hsl(${(360 / Game.currentState.teams.length) * ti}, 90%, 40%)`}
		{@attach tooltip('チームの総得点')}
	>
		{#key Game.currentState.teams[ti].teamScore}
			<span in:fade>
				{Game.currentState.teams[ti].teamScore}
			</span>
		{/key}
	</div>
{/if}

<div
	class="members"
	class:with-seat={(Game.currentState.defaultRule.mode === 'aql' ||
		Game.currentState.defaultRule.mode === 'product') &&
		!QuestionConsole.showTotalStats}
	class:showTotalOverride={QuestionConsole.showTotalStats}
>
	{#each seats as atts, si (atts?.map(({ ai }) => ai).join(',') ?? si)}
		{#if atts}
			<Seat {seats} {ti} {atts} {si} />
		{/if}
	{/each}

	{#if DnD.dragTarget && (Game.currentState.defaultRule.mode === 'aql' || Game.currentState.defaultRule.mode === 'product')}
		<div
			class="new-seat"
			class:is-drop-target={DnD.dropTarget?.ti === ti && DnD.dropTarget.si === maxSeat + 1}
			ondragover={(event) => {
				if (DnD.dragTarget) {
					event.preventDefault();
					DnD.setDropTarget({ ti, si: maxSeat + 1 });
				}
			}}
			ondragleave={() => DnD.setDropTarget()}
			role="listitem"
		>
			<div class="seat-id">
				{maxSeat + 2}<small>枠</small>
			</div>
			<div class="name-dummy">新しい枠</div>
			<div></div>
		</div>
	{/if}

	<div class="bottom-buttons">
		<button
			disabled={Game.history.length > 0}
			onclick={() => {
				if (
					Game.attendants
						.filter((_, i) => Game.attendants[i].team === ti)
						.every(({ name }) => !name) ||
					confirm(
						`${Game.teams[ti].name || `チーム${ti + 1}`}を削除しますか？\nこの操作は元に戻せません。`
					)
				) {
					Game.attendants = BrandedArray<Attendant, AttendantID>(
						Game.attendants
							.filter((_, i) => Game.attendants[i].team !== ti)
							.map((att) => {
								if (att.team > ti) {
									return { ...att, team: TeamID(att.team - 1) };
								}
								return att;
							})
					);
					Game.teams.splice(ti, 1);
				}
			}}
			{@attach tooltip('このチームを削除します。')}
		>
			削除
		</button>
		<div class="spacer"></div>
		<button
			onclick={() =>
				QuestionConsole.postMessage({
					command: 'attendantAdded',
					attendant: Game.addAttendant({ teamID: TeamID(ti) })
				})}
			{@attach tooltip('このチームに新しいプレイヤーを追加します。')}
		>
			追加
		</button>
	</div>
</div>

<style>
	input {
		flex: 1 1 100%;
		min-width: 0;
		font-size: inherit;
		color: #fff;
		text-align: center;
		text-shadow:
			0px 0px 12px #0007,
			0px 0px 12px #0007;
		background: transparent;
		border: none;

		&::placeholder {
			color: #fff;
			text-shadow: none;
		}
	}

	.life {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 0.5em;
		font-size: 0.8em;
		font-weight: bold;
		color: #fff;
		white-space: nowrap;
		text-shadow:
			0px 10px 50px #444,
			0px 10px 50px #444;
	}

	.team-name {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		padding: 0 0.5em;
		text-align: center;
	}

	.team-score {
		display: flex;
		align-items: center;
		justify-content: center;
		font-weight: bold;
		text-align: center;
		text-shadow: 0 0 8px #000;
		border-radius: 5em;
		box-shadow: 0 0 10px #0008;
	}

	.members {
		display: grid;
		grid-template-columns: 1fr 2em;
		grid-column: 1 / -1;
		align-content: start;
		padding-right: 0.75em;
		padding-left: 0.75em;

		&.with-seat {
			grid-template-columns: 2em 1fr 2em 2.5em;
			padding-right: 0;
		}

		&.showTotalOverride {
			grid-template-columns: 1fr auto;
		}
	}

	.bottom-buttons {
		display: flex;
		grid-column: 1 / -1;
		align-items: center;
		width: calc(100% - 0.75em * 2);
		margin-top: 0.5em;
		opacity: 0;
		transition: opacity 0.3s;

		&:is(:global(.team:hover) *) {
			opacity: 1;
		}

		.spacer {
			flex-grow: 1;
		}

		button {
			color: #fff;
			background-color: #00000040;
			border: none;
			border-radius: 0;
			box-shadow: 3px 3px 6px #00000080;
			backdrop-filter: blur(10px);

			&:not([disabled], .disabled):hover {
				background-color: #ffffff10;
			}

			&[disabled],
			&.disabled {
				opacity: 0.1;
			}
		}
	}

	.new-seat {
		display: grid;
		grid-template-columns: 2em 1fr 4.5em;
		grid-column: 1 / -1;
		align-content: start;

		&.is-drop-target {
			color: #000;
			background-color: yellow;
			box-shadow: 0 0 10px #f008;
		}

		.name-dummy {
			text-align: center;
			background-color: #00000040;
		}
	}

	:global {
		.seat-id {
			display: flex;
			grid-column: 1 / 2;
			gap: 0.1em;
			align-items: center;
			justify-content: center;
			background-color: #aaa3;
			border-radius: 1em 0 0 1em;

			small {
				margin-top: 0.75em;
				font-size: 0.5em;
			}
		}
	}

	:global([data-theme='high-contrast']) {
		input {
			color: black;
			text-shadow: none;
			background: white;

			&::placeholder {
				color: black;
			}
		}

		.team-score {
			color: white;
		}

		.bottom-buttons {
			button {
				background: black;

				&:not([disabled], .disabled):hover {
					background: #444;
				}
			}
		}
	}
</style>
