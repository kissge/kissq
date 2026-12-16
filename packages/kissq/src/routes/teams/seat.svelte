<script lang="ts">
	import { fade } from 'svelte/transition';

	import { getQuestionConsoleContext } from '$lib/questionConsole.svelte';
	import { tooltip } from '$lib/tooltip.svelte';

	import { getDnDContext } from './dnd.svelte';
	import { getTeamGameContext } from './game.svelte';
	import Member from './member.svelte';

	import type { Attendant } from '$lib/attendant';
	import type { AttendantID, TeamID } from '$lib/types';

	let {
		seats,
		ti,
		atts,
		si
	}: {
		seats: ({ att: Attendant; ai: AttendantID }[] | undefined)[];
		ti: TeamID;
		atts: { att: Attendant; ai: AttendantID }[];
		si: number;
	} = $props();

	let Game = getTeamGameContext();
	let DnD = getDnDContext();
	const QuestionConsole = getQuestionConsoleContext();

	let rowStart = $derived(
		seats.slice(0, si).reduce((sum, seatAtts) => sum + (seatAtts?.length ?? 0), 1)
	);
	let batsuCount = $derived(
		atts.reduce((sum, { ai }) => sum + Game.currentState.attendants[ai].batsuCount, 0)
	);
	let seatTotal = $derived(
		atts.reduce(
			(sum, { ai }) => sum + Game.currentState.attendants[ai].score,
			Game.currentState.defaultRule.mode === 'aql'
				? 1
				: Game.currentState.defaultRule.mode === 'product'
					? (Game.currentState.defaultRule.multiplyMinimum as number)
					: 0
		)
	);
</script>

{#if !atts.every(({ ai }) => Game.currentState.attendants[ai].life === 'removed')}
	<div
		class="grid-wrapper"
		class:group-by-seat={(Game.currentState.defaultRule.mode === 'aql' ||
			Game.currentState.defaultRule.mode === 'product') &&
			!QuestionConsole.showTotalStats}
	>
		<div
			class="seat-id"
			style:grid-row={`${rowStart} / span ${atts.length}`}
			style:display={atts.length > 0 &&
			!QuestionConsole.showTotalStats &&
			(Game.currentState.defaultRule.mode === 'aql' ||
				Game.currentState.defaultRule.mode === 'product')
				? ''
				: 'none'}
			class:is-drop-target={DnD.dropTarget?.ti === ti && DnD.dropTarget.si === si}
		>
			{si + 1}<small>枠</small>
		</div>

		<div
			class="seat-total"
			style:grid-row={`${rowStart} / span ${atts.length}`}
			style:display={atts.length > 0 &&
			!QuestionConsole.showTotalStats &&
			(Game.currentState.defaultRule.mode === 'aql' ||
				Game.currentState.defaultRule.mode === 'product')
				? ''
				: 'none'}
		>
			<div {@attach tooltip('枠の総得点')}>
				{#key seatTotal}
					<span in:fade>
						{seatTotal}
					</span>
				{/key}
			</div>
			<div
				class="batsu-count"
				style:display={Game.currentState.defaultRule.mode === 'aql' ? '' : 'none'}
			>
				{'×'.repeat(batsuCount)}
			</div>
		</div>

		{#each atts.filter(({ ai }) => Game.currentState.attendants[ai]?.life !== 'removed') as { ai }, mi (mi)}
			<Member {ti} {si} {ai} {mi} {rowStart} {batsuCount} />
		{/each}
	</div>
{/if}

<style>
	.grid-wrapper {
		display: contents;
		width: 100%;
		min-width: 0;

		&.group-by-seat {
			:global {
				& .member:not(:nth-child(3)):not(:last-child) {
					border-top-right-radius: 0;
					border-bottom-right-radius: 0;
					.score {
						border-top-right-radius: 0;
						border-bottom-right-radius: 0;
					}
				}

				& .member:nth-child(3):not(:last-child) {
					border-bottom-right-radius: 0;
					.score {
						border-bottom-right-radius: 0;
					}
				}

				& .member:last-child:not(:nth-child(3)) {
					border-top-right-radius: 0;
					.score {
						border-top-right-radius: 0;
					}
				}
			}
		}
	}

	.seat-id {
		&.is-drop-target {
			color: #000;
			background-color: yellow;
			box-shadow: 0 0 10px #f008;
		}
	}

	.seat-total {
		position: relative;
		display: flex;
		flex-direction: column;
		grid-column: -2 / -1;
		gap: 0;
		align-items: center;
		justify-content: center;
		padding-right: 0.5em;
		font-weight: bold;
		line-height: 0.8;

		&:before {
			position: absolute;
			top: 0;
			left: -1.75em;
			width: 2em;
			height: 100%;
			content: '';
			border-left: 5px solid #fff;
			border-radius: 0.75em;
			rotate: 180deg;
		}

		.batsu-count {
			font-size: 0.8em;
			color: #f55;
		}
	}

	:global([data-theme='high-contrast']) {
		.seat-id {
			color: white;
			background: black;
			border: 1px solid white;
		}

		.seat-id.is-drop-target {
			color: black;
			background: yellow;
		}

		.seat-total {
			&::before {
				border-color: black;
			}
		}
	}
</style>
