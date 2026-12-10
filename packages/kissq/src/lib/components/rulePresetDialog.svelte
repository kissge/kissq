<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	import { Rule, type RulePOJO } from '$lib/rule';
	import { tooltipInDialog as tooltip } from '$lib/tooltip.svelte';

	let {
		apply,
		battleMode,
		rulesObject,
		close,
		isValid
	}: {
		apply: (rules: Rule[], resetGroups: 'reset' | 'keep') => void;
		battleMode: 'single' | 'team';
		rulesObject: Rule[];
		close: () => void;
		isValid: boolean;
	} = $props();

	interface Preset<R> {
		name: string;
		rules: R[];
		battleMode: 'single' | 'team';
	}

	let show = $state(false);

	let presets = $state<Preset<Rule>[]>([]);

	const prePresetsSingle: Preset<Rule>[] = (
		[
			{
				name: 'ザー',
				rules: [
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 2,
						lose: 3,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: true,
						isRemoved: false
					},
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 3,
						lose: 2,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: true,
						isRemoved: false
					},
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 4,
						lose: 2,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: true,
						isRemoved: false
					},
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 5,
						lose: 1,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: true,
						isRemoved: false
					}
				],
				battleMode: 'single'
			},
			{
				name: 'ハンデ戦',
				rules: [
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 5,
						lose: null,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 1,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: false,
						isRemoved: false
					},
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 5,
						lose: null,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 3,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: false,
						isRemoved: false
					},
					{
						mode: 'marubatsu',
						chance: 'endless',
						win: 5,
						lose: null,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 1,
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 5,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: false,
						isRemoved: false
					}
				],
				battleMode: 'single'
			}
		] as const satisfies Preset<RulePOJO>[]
	).map((preset) => ({ ...preset, rules: preset.rules.map((rule) => Rule.from(rule)) }));
	const prePresetsTeam: Preset<Rule>[] = (
		[
			{
				name: '戦国合戦',
				rules: [
					{
						mode: 'product',
						chance: 'endless',
						win: 200,
						lose: 3,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 'updown',
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: false,
						isRemoved: false
					},
					{
						mode: 'product',
						chance: 'endless',
						win: 200,
						lose: 5,
						questionLimit: null,
						attendantLimit: null,
						maru: 1,
						batsu: 'updown',
						transit: false,
						yasuPerMaru: null,
						yasuMode: 'constant',
						yasuPerBatsu: 0,
						roulette: null,
						bulkAdjustment: null,
						multiplyMinimum: 0,
						attendantLimitOverall: null,
						combo: null,
						autoUpgrade: false,
						isRemoved: false
					}
				],
				battleMode: 'team'
			}
		] as const satisfies Preset<RulePOJO>[]
	).map((preset) => ({ ...preset, rules: preset.rules.map((rule) => Rule.from(rule)) }));

	function _apply(rules: Rule[]) {
		apply(
			rules,
			rules.length === 1 ||
				confirm(
					'全プレイヤーをAグループにリセットする場合はOKを、今のグループを可能な限り維持する場合はキャンセルを押してください。'
				)
				? 'reset'
				: 'keep'
		);
		show = false;
		close();
	}

	onMount(() => {
		presets = JSON.parse(localStorage.getItem('rulePresets') || '[]').map(
			({ name, rules, battleMode }: Preset<RulePOJO>) => ({
				name,
				rules: rules.map((rule) => Rule.from(rule)),
				battleMode
			})
		);
	});
</script>

<button
	{@attach tooltip('この機能を利用するにはアンロックが必要です。')}
	onclick={async () => {
		if (await isUnlocked()) {
			show = !show;
		}
	}}
>
	プリセット🔒
</button>

<button
	class="backdrop"
	style:opacity={show ? 1 : 0}
	style:display={show ? 'block' : 'none'}
	onclick={() => (show = false)}
	aria-label="backdrop"
></button>

<div class="dialog" style:opacity={show ? 1 : 0} style:display={show ? 'block' : 'none'}>
	<div class="presets">
		<ul>
			{#each battleMode === 'single' ? prePresetsSingle : prePresetsTeam as { name, rules }, pi (name + pi)}
				<li>
					<div>
						<strong>{name}</strong>
						（{Rule.getActiveRulesText(
							rules.map((rule, i) => ({ rule, i })),
							battleMode
						)}）
						<div class="spacer"></div>
						<button onclick={() => _apply(rules)}>適用</button>
					</div>
				</li>
			{/each}
			{#each presets
				.map((preset, pi) => ({ preset, pi }))
				.filter(({ preset }) => preset.battleMode === battleMode)
				.toSorted( (a, b) => a.preset.name.localeCompare(b.preset.name) ) as { preset: { name, rules }, pi } (pi)}
				<li transition:fade>
					<div>
						<strong>{name}</strong>
						（{Rule.getActiveRulesText(
							rules.map((rule, i) => ({ rule, i })),
							battleMode
						)}）
						<div class="spacer"></div>
						<button onclick={() => _apply(rules)}>適用</button>
						<button
							onclick={() => {
								presets = presets.filter((_, i) => i !== pi);
								localStorage.setItem('rulePresets', JSON.stringify(presets));
							}}
						>
							削除
						</button>
					</div>
				</li>
			{/each}
		</ul>
	</div>

	<div class="buttons">
		<button
			onclick={() => {
				const name = prompt('プリセット名を入力してください。');
				if (!name) {
					return;
				}
				setTimeout(() => {
					presets = [...presets, { name, rules: rulesObject, battleMode }];
					localStorage.setItem('rulePresets', JSON.stringify(presets));
				}, 100);
			}}
			disabled={!isValid}
		>
			今編集中のルールをプリセットに追加
		</button>
		<div class="spacer"></div>
		<button onclick={() => (show = false)}>閉じる</button>
	</div>
</div>

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		cursor: default;
		background: #0008;

		&:active,
		&:focus {
			border: none;
			box-shadow: none;
		}
	}

	.dialog {
		position: fixed;
		top: 50%;
		left: 50%;
		width: min(90%, 900px);
		max-height: min(80dvh, 800px);
		padding: 1em;
		padding-top: 0;
		margin-bottom: 0.25em;
		overflow-y: auto;
		background-color: white;
		border: 3px solid #000;
		border-radius: 0.5em;
		box-shadow:
			0 0 1em #0005,
			0 0 1em #0002;
		transform: translate(-50%, -50%);
	}

	li {
		& > div {
			display: flex;
			gap: 0.25em;
		}

		&:hover {
			background-color: #eee;
		}

		strong {
			min-width: 6em;
			word-break: break-all;
		}

		button {
			height: 2em;
			word-break: keep-all;
		}
	}

	.buttons {
		display: flex;
		gap: 0.5em;
		justify-content: end;
		margin-top: 1em;
	}

	.spacer {
		flex: 1 0 0;
	}
</style>
