<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';

	import { getGameContext } from '$lib/gameContext';
	import { getLayoutContext } from '$lib/layout.svelte';
	import { getQuestionConsoleContext } from '$lib/questionConsole.svelte';
	import { tooltip } from '$lib/tooltip.svelte';
	import { getWasedashikiContext } from '$lib/wasedashiki.svelte';

	import ChanceIndicator from './chanceIndicator.svelte';
	import CounterPopover from './counterPopover.svelte';
	import LimitIndicator from './limitIndicator.svelte';
	import RuleDetailsDialog from './ruleDetailsDialog.svelte';

	import type { StoredState } from '$lib/attendant';

	let {
		battleMode,
		editRule
	}: {
		battleMode: 'single' | 'team';
		editRule: () => void;
	} = $props();

	let Game = getGameContext();
	let Layout = getLayoutContext();
	let Wasedashiki = getWasedashikiContext();
	const QuestionConsole = getQuestionConsoleContext();

	let unlocked = $state(false);

	let showPopover = $state(false);

	let ruleDetailsDialog: ReturnType<typeof RuleDetailsDialog>;

	let hideQuestionCount = $derived(
		Game.currentState.defaultRule.mode === 'aql' && !Game.currentState.ifFinished
	);
	let chance = $derived(Game.wasedashikiMode || Game.rules[0].chance);

	const search = typeof location !== 'undefined' ? location.search : '';
	let hash = $derived(
		Game.attendants.some(({ name }) => name) || Object.keys(Wasedashiki.buttonMapping).length > 0
			? encodeURIComponent(
					JSON.stringify({
						attendants: Game.latestAttendants,
						buttonMapping: Wasedashiki.buttonMapping,
						totalQuestionCount: Game.totalQuestionCount,
						teams: Game.teams
					} satisfies StoredState)
				)
			: ''
	);

	function calcSize() {
		const header = document.getElementById('global-header')!;
		header.classList.add('calculating');

		const space = [...document.querySelectorAll('#global-header .spacer')].reduce(
			(sum, el) => sum + el.clientWidth,
			0
		);

		const ruleSpan = document.getElementById('rule')!;
		ruleSpan.style.maxWidth = `${space}px`;
		header.classList.remove('calculating');

		const ruleInnerSpan = document.querySelector<HTMLDivElement>('.rule-inner')!;
		const scroller = document.querySelector<HTMLDivElement>('.scroller')!;
		if (ruleSpan.clientWidth < ruleInnerSpan.clientWidth) {
			scroller.classList.add('truncated');
		} else {
			scroller.classList.remove('truncated');
		}

		scroller.style.animationDuration = `${Math.max(9, (ruleInnerSpan.clientWidth / ruleSpan.clientWidth) * 8)}s`;
	}

	onMount(async () => {
		unlocked = await isUnlocked();
		calcSize();
	});

	$effect(() => {
		void [Game.activeRulesText, Game.currentState.defaultRule.questionLimit];
		calcSize();
	});
</script>

<svelte:window onresize={calcSize} />

<header id="global-header" bind:clientHeight={Layout.headerClientHeight}>
	{#if QuestionConsole.showTotalStats}
		<div>
			通算{Game.totalQuestionCount + Game.currentState.questionCount - 1}問
		</div>
	{:else}
		<div>
			{#key Game.currentState.questionCount}
				<div
					in:fly={unlocked ? { x: -100 } : { x: 100 }}
					onmouseenter={() => (showPopover = true)}
					onmouseleave={() => (showPopover = false)}
					role="contentinfo"
				>
					<span class="shrink-when-narrow">Next:</span>
					Q{hideQuestionCount ? '???' : Game.currentState.questionCount}
					{#if Game.currentState.defaultRule.questionLimit !== null}
						<small>
							/ <small>{Game.currentState.defaultRule.questionLimit}</small>
						</small>
					{/if}
				</div>
			{/key}
		</div>
	{/if}
	<div class="spacer"></div>
	<h1>
		<span
			contenteditable
			class="editable-title"
			bind:textContent={Game.gameTitle}
			{@attach tooltip('クリックでゲームのタイトルを設定')}
		></span>
		{#if Game.isConventionAssistActive}
			<span class="subtitle slightly-left">大会アシスト</span>
		{:else if battleMode === 'single'}
			<a
				data-sveltekit-reload
				href="./teams{search}#{hash}"
				class="subtitle"
				onclick={() => Game.clearHistory(Wasedashiki)}
				{@attach tooltip('団体戦に切り替えます')}
			>
				個人戦 ▾
			</a>
		{:else}
			<a
				data-sveltekit-reload
				href="./{search}#{hash}"
				class="subtitle"
				onclick={() => Game.clearHistory(Wasedashiki)}
				{@attach tooltip('個人戦に切り替えます')}
			>
				団体戦 <small>β</small> ▾
			</a>
		{/if}
		<a
			id="help-btn"
			href="https://github.com/kissge/kissq/wiki"
			target="help"
			{@attach tooltip(
				'はじめにお読みくださいってずっと書いてあるんです！！！！！！！！！！！！！！！！！！！！'
			)}
		>
			？
		</a>
	</h1>
	<div class="spacer"></div>
	<div class="rule-wrapper">
		<span id="rule">
			<span class="scroller">
				{#each [0, 1], i (i)}
					<a
						href="."
						class="rule-inner"
						onclick={(event) => {
							event.preventDefault();
							ruleDetailsDialog.open();
						}}
						{@attach tooltip('ルールの詳細を表示します。')}
					>
						<span class="shrink-when-narrow">Rule:</span>
						{Game.activeRulesText}
					</a>
				{/each}
			</span>
		</span>

		{#if Game.currentState.defaultRule.attendantLimitOverall !== null}
			<LimitIndicator
				limit={Game.currentState.defaultRule.attendantLimitOverall -
					Game.currentState.attendants.filter(({ life }) => life === 'won').length}
				type="rest"
			/>
		{/if}

		<ChanceIndicator {chance} />
		<button
			id="edit-rule-btn"
			onclick={editRule}
			{@attach tooltip('ルールとルールグループを編集します。')}
		>
			編<span class="hide-when-narrow">集</span>
		</button>
	</div>
</header>

<CounterPopover show={showPopover} />

<RuleDetailsDialog bind:this={ruleDetailsDialog} />

<style>
	header {
		z-index: 9999;
		box-sizing: border-box;
		display: flex;
		gap: 0.5em;
		justify-content: space-between;
		width: 100dvw;
		anchor-name: --global-header;
		font-size: 1em;
		font-weight: bold;
		user-select: none;
		background: #eee;

		h1 {
			all: unset;
		}

		.editable-title {
			position: relative;
			top: -0.3em;
			padding-right: 3px;
			anchor-name: --title;

			&:before {
				content: 'kissQ: ';
			}
			&:empty:not(:focus):before {
				content: 'kissQ';
			}
			&:empty:focus:after {
				font-weight: lighter;
				content: '';
				border-right: 1px solid #000;
				animation: blink 1s infinite;
			}
		}
	}

	h1 {
		.subtitle {
			position: absolute;
			top: calc(anchor(bottom) - 0.5em);
			left: anchor(left);
			z-index: 9999;
			position-anchor: --title;
			font-size: 0.6em;

			&:is(a) {
				color: blue;
			}

			&.slightly-left {
				left: calc(anchor(left) - 1.5em);
			}
		}

		a:not(:focus, :hover) {
			color: inherit;
			text-decoration: none;
		}

		#help-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 1.2em;
			height: 1.2em;
			font-size: 0.8em;
			color: #fff;
			background: #333;
			border-radius: 1em;

			&:hover {
				text-decoration: none;
				animation: spin 0.5s linear infinite;
			}
		}
	}

	@keyframes spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}

	.spacer {
		display: none;
		flex: 1 1 0;
	}

	.rule-wrapper {
		display: flex;
		gap: 0.25em;
		align-items: flex-end;
	}

	#rule {
		display: inline-block;
		overflow: hidden;
		text-overflow: ellipsis;
		text-align: right;
		white-space: nowrap;
		translate: 0 -0.15em;
	}

	.scroller {
		display: inline-block;

		:global(&:not(.truncated) .rule-inner:last-child) {
			display: none;
		}

		&:hover .rule-inner {
			color: blue;
			text-decoration: underline;
		}
	}

	.rule-inner {
		display: inline-block;
		margin-left: 1em;
		color: inherit;
		text-decoration: none;
	}

	:global(.scroller.truncated) {
		animation: scroll 7s linear infinite;
	}

	:global(.calculating) {
		#rule {
			display: none;
		}

		.rule-inner + .rule-inner {
			display: none;
		}

		.spacer {
			display: block;
		}
	}

	@keyframes blink {
		to {
			opacity: 0;
		}
	}

	@keyframes scroll {
		0% {
			transform: translateX(0%);
		}
		100% {
			transform: translateX(-50%);
		}
	}

	@media (max-width: 799px) {
		.shrink-when-narrow {
			font-size: 0.6em;
		}

		.hide-when-narrow {
			display: none;
		}

		#help-btn {
			font-size: 0.4em;
			font-weight: bold;
		}
	}

	@media (max-width: 599px) {
		/* (mainly) for Smartphone */
		header {
			font-size: 0.5em;
		}
	}

	:global([data-theme='high-contrast']) {
		header {
			color: black;
			outline: 3px solid black;
			background-color: white;
		}
	}
</style>
