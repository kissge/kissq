<script lang="ts">
	import { fade, fly } from 'svelte/transition';

	import { Rule, type Penalty } from '$lib/rule';
	import { tooltipInDialog as tooltip } from '$lib/tooltip.svelte';
	import { getGroupSymbol, NotAvailable } from '$lib/utils';
	import { getWasedashikiContext } from '$lib/wasedashiki.svelte';

	import RulePresetDialog from './rulePresetDialog.svelte';

	import type { DataOnly } from '$lib/types';

	const Wasedashiki = (() => {
		try {
			return getWasedashikiContext();
		} catch {
			return undefined;
		}
	})();

	let {
		apply
	}: {
		apply: (rules: Rule[], resetGroups: 'reset' | 'keep') => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let resolve: (result: Awaited<ReturnType<typeof open>>) => void;
	export function open(rules_: DataOnly<Rule>[]): Promise<Rule[] | null> {
		rules = rules_.map(
			({
				lose,
				questionLimit,
				attendantLimit,
				maru,
				batsu,
				yasuPerMaru,
				roulette,
				bulkAdjustment,
				attendantLimitOverall,
				combo,
				...rule
			}) => {
				return {
					...rule,
					isLoseNull: lose === null,
					lose: lose ?? (rule.mode === 'score' ? -5 : 3),
					isQuestionLimitNull: questionLimit === null,
					questionLimit: questionLimit ?? 30,
					isAttendantLimitNull: attendantLimit === null,
					attendantLimit: attendantLimit ?? 1,
					maruMode: typeof maru === 'number' ? 'number' : maru,
					maru: typeof maru === 'number' ? maru : 1,
					batsuMode: typeof batsu === 'number' ? 'number' : batsu,
					batsu: typeof batsu === 'number' ? batsu : 0,
					yasuPerMaruMode:
						yasuPerMaru === null
							? null
							: 'mode' in yasuPerMaru
								? yasuPerMaru.mode
								: typeof yasuPerMaru.yasu === 'number'
									? 'number'
									: yasuPerMaru.yasu,
					yasuPerMaruMaru: yasuPerMaru && 'maru' in yasuPerMaru ? yasuPerMaru.maru : 5,
					yasuPerMaruYasu:
						yasuPerMaru && 'yasu' in yasuPerMaru && typeof yasuPerMaru.yasu === 'number'
							? yasuPerMaru.yasu
							: 5,
					yasuPerMaruDict:
						yasuPerMaru && 'dict' in yasuPerMaru
							? Object.entries(yasuPerMaru.dict)
									.map(([maru, yasu]) => ({
										maru: Number(maru),
										yasu,
										uid: Math.random()
									}))
									.toSorted((a, b) => a.maru - b.maru)
							: [],
					isBulkAdjustmentNull: bulkAdjustment === null,
					bulkAdjustment: bulkAdjustment ?? [2, -2, 1],
					isAttendantLimitOverallNull: attendantLimitOverall === null,
					attendantLimitOverall: attendantLimitOverall ?? 1,
					combo: combo ?? null,
					rouletteName: roulette?.name ?? null
				};
			}
		);
		activeTab = rules.findIndex((r) => !r.isRemoved);

		dialog.showModal();
		dialog.scrollTop = 0;

		return new Promise((r) => {
			resolve = r;
		});
	}

	/** クローンを容易にするため、オブジェクトプロパティを使わない */
	interface EditingRule extends Omit<
		Rule,
		| 'lose'
		| 'questionLimit'
		| 'attendantLimit'
		| 'maru'
		| 'batsu'
		| 'yasuPerMaru'
		| 'roulette'
		| 'bulkAdjustment'
		| 'attendantLimitOverall'
		| 'sanitize'
		| 'max'
		| 'battleMode'
		| 'toDetailsStrings'
		| 'toSharedStrings'
	> {
		isLoseNull: boolean;
		lose: NonNullable<Rule['lose']>;
		isQuestionLimitNull: boolean;
		questionLimit: NonNullable<Rule['questionLimit']>;
		isAttendantLimitNull: boolean;
		attendantLimit: NonNullable<Rule['attendantLimit']>;
		maruMode: (Rule['maru'] & string) | 'number';
		maru: number;
		batsuMode: (Rule['batsu'] & string) | 'number';
		batsu: number;
		yasuPerMaruMode: 'maru' | 'number' | 'custom' | null;
		yasuPerMaruMaru: number;
		yasuPerMaruYasu: number;
		yasuPerMaruDict: { maru: number; yasu: number; uid: number }[];
		rouletteName: NonNullable<Rule['roulette']>['name'] | null;
		isBulkAdjustmentNull: boolean;
		bulkAdjustment: NonNullable<Rule['bulkAdjustment']>;
		isAttendantLimitOverallNull: boolean;
		attendantLimitOverall: NonNullable<Rule['attendantLimitOverall']>;
	}

	const roulettePresets: Record<string, Penalty[]> = {
		重い: [
			{ type: 'zero' },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 2 },
			{ type: 'yasu', count: 2 },
			{ type: 'yasu', count: 3 },
			{ type: 'yasu', count: 6 }
		],
		ふつう: [
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 2 },
			{ type: 'yasu', count: 3 }
		],
		軽い: [
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 1 },
			{ type: 'yasu', count: 2 }
		]
	};

	let rules = $state<EditingRule[]>([]);
	let activeTab = $state(0);
	let activeRule = $derived(rules[activeTab]);
	let activeRules = $derived(rules.flatMap((rule, i) => (rule.isRemoved ? [] : { rule, i })));

	let rulesObject = $derived(
		rules.map((rule) =>
			Rule.from({
				mode: rule.mode,
				chance: rules[0].chance,
				win: rule.win,
				lose: rule.isLoseNull ? null : rule.lose,
				questionLimit: rules[0].isQuestionLimitNull ? null : rules[0].questionLimit,
				attendantLimit: rule.isAttendantLimitNull ? null : rule.attendantLimit,
				maru: rule.maruMode === 'number' ? rule.maru : rule.maruMode,
				batsu: rule.batsuMode === 'number' ? rule.batsu : rule.batsuMode,
				transit: rule.transit,
				yasuPerMaru:
					rule.yasuPerMaruMode === null
						? null
						: rule.yasuPerMaruMode === 'custom'
							? {
									mode: 'custom',
									dict: Object.fromEntries(
										rule.yasuPerMaruDict
											.map(({ maru, yasu }) => [maru, yasu])
											.toSorted(([a], [b]) => a - b)
									)
								}
							: {
									maru: rule.yasuPerMaruMaru,
									yasu:
										rule.yasuPerMaruMode === 'number' ? rule.yasuPerMaruYasu : rule.yasuPerMaruMode
								},
				yasuMode: rule.yasuMode,
				yasuPerBatsu: rule.yasuPerBatsu,
				roulette:
					rule.rouletteName === null
						? null
						: { name: rule.rouletteName, choices: roulettePresets[rule.rouletteName] },
				bulkAdjustment: rule.isBulkAdjustmentNull ? null : rule.bulkAdjustment,
				multiplyMinimum: rule.multiplyMinimum,
				attendantLimitOverall: rules[0].isAttendantLimitOverallNull
					? null
					: rules[0].attendantLimitOverall,
				combo: rule.combo,
				autoUpgrade: rule.autoUpgrade,
				isRemoved: rule.isRemoved
			})
		)
	);

	let chanceLocked = $derived(Wasedashiki?.serialPort != null);

	let isValid = $derived(
		rules.every(
			({
				mode,
				lose,
				isQuestionLimitNull,
				questionLimit,
				isAttendantLimitNull,
				attendantLimit,
				isLoseNull,
				batsuMode,
				yasuPerMaruMode,
				yasuPerMaruMaru,
				yasuPerMaruYasu,
				yasuPerMaruDict,
				yasuMode,
				yasuPerBatsu,
				isBulkAdjustmentNull,
				bulkAdjustment,
				rouletteName
			}) =>
				(mode === 'survival' ? lose > 0 && !isLoseNull : true) &&
				(mode !== 'score' && mode !== 'survival' ? batsuMode !== 'batsu' : true) &&
				(isQuestionLimitNull ? true : Number.isInteger(questionLimit) && questionLimit > 0) &&
				(isAttendantLimitNull ? true : Number.isInteger(attendantLimit) && attendantLimit > 0) &&
				(yasuPerMaruMode === null
					? true
					: yasuPerMaruMode === 'custom'
						? yasuPerMaruDict.length > 0 &&
							yasuPerMaruDict.every(
								({ maru, yasu }) =>
									Number.isInteger(maru) && maru > 0 && Number.isInteger(yasu) && yasu > 0
							)
						: Number.isInteger(yasuPerMaruMaru) &&
							yasuPerMaruMaru > 0 &&
							(yasuPerMaruMode === 'number'
								? Number.isInteger(yasuPerMaruYasu) && yasuPerMaruYasu > 0
								: true)) &&
				Number.isInteger(yasuPerBatsu) &&
				(yasuMode === 'constant'
					? yasuPerBatsu >= 0
					: yasuMode === 'roulette'
						? rouletteName
						: yasuPerBatsu > 0) &&
				(isBulkAdjustmentNull ? true : mode === 'score' && bulkAdjustment.length > 0)
		)
	);

	let comboUnits = $derived.by(() => {
		switch (activeRule.mode) {
			case 'score':
			case 'MbyN':
			case 'survival':
				return '点' as const;

			case 'marubatsu':
				return '〇' as const;

			case 'aql':
			case 'product':
			case 'sum':
				NotAvailable();

			default:
				NotAvailable(activeRule.mode satisfies never);
		}
	});

	function usePreset(preset: EditingRule) {
		// 早稲田式連携中
		if (chanceLocked) {
			preset.chance = rules[0].chance;
		}

		rules[activeTab] = preset;

		// 基本ルールの設定を変更した場合、全てのルールに反映させる
		for (const rule of rules) {
			rule.chance = preset.chance;
			rule.questionLimit = preset.questionLimit;
			rule.isQuestionLimitNull = preset.isQuestionLimitNull;
			rule.attendantLimitOverall = preset.attendantLimitOverall;
			rule.isAttendantLimitOverallNull = preset.isAttendantLimitOverallNull;
		}
	}

	function save() {
		if (!isValid) return;

		dialog.close();
		resolve(rulesObject);
	}

	function debugInfo() {
		let debugString = '';
		for (const rule of rules) {
			debugString += 'Rule: ' + JSON.stringify(rule, null, 2) + '\n';
			debugString += `
				(mode === 'survival' ? lose > 0 && !isLoseNull : true)
					${rule.mode === 'survival'} ? ${rule.lose} > 0 && !${rule.isLoseNull} : true

				(mode !== 'score' && mode !== 'survival' ? batsuMode !== 'batsu' : true)
					${rule.mode !== 'score'} && ${rule.mode !== 'survival'} ? ${rule.batsuMode} !== 'batsu' : true

				(isQuestionLimitNull ? true : Number.isInteger(questionLimit) && questionLimit > 0)
					${rule.isQuestionLimitNull} ? true : ${Number.isInteger(rule.questionLimit)} && ${rule.questionLimit} > 0

				(isAttendantLimitNull ? true : Number.isInteger(attendantLimit) && attendantLimit > 0)
					${rule.isAttendantLimitNull} ? true : ${Number.isInteger(rule.attendantLimit)} && ${rule.attendantLimit} > 0

				(yasuPerMaruMode === null
					? true
					: yasuPerMaruMode === 'custom'
						? yasuPerMaruDict.length > 0 &&
							yasuPerMaruDict.every(
								({ maru, yasu }) =>
									Number.isInteger(maru) && maru > 0 && Number.isInteger(yasu) && yasu > 0
							)
						: Number.isInteger(yasuPerMaruMaru) &&
							yasuPerMaruMaru > 0 &&
							(yasuPerMaruMode === 'number'
								? Number.isInteger(yasuPerMaruYasu) && yasuPerMaruYasu > 0
								: true)
					(${rule.yasuPerMaruMode} === null
						? true
						: ${rule.yasuPerMaruMode} === 'custom'
							? ${rule.yasuPerMaruDict.length} > 0 &&
								${rule.yasuPerMaruDict.every(
									({ maru, yasu }) =>
										Number.isInteger(maru) && maru > 0 && Number.isInteger(yasu) && yasu > 0
								)}
							: ${Number.isInteger(rule.yasuPerMaruMaru)} &&
							${rule.yasuPerMaruMaru} > 0 &&
							(${rule.yasuPerMaruMode} === 'number'
								? ${Number.isInteger(rule.yasuPerMaruYasu)} && ${rule.yasuPerMaruYasu} > 0
								: true))

				Number.isInteger(yasuPerBatsu)
					${Number.isInteger(rule.yasuPerBatsu)}

				(yasuMode === 'constant'
					? yasuPerBatsu >= 0
					: yasuMode === 'roulette'
						? rouletteName
						: yasuPerBatsu > 0)
					(${rule.yasuMode} === 'constant'
						? ${rule.yasuPerBatsu} >= 0
						: ${rule.yasuMode} === 'roulette'
							? ${rule.rouletteName}
							: ${rule.yasuPerBatsu} > 0)

				(isBulkAdjustmentNull ? true : mode === 'score' && bulkAdjustment.length > 0)
					(${rule.isBulkAdjustmentNull} ? true : ${rule.mode} === 'score' && ${rule.bulkAdjustment.length} > 0
		)
					--------------------------------------------------
			`;
		}

		const win = window.open('about:blank', '_blank');
		win?.document.write(`<pre>${debugString}</pre>`);
	}
</script>

<dialog bind:this={dialog}>
	{#if rules.length > 0}
		<div class="tabbar">
			<div class="tab button" inert></div>
			<button
				class={['tab', { active: -1 === activeTab }]}
				disabled={-1 === activeTab}
				onclick={() => (activeTab = -1)}
				{@attach tooltip('全員に適用される基本的なルールを設定します。')}
			>
				基本
			</button>
			{#each activeRules as { i } (i)}
				<button
					class={['tab', { active: i === activeTab }]}
					disabled={i === activeTab}
					onclick={() => (activeTab = i)}
					{@attach tooltip(
						activeRules.length === 1
							? '全員に適用されるルールを編集します。'
							: `${getGroupSymbol(i)}グループのプレイヤーに適用されるルールを編集します。`
					)}
				>
					{activeRules.length === 1 ? '全員' : getGroupSymbol(i)}
				</button>
			{/each}
			<button
				class="tab button"
				onclick={() => {
					rules.push(JSON.parse(JSON.stringify(activeRules.at(-1)!.rule)));
					activeTab = activeRules.at(-1)!.i;
				}}
				{@attach tooltip('ルールグループを追加します。')}
			>
				+
			</button>
		</div>

		{#if activeRules.length > 1 && activeTab !== -1}
			<div>
				<button
					class="remove"
					onclick={() => {
						activeRule.isRemoved = true;
						let newTab = activeTab;
						do {
							newTab = (newTab - 1 + rules.length) % rules.length;
						} while (rules[newTab].isRemoved);
						activeTab = newTab;
					}}
					{@attach tooltip('削除したグループにいたプレイヤーは自動で別のグループに移動します。')}
				>
					{getGroupSymbol(activeTab)}グループを削除
				</button>
			</div>
		{/if}

		{#if activeTab === -1}
			<div class="table">
				<div>押せる人数</div>
				<div>
					<label {@attach tooltip('〇、スルーのほか×を押しても問題カウントが直ちに進みます。')}>
						<input
							type="radio"
							bind:group={rules[0].chance}
							value="single"
							disabled={chanceLocked}
						/>
						シングルチャンス
					</label>
					<label
						{@attach tooltip(
							'〇、スルーを押したときは問題カウントが進みますが、×を押しても問題カウントが進みません。'
						)}
					>
						<input
							type="radio"
							bind:group={rules[0].chance}
							value="endless"
							disabled={chanceLocked}
						/>
						エンドレスチャンス
					</label>
					<div class="hint">※ 早稲田式連携中は、早稲田式早押しボタンの設定の方が優先されます。</div>
				</div>

				<div {@attach tooltip('この問題数終わったら終了となります。')}>限定問題数</div>
				<div>
					<label>
						<input type="radio" bind:group={rules[0].isQuestionLimitNull} value={false} />
						<input
							type="number"
							min="1"
							bind:value={rules[0].questionLimit}
							onfocus={() => (rules[0].isQuestionLimitNull = false)}
						/>
						問
					</label>
					<label>
						<input type="radio" bind:group={rules[0].isQuestionLimitNull} value={true} />
						無制限
					</label>
				</div>

				<div>勝ち抜け人数<br />（全体）</div>
				<div>
					<label>
						<input type="radio" bind:group={rules[0].isAttendantLimitOverallNull} value={false} />
						<input
							type="number"
							min="1"
							bind:value={rules[0].attendantLimitOverall}
							onfocus={() => (rules[0].isAttendantLimitOverallNull = false)}
						/>
						人
					</label>
					<label>
						<input type="radio" bind:group={rules[0].isAttendantLimitOverallNull} value={true} />
						無制限
					</label>
				</div>

				<div>進行</div>
				<div>
					<label>
						<input type="checkbox" bind:checked={rules[0].autoUpgrade} />
						勝ち抜けると次のゲームで自動的に上位グループに移動
					</label>
				</div>
			</div>
		{:else}
			<div class="table">
				<div style="margin: 1.3333em 0">定番</div>
				<div style="margin: 1.3333em 0" class="presets">
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'single',
								win: 7,
								isLoseNull: false,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						7〇3×<small>（シングルチャンス）</small>
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'endless',
								win: 5,
								isLoseNull: true,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 1,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						5〇1休
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'endless',
								win: 15,
								isLoseNull: true,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: 'number',
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 1,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						15〇1休、5〇ごとに5休
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'score',
								chance: 'endless',
								win: 5,
								isLoseNull: false,
								lose: -5,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: -1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						+5/-5 NY
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'MbyN',
								chance: 'endless',
								win: 10,
								isLoseNull: true,
								lose: 5,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						10 by 10
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'score',
								chance: 'endless',
								win: 10,
								isLoseNull: false,
								lose: -10,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: -1,
								batsuMode: 'batsu',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						10 Backstream
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'survival',
								chance: 'endless',
								win: 0,
								isLoseNull: false,
								lose: 30,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: -2,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						30アタサバ
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'endless',
								win: 4,
								isLoseNull: true,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'batsu',
								yasuPerBatsu: 1,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						Freeze 4
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'endless',
								win: 7,
								isLoseNull: true,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'maru',
								yasuPerBatsu: 1,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						Crescendo 7
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'endless',
								win: 7,
								isLoseNull: false,
								lose: 2,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'updown',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						7-Updown
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'score',
								chance: 'endless',
								win: 4,
								isLoseNull: true,
								lose: 3,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: -1,
								batsuMode: 'number',
								transit: true,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: null,
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						通過席
					</button>
					<button
						onclick={() => {
							usePreset({
								mode: 'marubatsu',
								chance: 'single',
								win: 5,
								isLoseNull: false,
								lose: 2,
								isQuestionLimitNull: true,
								questionLimit: 30,
								isAttendantLimitNull: true,
								attendantLimit: 1,
								maruMode: 'number',
								maru: 1,
								batsu: 1,
								batsuMode: 'number',
								transit: false,
								yasuPerMaruMode: null,
								yasuPerMaruMaru: 5,
								yasuPerMaruYasu: 5,
								yasuPerMaruDict: [],
								yasuMode: 'constant',
								yasuPerBatsu: 0,
								rouletteName: null,
								isBulkAdjustmentNull: true,
								bulkAdjustment: [2, -2, 1],
								multiplyMinimum: 0,
								isAttendantLimitOverallNull: true,
								attendantLimitOverall: 1,
								combo: '1212',
								autoUpgrade: false,
								isRemoved: false
							});
						}}
					>
						連答付き5〇2×<small>（シングルチャンス）</small>
					</button>
				</div>

				{#if activeRules.length > 1}
					<div transition:fly={{ y: 100 }}>勝ち抜け人数<br />（グループ内）</div>
					<div transition:fly={{ y: 100 }}>
						<label>
							<input type="radio" bind:group={activeRule.isAttendantLimitNull} value={false} />
							<input
								type="number"
								min="1"
								bind:value={activeRule.attendantLimit}
								onfocus={() => (activeRule.isAttendantLimitNull = false)}
							/>
							人
						</label>
						<label>
							<input type="radio" bind:group={activeRule.isAttendantLimitNull} value={true} />
							無制限
						</label>
					</div>
				{/if}

				<div>モード</div>
				<div>
					<label>
						<input
							type="radio"
							bind:group={activeRule.mode}
							value="score"
							onchange={() => {
								if (activeRule.lose > 0) {
									activeRule.lose = -5;
								}

								if (activeRule.batsu > 0) {
									activeRule.batsu = -1;
								}

								if (activeRule.yasuMode !== 'constant') {
									activeRule.yasuMode = 'constant';
								}

								if (activeRule.batsuMode === 'updown') {
									activeRule.batsuMode = 'number';
								}
							}}
						/>
						スコア
					</label>
					<label>
						<input
							type="radio"
							bind:group={activeRule.mode}
							value="marubatsu"
							onchange={() => {
								if (activeRule.lose <= 0) {
									activeRule.lose = 3;
								}

								if (activeRule.batsu < 0) {
									activeRule.batsu = 1;
								}

								if (activeRule.batsuMode === 'updown') {
									activeRule.batsuMode = 'number';
								}

								if (activeRule.transit) {
									activeRule.transit = false;
								}
							}}
						/>
						マルバツ
					</label>
					<label>
						<input
							type="radio"
							bind:group={activeRule.mode}
							value="MbyN"
							onchange={() => {
								if (activeRule.batsu < 0) {
									activeRule.batsu = 1;
								}

								if (activeRule.batsuMode !== 'number') {
									activeRule.batsuMode = 'number';
								}

								if (activeRule.transit) {
									activeRule.transit = false;
								}
							}}
						/>
						M by N
					</label>
					<label>
						<input
							type="radio"
							bind:group={activeRule.mode}
							value="survival"
							onchange={() => {
								if (activeRule.isLoseNull) {
									activeRule.isLoseNull = false;
									activeRule.lose = 30;
								}

								if (activeRule.lose < 0) {
									activeRule.lose = 30;
								}

								if (activeRule.batsu > 0) {
									activeRule.batsu = -1;
								}

								if (activeRule.batsuMode === 'updown') {
									activeRule.batsuMode = 'number';
								}

								if (activeRule.transit) {
									activeRule.transit = false;
								}
							}}
						/>
						アタックサバイバル
					</label>
				</div>

				{#if activeRule.mode === 'survival'}
					<div>初期スコア</div>
					<div>
						<input type="number" bind:value={activeRule.lose} min="1" /> pts
					</div>
				{:else}
					<div>勝利条件</div>
					<div>
						<input type="number" bind:value={activeRule.win} min="1" />
						{activeRule.mode === 'MbyN' ? '²' : ''}
						{activeRule.mode !== 'marubatsu' ? 'pts' : '○'} 以上
					</div>

					<div>失格条件</div>
					<div>
						<label
							{@attach tooltip(
								activeRule.mode === 'marubatsu' || activeRule.mode === 'MbyN'
									? '失格バツ数を正の数で入力'
									: '失格スコアを負の数で入力'
							)}
						>
							<input type="radio" bind:group={activeRule.isLoseNull} value={false} />
							<input
								type="number"
								bind:value={activeRule.lose}
								onfocus={() => (activeRule.isLoseNull = false)}
							/>
							{activeRule.mode === 'score' ? 'pts 以下' : '× 以上'}
						</label>
						<label>
							<input type="radio" bind:group={activeRule.isLoseNull} value={true} />失格なし
						</label>
					</div>
				{/if}

				<div>1問正解で</div>
				<div>
					<label>
						<input type="radio" bind:group={activeRule.maruMode} value="number" />
						{#if activeRule.mode === 'survival'}
							自分以外全員のスコアから
							<input type="number" bind:value={activeRule.maru} min="1" />
							pts 減らす
						{:else}
							<input type="number" bind:value={activeRule.maru} />
							{activeRule.mode === 'score' ? 'pts' : '○'} 獲得できる
						{/if}
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.maruMode} value="rank" />
						（現在の順位）{activeRule.mode === 'score' ? 'pts' : '○'} 獲得できる
					</label>

					<hr />

					<label>
						<input type="radio" bind:group={activeRule.yasuPerMaruMode} value="number" />
						<input
							type="number"
							bind:value={activeRule.yasuPerMaruMaru}
							onfocus={() => (activeRule.yasuPerMaruMode = 'number')}
							min="1"
						/>
						○ごとに
						<input
							type="number"
							bind:value={activeRule.yasuPerMaruYasu}
							onfocus={() => (activeRule.yasuPerMaruMode = 'number')}
							min="1"
						/> 問休み
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.yasuPerMaruMode} value="maru" />
						<input
							type="number"
							bind:value={activeRule.yasuPerMaruMaru}
							onfocus={() => (activeRule.yasuPerMaruMode = 'maru')}
							min="1"
						/>
						○ごとに（現在のマル数）問休み
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.yasuPerMaruMode} value="custom" />
						N○でM問休みを細かく設定する
					</label>
					{#if activeRule.yasuPerMaruMode === 'custom'}
						<div class="yasu-per-maru-custom" transition:fade>
							{#each activeRule.yasuPerMaruDict as item, i (item.uid)}
								{@const maruInvalid =
									item.maru <= 0 ||
									activeRule.yasuPerMaruDict.some((_, j) => j !== i && _.maru === item.maru)}
								<div transition:fade>
									<input
										type="number"
										min="1"
										class:invalid={maruInvalid}
										bind:value={item.maru}
									/>○で
									<input type="number" min="1" bind:value={item.yasu} />問休み
									{#if maruInvalid}
										<span
											{@attach tooltip('マル数は1以上の整数で、重複しないように設定してください')}
										>
											⚠️
										</span>
									{/if}
									<button
										class="remove-btn"
										onclick={() => {
											activeRule.yasuPerMaruDict.splice(i, 1);
										}}
									>
										×
									</button>
								</div>
							{/each}
							{#if activeRule.yasuPerMaruDict.length > 0}
								（以下ループ）
							{/if}
							<button
								onclick={() =>
									activeRule.yasuPerMaruDict.push({
										maru: (activeRule.yasuPerMaruDict.at(-1)?.maru || 0) + 1,
										yasu: activeRule.yasuPerMaruDict.at(-1)?.yasu || 1,
										uid: Math.random()
									})}
							>
								追加
							</button>
						</div>
					{:else}
						<br />
					{/if}
					<label>
						<input type="radio" bind:group={activeRule.yasuPerMaruMode} value={null} />
						なし
					</label>

					<hr />

					<label>
						<input type="radio" bind:group={activeRule.combo} value={null} />
						連答なし
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.combo} value="1212" />
						連答で1{comboUnits} → 2{comboUnits} → 1{comboUnits} → 2{comboUnits} → ……（abc）
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.combo} value="1222" />
						連答で1{comboUnits} → 2{comboUnits} → 2{comboUnits} → 2{comboUnits} → ……（旧abc）
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.combo} value="1234" />
						連答で1{comboUnits} → 2{comboUnits} → 3{comboUnits} → 4{comboUnits} → ……（Combo）
					</label>

					<hr />

					<label
						{@attach tooltip(
							'通過クイズ（通過席状態になってから誤答・他者が正解でスコアリセット）'
						)}
					>
						<input
							type="radio"
							bind:group={activeRule.transit}
							value={true}
							disabled={activeRule.mode !== 'score'}
						/>
						{activeRule.win - 1}
						ptsで通過席
					</label>
					<label>
						<input type="radio" bind:group={activeRule.transit} value={false} />
						なし
					</label>
				</div>

				<div>1問誤答で</div>
				<div>
					<label
						{@attach tooltip(
							activeRule.mode === 'score' || activeRule.mode === 'survival'
								? '失ってしまうスコアを負の数で入力'
								: '獲得してしまうバツ数を正の数で入力'
						)}
					>
						<input type="radio" bind:group={activeRule.batsuMode} value="number" />
						<input
							type="number"
							bind:value={activeRule.batsu}
							onfocus={() => (activeRule.batsuMode = 'number')}
						/>
						{activeRule.mode === 'score' || activeRule.mode === 'survival' ? 'pts' : '×'} 獲得してしまう
					</label>
					<br />
					<label>
						<input
							type="radio"
							bind:group={activeRule.batsuMode}
							value="batsu"
							disabled={!(activeRule.mode === 'score' || activeRule.mode === 'survival')}
						/>
						N回目の誤答で -N pts 獲得してしまう
					</label>
					<br />
					<label>
						<input
							type="radio"
							bind:group={activeRule.batsuMode}
							value="updown"
							disabled={activeRule.mode !== 'marubatsu'}
						/>
						マル数がゼロにリセットされてしまう
					</label>

					<hr />

					<label>
						<input type="radio" bind:group={activeRule.yasuMode} value="constant" />
						<input
							type="number"
							bind:value={activeRule.yasuPerBatsu}
							onfocus={() => (activeRule.yasuMode = 'constant')}
							min="0"
						/>
						問休み<small>（0で休みなし）</small>
					</label>
					<br />
					<label>
						<input
							type="radio"
							bind:group={activeRule.yasuMode}
							value="maru"
							disabled={activeRule.mode === 'score'}
						/>
						（現在のマル数）×
						<input
							type="number"
							bind:value={activeRule.yasuPerBatsu}
							onfocus={() => (activeRule.yasuMode = 'maru')}
							min="1"
						/>問休み<small>（0マルなら1休）</small>
					</label>
					<br />
					<label>
						<input
							type="radio"
							bind:group={activeRule.yasuMode}
							value="batsu"
							disabled={activeRule.mode === 'score'}
						/>
						N回目の誤答で
						<input
							type="number"
							bind:value={activeRule.yasuPerBatsu}
							onfocus={() => (activeRule.yasuMode = 'batsu')}
							min="1"
						/>N問休み
					</label>
					<br />
					<label>
						<input type="radio" bind:group={activeRule.yasuMode} value="roulette" />
						ルーレット
					</label>
					{#if activeRule.yasuMode === 'constant'}
						{#if !Number.isInteger(activeRule.yasuPerBatsu) || activeRule.yasuPerBatsu < 0}
							<span class="error">休みは0以上の整数で設定してください</span>
						{/if}
					{:else if activeRule.yasuMode !== 'roulette'}
						{#if !Number.isInteger(activeRule.yasuPerBatsu) || activeRule.yasuPerBatsu < 1}
							<span class="error">休みの倍数は1以上の整数で設定してください</span>
						{/if}
					{/if}
				</div>

				{#if activeRule.yasuMode === 'roulette'}
					<div transition:fade>ルーレット</div>
					<div transition:fade>
						{#each Object.keys(roulettePresets) as name (name)}
							<label>
								<input type="radio" bind:group={activeRule.rouletteName} value={name} />
								{name}
							</label>
						{/each}
					</div>
				{/if}

				{#if activeTab === 0 && activeRule.mode === 'score'}
					<div transition:fly>まとめて加減点</div>
					<div transition:fly>
						<label>
							<input type="radio" bind:group={activeRule.isBulkAdjustmentNull} value={true} />
							使わない
						</label>

						<label>
							<input type="radio" bind:group={activeRule.isBulkAdjustmentNull} value={false} />
							使う
						</label>

						{#if !activeRule.isBulkAdjustmentNull}
							<br />
							{#each activeRule.bulkAdjustment, i (i)}
								<input type="number" bind:value={activeRule.bulkAdjustment[i]} />
								<button onclick={() => activeRule.bulkAdjustment.splice(i, 1)}>削除</button>
								<br />
							{/each}
							<button onclick={() => activeRule.bulkAdjustment.push(0)}>追加</button>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		<div class="buttons">
			<RulePresetDialog
				{apply}
				battleMode="single"
				{rulesObject}
				close={() => dialog.close()}
				{isValid}
			/>
			<button
				{@attach tooltip(
					'保存ボタンが押せないバグが報告されています。もし遭遇したらこのボタンを押して表示される内容を作者に共有してくださいm(__)m'
				)}
				onclick={debugInfo}>HELP</button
			>
			<div class="spacer"></div>
			<button
				onclick={() => {
					dialog.close();
					resolve(null);
				}}
			>
				キャンセル
			</button>
			<button class="primary" onclick={save} disabled={!isValid}>保存する</button>
		</div>
	{/if}
</dialog>

<style>
	dialog[open] {
		display: grid;
		grid-template-rows: auto 1fr auto;
		user-select: none;

		&:has(:nth-child(4)) {
			grid-template-rows: auto auto 1fr auto;
		}
	}

	.tabbar {
		display: flex;
		margin-bottom: 1em;

		.tab {
			flex: 1 1 100px;
			padding: 0.5em;
			text-align: center;
			cursor: pointer;
			background-color: #fff;
			border: 1px solid #aaa;
			border-bottom-color: #444;
			border-top-left-radius: 1em;
			border-top-right-radius: 1em;
			border-bottom-right-radius: 0;
			border-bottom-left-radius: 0;
			box-shadow: none;

			&.active {
				pointer-events: none;
				border-color: #444;
				border-bottom: none;
			}

			&:hover {
				background-color: #aaa;
			}

			&:disabled {
				font-weight: bold;
				color: inherit;
			}
		}

		.tab.button {
			flex: 0 1 30px;
			font-size: 1.3333em;
			border: 0;
			border-bottom: 1px solid #444;

			&[inert] {
				pointer-events: none;
			}
		}
	}

	div:has(> button.remove) {
		display: flex;
		justify-content: end;
		margin-bottom: 0.5em;

		button:not([disabled]) {
			background-color: rgb(255 129 129);
		}
	}

	.table {
		overflow-y: auto;
	}

	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
	}

	.hint {
		font-size: 0.8em;
		font-weight: bold;
		color: #f22;
	}

	.yasu-per-maru-custom {
		display: flex;
		flex-direction: column;
		gap: 0.5em;
		width: 18em;
		padding: 0.5em;
		margin-top: 0.5em;
		margin-left: 1em;
		background-color: #eee;
		border: 1px solid #aaa;
		border-radius: 0.5em;

		input {
			width: 4em;

			&.invalid {
				background-color: #fdd;
			}
		}

		.remove-btn {
			width: 1.5em;
			height: 1.5em;
			background: transparent;
			border: 1px solid #666;
			border-radius: 5em;
		}
	}
</style>
