<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade, slide } from 'svelte/transition';
	import Toastify from 'toastify-js';

	import { dev } from '$app/env';
	import { loadFromHash, saveToHash, type Attendant } from '$lib/attendant';
	import AnswerHistoryDialog from '$lib/components/answerHistoryDialog.svelte';
	import AppearanceDialog from '$lib/components/appearanceDialog.svelte';
	import Banner from '$lib/components/banner.svelte';
	import EffectEditDialog from '$lib/components/effectEditDialog.svelte';
	import Footer from '$lib/components/footer.svelte';
	import Header from '$lib/components/header.svelte';
	import LogDialog from '$lib/components/logDialog.svelte';
	import PenaltyRoulette from '$lib/components/penaltyRoulette.svelte';
	import Pushers from '$lib/components/pushers.svelte';
	import QuestionWindow from '$lib/components/questionWindow.svelte';
	import RestorePopup from '$lib/components/restorePopup.svelte';
	import RuleEditDialog from '$lib/components/ruleEditDialog.svelte';
	import StarEditDialog from '$lib/components/starEditDialog.svelte';
	import StateEditDialog from '$lib/components/stateEditDialog.svelte';
	import TransferAttendantsDialog from '$lib/components/transferAttendantsDialog.svelte';
	import UndoButton from '$lib/components/undoButton.svelte';
	import UnlockDialog from '$lib/components/unlockDialog.svelte';
	import WasedashikiDebug from '$lib/components/wasedashikiDebug.svelte';
	import Winner from '$lib/components/winner.svelte';
	import { ChangeGroupHistoryEntry, EditHistoryEntry } from '$lib/historyEntry';
	import { LayoutClass, setLayoutContext } from '$lib/layout.svelte';
	import { LoggerClass, setLoggerContext } from '$lib/logs';
	import { QuestionConsoleClass, setQuestionConsoleContext } from '$lib/questionConsole.svelte';
	import { saveRecoveryIfNecessary } from '$lib/restore';
	import { Rule } from '$lib/rule';
	import { reconnect } from '$lib/serial';
	import { AttendantState } from '$lib/state';
	import { tooltip } from '$lib/tooltip.svelte';
	import { AttendantID, BrandedArray, TeamID } from '$lib/types';
	import { getGroupSymbol } from '$lib/utils';
	import { setWasedashikiContext, WasedashikiClass } from '$lib/wasedashiki.svelte';
	import { wave } from '$lib/waveEffect';

	import AttendantComponent from './attendant.svelte';
	import { SingleGameClass, setSingleGameContext } from './game.svelte';
	import GroupUpgradeOverlay from './groupUpgradeOverlay.svelte';

	let Game = new SingleGameClass();
	setSingleGameContext(Game);
	let Wasedashiki = new WasedashikiClass();
	setWasedashikiContext(Wasedashiki);
	let QuestionConsole = new QuestionConsoleClass();
	setQuestionConsoleContext(QuestionConsole);
	let Layout = new LayoutClass();
	setLayoutContext(Layout);
	let Logger = new LoggerClass('single');
	setLoggerContext(Logger);

	Game.inject({ Logger, onGroupUpgrade });

	let attendantFLIPDelay = $state(0);

	let screenshotModeTimer = $state<number | NodeJS.Timeout>();
	let screenshotOffset = $state(-1);

	let showMarubatsuOverride = $state(false);
	let showScore = $state(true);
	let showHistoryFooter = $state(false);

	let wallpaper = $state<string | null>(null);
	let trophy = $state<string | null>(null);

	let showWasedashikiDebug = $state(false);

	let isDragging = $state<number | null>(null);
	let dropTarget = $state<number | null>(null);

	function onDragEnd() {
		Game.attendants[Game.orderedAttendants[isDragging!]].manualOrder = dropTarget! - 0.5;
		Game.orderedAttendants.forEach((a, i) => (Game.attendants[a].manualOrder = i));

		isDragging = null;
		dropTarget = null;
	}

	async function toggleScreenshotMode() {
		if (!(await isUnlocked())) {
			return;
		}

		if (screenshotModeTimer != null) {
			clearInterval(screenshotModeTimer);
			screenshotModeTimer = undefined;
		} else {
			screenshotOffset = -1;
			screenshotModeTimer = setInterval(() => {
				screenshotOffset = (screenshotOffset + 1) % (Game.orderedAttendants.length + 1);
			}, 1500);
		}
	}

	let ruleEditDialog: ReturnType<typeof RuleEditDialog>;
	let logDialog: ReturnType<typeof LogDialog>;
	let answerHistoryDialog: ReturnType<typeof AnswerHistoryDialog>;
	let effectEditDialog: ReturnType<typeof EffectEditDialog>;
	let starEditDialog: ReturnType<typeof StarEditDialog>;
	let appearanceDialog: ReturnType<typeof AppearanceDialog>;
	let stateEditDialog: ReturnType<typeof StateEditDialog>;
	let penaltyRoulette: ReturnType<typeof PenaltyRoulette>;
	let unlockDialog: ReturnType<typeof UnlockDialog>;
	let transferAttendantsDialog: ReturnType<typeof TransferAttendantsDialog>;
	let groupUpgradeOverlay: ReturnType<typeof GroupUpgradeOverlay>;

	$effect(() => {
		if (Game.history.length === 0) {
			return;
		}

		Logger.update();
	});

	async function editRule() {
		const result = await ruleEditDialog.open(Game.rules);

		if (result) {
			updateRules(result, 'keep');
		}
	}

	function updateRules(rules: Rule[], resetGroups: 'reset' | 'keep') {
		Game.updateRules(
			rules,
			Wasedashiki,
			Game.history.length > 0 &&
				confirm(
					'全員のスコアのリセットを行う場合はOKを、現状のスコアを維持する場合はキャンセルを押してください。\n\n※ リセットしない場合、トロフィーが消えることなどがあります\n※ まだゲームの途中であればキャンセルしてください'
				),
			resetGroups
		);
		showMarubatsuOverride = false;
		QuestionConsole.showTotalStats = false;
		showScore = true;
	}

	async function editAppearance() {
		const result = await appearanceDialog.open(wallpaper, trophy);
		if (result) {
			document.querySelector('html')!.dataset.theme = result.designTheme;

			wallpaper = result.wallpaper;
			trophy = result.trophy;
			const main = document.querySelector<HTMLElement>('main')!;
			main.style.backgroundImage = wallpaper ? `url(${wallpaper})` : '';
			main.style.setProperty('--trophy-image', trophy ? `url(${trophy})` : '');
			window.localStorage.setItem('wallpaper', wallpaper || '');
			window.localStorage.setItem('trophy', trophy || '');
		}
	}

	async function toggleTotalOverride() {
		if (await isUnlocked()) {
			QuestionConsole.showTotalStats = !QuestionConsole.showTotalStats;
		}
	}

	async function editState(attendantID: AttendantID, att: AttendantState) {
		const result = await stateEditDialog.open(att);
		if (result) {
			Game.history.push(new EditHistoryEntry(attendantID, result));
		}
	}

	function onGroupUpgrade(
		targets: { attendantID: AttendantID; beforeGroupID: number; afterGroupID: number }[]
	) {
		groupUpgradeOverlay.show(targets);
	}

	let isShiftKeyDown = $state(false);

	$effect(() => {
		// eslint-disable-next-line svelte/no-unused-svelte-ignore
		// svelte-ignore state_snapshot_uncloneable
		$state.snapshot([
			Game.currentState,
			Game.orderedAttendants,
			Wasedashiki.answerers,
			Wasedashiki.buttonMapping,
			Game.wasedashikiMode
		]);
		QuestionConsole.syncState();
	});

	onMount(() => {
		Game.penaltyRoulette = penaltyRoulette;

		isUnlocked().then((unlocked) => {
			if (unlocked) {
				wallpaper = window.localStorage.getItem('wallpaper');
				trophy = window.localStorage.getItem('trophy');
				const main = document.querySelector('main') as HTMLElement;
				if (wallpaper) {
					main.style.backgroundImage = `url(${wallpaper})`;
				}
				if (trophy) {
					main.style.setProperty('--trophy-image', `url(${trophy})`);
				}
			}
		});

		const data = loadFromHash();
		if (data) {
			const groups = Math.max(...data.attendants.map(({ group }) => group));
			Game.rules = Array.from({ length: groups + 1 }, () => Game.rules[0]);
			Game.attendants = data.attendants;
			Game.totalQuestionCount = data.totalQuestionCount ?? 0;
			Game.teams = data.teams ?? Game.teams;
			Wasedashiki.buttonMapping = data.buttonMapping ?? {};
			Wasedashiki.buttonMappingRestored = Object.keys(Wasedashiki.buttonMapping).length > 0;
		} else {
			Game.attendants = BrandedArray<Attendant, AttendantID>([
				{
					name: '',
					group: 0,
					team: TeamID(0),
					seat: 0,
					trophyCount: 0,
					starCount: 0,
					totalScore: { maru: 0, batsu: 0 },
					manualOrder: 0
				},
				{
					name: '',
					group: 0,
					team: TeamID(0),
					seat: 0,
					trophyCount: 0,
					starCount: 0,
					totalScore: { maru: 0, batsu: 0 },
					manualOrder: 1
				}
			]);
		}

		reconnect()
			.then((port) => {
				if (port) {
					Wasedashiki.serialPort = port;
					Wasedashiki.initiateSerialConnection(port);
					setTimeout(() => {
						if (Wasedashiki.connected) {
							Toastify({ text: '自動で早稲田式に接続しました', close: true }).showToast();
						}
					}, 1500);
				}
			})
			.catch((error) => {
				console.error('接続エラー', error);
			});
		Logger.push();
		const processWindowMessage = (event: MessageEvent) => {
			QuestionConsole.processWindowMessage(event);
		};
		window.addEventListener('message', processWindowMessage);

		const keydown = (e: KeyboardEvent) => {
			if (e.key === 'Shift') isShiftKeyDown = true;
		};

		const keyup = (e: KeyboardEvent) => {
			if (e.key === 'Shift') isShiftKeyDown = false;
		};

		const blur = () => {
			isShiftKeyDown = false;
		};

		const beforeUnload = (event: BeforeUnloadEvent) => {
			const necessary = saveRecoveryIfNecessary(Game, Wasedashiki);

			if (!dev && necessary) {
				event.preventDefault();
				event.returnValue = '';
			}
		};

		window.addEventListener('keydown', keydown);
		window.addEventListener('keyup', keyup);
		window.addEventListener('blur', blur);
		window.addEventListener('beforeunload', beforeUnload);

		return () => {
			window.removeEventListener('message', processWindowMessage);
			window.removeEventListener('keydown', keydown);
			window.removeEventListener('keyup', keyup);
			window.removeEventListener('blur', blur);
			window.removeEventListener('beforeunload', beforeUnload);
		};
	});

	$effect(() => {
		saveToHash(Game.latestAttendants, Wasedashiki.buttonMapping, Game.teams);
	});
</script>

<svelte:window bind:innerWidth={Layout.innerWidth} bind:innerHeight={Layout.innerHeight} />

<svelte:head>
	<title>{Game.windowTitle}</title>
</svelte:head>

<main
	style:grid-template-rows={QuestionConsole.showQuestionWindow
		? 'auto auto 1fr auto'
		: 'auto 1fr auto'}
	class="main"
>
	<Header battleMode="single" {editRule} />

	<QuestionWindow blur={screenshotModeTimer != undefined} />

	<div
		class="attendants"
		style:grid-template-columns={`repeat(${Layout.columnCount}, 1fr)`}
		style:grid-template-rows={`repeat(${Math.ceil(Game.orderedAttendants.length / Layout.columnCount)}, ${Game.activeRules.length > 1 ? 'auto' : ''} 1fr auto auto)`}
		style:height={`calc(100dvh - ${Layout.headerClientHeight}px - ${Layout.footerClientHeight}px - 23px${QuestionConsole.showQuestionWindow ? ' - 6.25em - 0.7rem' : ''})`}
		bind:this={Layout.container}
		onclickcapture={(event) => {
			if (event.target === Layout.container) {
				document.querySelectorAll<HTMLElement>('[contenteditable]').forEach((el) => el.blur());
			}
		}}
	>
		{#each Game.orderedAttendants as ai, ord (ai)}
			<div
				style:font-size={(Layout.fontSize ?? 0) + 'px'}
				style:grid-row={Game.activeRules.length > 1 ? 'span 4' : 'span 3'}
				class={[
					'attendant',
					{
						lizhi: Game.currentState.attendants[ai].isLizhi,
						won: Game.currentState.attendants[ai].life === 'won',
						lost: Game.currentState.attendants[ai].life === 'lost',
						yasu:
							Game.currentState.attendants[ai].life === 'alive' &&
							Game.currentState.attendants[ai].yasuDisplay > 0,
						'answerer-1st':
							Wasedashiki.answerers[(Wasedashiki.buttonMapping[ai] ?? 0) - 1]?.currentRank === 1,
						'drop-target': dropTarget === ord
					}
				]}
				animate:flip={{ duration: 500, delay: attendantFLIPDelay }}
				role="listitem"
				ondragstart={() => {
					if (Game.orderingMode === 'manual') {
						isDragging = ord;
					}
				}}
				ondragover={(event) => {
					if (Game.orderingMode === 'manual') {
						event.preventDefault();
						dropTarget = ord;
					}
				}}
				ondragend={() => {
					if (Game.orderingMode === 'manual') {
						onDragEnd();
					}
				}}
				style:opacity={isDragging === ord ? 0.25 : 1}
				draggable={Game.orderingMode === 'manual'}
			>
				<AttendantComponent
					{ai}
					{ord}
					{screenshotModeTimer}
					{screenshotOffset}
					{showScore}
					{showMarubatsuOverride}
					{editState}
					bind:attendantFLIPDelay
				/>
			</div>
		{:else}
			<div class="no-team" {@attach wave()}>🍔プレイヤーを追加してください🍔</div>
		{/each}
		{#if Game.orderingMode === 'manual'}
			<div
				class="dummy-drop-target"
				class:drop-target={dropTarget === Game.orderedAttendants.length}
				role="listitem"
				ondragover={(event) => {
					event.preventDefault();
					dropTarget = Game.orderedAttendants.length;
				}}
				ondragend={onDragEnd}
			></div>
		{/if}
	</div>

	<Footer {showHistoryFooter}>
		{#if Game.rules[0].bulkAdjustment}
			<button popovertarget="bulk-menu">まとめて加減点</button>
		{/if}
		<button
			onclick={() => Game.clickThrough()}
			class={{
				blink: Game.currentState.attendants.some(
					({ yasuCount, rule: { yasuMode, yasuPerBatsu } }) =>
						yasuCount === 'next' && (yasuMode !== 'constant' || yasuPerBatsu > 0)
				)
			}}
			{@attach tooltip(
				'誰も正解しなかった場合に押します。問題カウントが1進み、休みの人がいれば1休減ります。'
			)}
		>
			スルー
		</button>
		<UndoButton />
		<button
			onclick={() =>
				QuestionConsole.postMessage({
					command: 'attendantAdded',
					attendant: Game.addAttendant({})
				})}
			style="max-width: 20dvw"
		>
			＋ プレイヤー追加
		</button>
		<button
			onclick={() => {
				if (
					confirm(
						'全員ゼロ〇ゼロ×にリセットしますか？\nこの操作は元に戻せません。\n（プレイヤーリスト、累積勝利数🏆は残ります）'
					)
				) {
					Game.clearHistory(Wasedashiki);
				}
			}}
			disabled={Game.history.length === 0}
			{@attach tooltip('全員のスコアだけをリセットします。')}
		>
			全員リセット
		</button>

		<button
			popovertarget="other-menu"
			class="other-menu-button"
			onclick={() => setTimeout(() => (document.getElementById('other-menu')!.scrollTop = 0), 100)}
			{@attach tooltip('その他の操作を表示します。')}
		>
			⋮
		</button>
	</Footer>
</main>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
	popover
	id="other-menu"
	onclick={(e) => {
		if ((e.target as HTMLElement | null)?.tagName === 'SELECT') {
			return;
		}

		const t = e.currentTarget;
		setTimeout(() => t.hidePopover(), 300);
	}}
	role="menu"
	tabindex="-1"
>
	<h3>よく使う</h3>
	<button
		onclick={() => (Game.orderingMode = Game.orderingMode === 'ranking' ? 'manual' : 'ranking')}
		{@attach tooltip('プレイヤーの並び順を切り替えます。', { placement: 'left' })}
	>
		並び順：{#if Game.orderingMode === 'ranking'}
			ランキング<small>（を手動にする）</small>
		{:else}
			手動<small>（をランキングにする）</small>
		{/if}
	</button>
	<button
		disabled={Game.attendants.length === 0}
		onclick={() => {
			Game.orderingMode = 'manual';
			Game.orderedAttendants
				.toSorted((a, b) => Game.latestAttendants[a].group - Game.latestAttendants[b].group)
				.forEach((a, i) => (Game.attendants[a].manualOrder = i));
		}}
		{@attach tooltip('並び順を手動にした上で、プレイヤーをグループ順に並べ替えます。', {
			placement: 'left'
		})}
	>
		プレイヤーをグループ順に整列する
	</button>
	<button
		class:active={Game.playSounds}
		onclick={() => (Game.playSounds = !Game.playSounds)}
		{@attach tooltip(Game.playSounds ? '効果音をOFFにします。' : '効果音をONにします。', {
			placement: 'left'
		})}
	>
		{#if Game.playSounds}
			🔊 操作効果音 ON<small>（をOFFにする）</small>
		{:else}
			🔇 操作効果音 OFF<small>（をONにする）</small>
		{/if}
	</button>
	<button
		onclick={async () => {
			if (await isUnlocked()) {
				showHistoryFooter = true;
			}
			QuestionConsole.openSubWindow(isShiftKeyDown);
		}}
		{@attach tooltip('遠隔操作・問題表示などができるサブウィンドウを開きます。', {
			placement: 'left'
		})}
	>
		操作盤を表示する
		{#if isShiftKeyDown}
			<small>（通常ウィンドウ）</small>
		{/if}
	</button>
	<button
		disabled={Wasedashiki.serialPort != null}
		onclick={() => {
			if (isShiftKeyDown) {
				showWasedashikiDebug = !showWasedashikiDebug;
			} else {
				Wasedashiki.initiateSerialConnection();
			}
		}}
		{@attach tooltip('早稲田式早押しボタンとの連携機能を使い、接続を開始します。', {
			placement: 'left'
		})}
	>
		{#if isShiftKeyDown}
			早稲田式連携 <small>（デバッグモード）</small>
		{:else}
			早稲田式連携の接続を開始する
		{/if}
	</button>

	<h3>スコア表示の一時切り替え</h3>
	<button
		class:active={showMarubatsuOverride}
		onclick={() => (showMarubatsuOverride = !showMarubatsuOverride)}
		disabled={Game.currentState.defaultRule.mode === 'marubatsu'}
		{@attach tooltip('スコア表示を強制的に○×表示に切り替えます。', { placement: 'left' })}
	>
		マルバツ表示
		{#if showMarubatsuOverride}
			ON<small>（をOFFにする）</small>
		{:else}
			OFF<small>（をONにする）</small>
		{/if}
	</button>
	<button
		class:active={QuestionConsole.showTotalStats}
		onclick={toggleTotalOverride}
		{@attach tooltip(
			'今日の通算成績表示に切り替えます（団体戦の内容も合算されています）（※この機能はアンロックが必要です）。',
			{ placement: 'left' }
		)}
	>
		通算成績表示
		{#if QuestionConsole.showTotalStats}
			ON<small>（をOFFにする）</small>
		{:else}
			OFF<small>（をONにする）</small>
		{/if}
		🔒
	</button>
	<button
		class:active={Game.enableRating}
		onclick={() => (Game.enableRating = !Game.enableRating)}
		{@attach tooltip(
			Game.enableRating
				? 'レーティング表示をOFFにします。'
				: 'これまでの戦績から計算したレーティング表示をONにします。',
			{ placement: 'left' }
		)}
	>
		通算レート表示
		{#if Game.enableRating}
			ON<small>（をOFFにする）</small>
		{:else}
			OFF<small>（をONにする）</small>
		{/if}
	</button>
	<button
		class:active={!showScore}
		onclick={() => (showScore = !showScore)}
		{@attach tooltip(showScore ? 'スコアを非表示にします。' : 'スコアを表示します。', {
			placement: 'left'
		})}
	>
		スコアを{#if showScore}隠す{:else}表示する{/if}
	</button>
	<button
		class:active={screenshotModeTimer != null}
		onclick={toggleScreenshotMode}
		{@attach tooltip(
			'画面写真を撮りやすいようにプレイヤー名をぼかします（※この機能はアンロックが必要です）。',
			{ placement: 'left' }
		)}
	>
		スクショモード
		{#if screenshotModeTimer != null}
			ON<small>（をOFFにする）</small>
		{:else}
			OFF<small>（をONにする）</small>
		{/if}
		🔒
	</button>

	<h3>プレイヤー情報の操作</h3>
	<div class:disabled={Game.attendants.length === 0 || Game.rules.length === 1}>
		全プレイヤーを
		<select
			onchange={(event) => {
				const select = event.target as HTMLSelectElement;
				const newGroup = Number.parseInt(select.value);

				if (Game.history.length === 0) {
					Game.attendants.forEach((att) => (att.group = newGroup));
				} else {
					let dangerous = false;
					Game.currentState.attendants.forEach((att, ai) => {
						if (att.group !== newGroup) {
							if (Game.rules[att.group].mode !== Game.rules[newGroup].mode) {
								dangerous = true;
							}
							Game.history.push(new ChangeGroupHistoryEntry(ai, newGroup));
						}
					});

					if (dangerous) {
						Toastify({
							text: 'ルールモードの変更を伴う危険なグループ変更がありました。',
							close: true
						}).showToast();
					}
				}

				setTimeout(() => (select.value = ''), 300);
			}}
		>
			<option></option>
			{#each Game.rules as rule, gi (gi)}
				{#if !rule.isRemoved}
					<option value={gi}>{getGroupSymbol(gi)}</option>
				{/if}
			{/each}
		</select>
		グループに変更する
	</div>
	<button
		onclick={() => {
			if (
				confirm(
					'プレイヤーリストを空にした上で、初期状態にリセットしますか？\nこの操作は元に戻せません。'
				)
			) {
				Game.attendants = BrandedArray<Attendant, AttendantID>([]);
				Game.history = [];
				Wasedashiki.buttonMapping = {};
				Wasedashiki.answerers = [];
				Wasedashiki.lastButtonID = undefined;
			}
		}}
		disabled={Game.attendants.length === 0}
		{@attach tooltip('プレイヤーリストを空にした上で、初期状態にリセットします。', {
			placement: 'left'
		})}
	>
		プレイヤーリストを全削除する
	</button>
	<button
		disabled={Game.attendants.length === 0}
		onclick={() => {
			if (
				Game.history.length > 0 &&
				!confirm(
					'この機能を利用するには全員リセットしないといけません。全員リセットしてよろしいですか？'
				)
			) {
				return;
			}

			Game.clearHistory(Wasedashiki);

			if (confirm('全員の通算勝利数🏆をリセットしますか？')) {
				Game.attendants.forEach((att) => (att.trophyCount = 0));
			}

			if (confirm('全員の通算スコアとレートをリセットしますか？')) {
				Game.attendants.forEach((att) => (att.totalScore = { maru: 0, batsu: 0 }));
			}
		}}
		{@attach tooltip('通算勝利数🏆、通算スコア、レートを選んでクリアします。', {
			placement: 'left'
		})}
	>
		プレイヤーの一部情報をクリアする
	</button>
	<button
		disabled={Game.attendants.length === 0}
		onclick={() => transferAttendantsDialog.open()}
		{@attach tooltip(
			'他サービスと連携した別のタブのkissQなどに、このタブでのプレイヤーリストをコピー・ペーストできます。',
			{ placement: 'left' }
		)}
	>
		プレイヤーリストを他のタブに写す
	</button>

	<h3>とてもべんりな機能</h3>
	<button
		class:active={showHistoryFooter}
		onclick={async () => {
			if (!(await isUnlocked())) {
				Toastify({ text: 'この機能は機能アンロックが必要です。', close: true }).showToast();
				return;
			}

			showHistoryFooter = !showHistoryFooter;
		}}
		{@attach tooltip('画面に操作履歴を表示します。', { placement: 'left' })}
	>
		操作履歴表示
		{#if showHistoryFooter}
			ON<small>（をOFFにする）</small>
		{:else}
			OFF<small>（をONにする）</small>
		{/if}
		🔒
	</button>
	<button
		onclick={() => answerHistoryDialog.open()}
		{@attach tooltip('このゲームでの正解・誤答・スルーの履歴を表示します。', { placement: 'left' })}
	>
		現在のゲームの正誤履歴
	</button>
	<button
		onclick={() => logDialog.open()}
		{@attach tooltip('歴代のゲームの戦績を表示します。', { placement: 'left' })}
	>
		歴代のゲームの戦績履歴
	</button>
	<button
		disabled={Game.attendants.length === 0}
		onclick={() => (QuestionConsole.showWinner = !QuestionConsole.showWinner)}
		{@attach tooltip('優勝者等を表彰するいい感じの画面を表示します。', { placement: 'left' })}
	>
		表彰画面
	</button>
	{#if isShiftKeyDown}
		<button
			onclick={() => {
				const state = prompt('ゲームステートをJSON形式で入力してください。', '');
				if (state) {
					try {
						const serialized = JSON.parse(state);
						Game.loadFromSerialized(serialized, 'scores');
						console.log(Game);
					} catch (e) {
						Toastify({ text: 'ゲームステートの読み込みに失敗しました。', close: true }).showToast();
						throw e;
					}
				}
			}}
			transition:fade
		>
			ゲームステートの手動読み込み
		</button>
	{/if}

	<h3>設定</h3>
	<button
		onclick={() => effectEditDialog.open()}
		{@attach tooltip('一問の正解で2◯/3◯できる特殊なボタンの設定を編集します。', {
			placement: 'left'
		})}
	>
		エフェクトボタン設定
	</button>
	<button
		onclick={() => starEditDialog.open()}
		{@attach tooltip('特別なトロフィーの設定を編集します（※この機能はアンロックが必要です）。', {
			placement: 'left'
		})}
	>
		スターボタン設定🔒
	</button>
	<button
		onclick={editAppearance}
		{@attach tooltip('外観の設定を編集します（※この機能はアンロックが必要です）。', {
			placement: 'left'
		})}
	>
		デザイン設定🔒
	</button>
	<button
		onclick={() => unlockDialog.open()}
		{@attach tooltip('追加の機能を解禁します。', { placement: 'left' })}
	>
		追加機能をアンロックする
	</button>
</div>

<div popover id="bulk-menu" role="menu" tabindex="-1">
	<select
		bind:value={Game.bulkAdjustmentScore}
		onchange={() => {
			Game.bulkAdjustmentTarget = Array.from({ length: Game.attendants.length }, () => false);
		}}
	>
		<option value={null}>点数</option>
		{#each Game.rules[0].bulkAdjustment! as pts, ord (ord)}
			<option value={pts}>
				{pts > 0 ? '+' : ''}{pts} pt{#if pts !== 1}s{/if}
			</option>
		{/each}
	</select>
	<button
		onclick={() => {
			Game.bulkAdjustmentScore = null;
			document.getElementById('bulk-menu')?.hidePopover();
		}}
	>
		キャンセル
	</button>
</div>

<Banner />

{#if QuestionConsole.showWinner}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div onclick={() => (QuestionConsole.showWinner = false)} style:cursor="pointer" transition:fade>
		<Winner />
	</div>
{/if}

{#if showWasedashikiDebug}
	<WasedashikiDebug />
{/if}

<Pushers />

<RuleEditDialog bind:this={ruleEditDialog} apply={updateRules} />
<LogDialog bind:this={logDialog} />
<AnswerHistoryDialog bind:this={answerHistoryDialog} />
<EffectEditDialog bind:this={effectEditDialog} />
<StarEditDialog bind:this={starEditDialog} />
<AppearanceDialog bind:this={appearanceDialog} />
<StateEditDialog bind:this={stateEditDialog} />
<PenaltyRoulette bind:this={penaltyRoulette} />
<UnlockDialog bind:this={unlockDialog} />
<TransferAttendantsDialog bind:this={transferAttendantsDialog} />
<RestorePopup />
<GroupUpgradeOverlay bind:this={groupUpgradeOverlay} />

<style>
	:global(html) {
		--trophy-image: url('$lib/assets/trophy.png');
	}
	main {
		.attendants {
			display: grid;
			gap: 0.5em;

			.attendant {
				position: relative;
				display: grid;
				grid-template-rows: subgrid;
				gap: 0.35em;
				padding: 0.5em;
				color: #fff;
				text-shadow:
					0px 10px 50px #444,
					0px 10px 50px #444;
				user-select: none;
				background-color: #ffffff40;
				border-radius: 1.5em 0 1em 0;
				box-shadow: 0 0 15px #eeea;
				backdrop-filter: blur(10px);
				transition:
					background-color 0.3s ease,
					backdrop-filter 0.3s ease;

				&:nth-last-child(2) {
					anchor-name: --last-attendant;
				}

				&.lizhi {
					background-color: rgba(255 255 158 / 0.5);
					box-shadow: 0 2px 2px 6px rgb(230 230 37);
				}
				&.won {
					background-color: rgba(114 250 114 / 0.5);
					box-shadow: 0 2px 2px 6px rgb(61 184 61);
				}
				&.yasu {
					background-color: rgba(128 128 128 / 0.3);
					opacity: 0.7;
					backdrop-filter: blur(5px);
				}
				&.lost {
					background-color: rgba(240 128 128 / 0.8);
				}

				&.answerer-1st {
					animation: answerer-1st-wrapper 0.3s ease infinite alternate;
				}

				&:hover,
				&:global(:has(.name:focus-within)) {
					background-color: #fafafa;
					box-shadow:
						0 2px 2px 3px #ccc,
						0 0 30px #eee;
					backdrop-filter: blur(20px);
					:global .name {
						color: #000;
						text-shadow: none;
					}
				}

				&[draggable='true']::after {
					position: absolute;
					bottom: 0;
					display: block;
					width: 100%;
					font-size: 0.5em;
					color: #888;
					text-align: center;
					cursor: grab;
					content: '::::';
				}
			}

			.dummy-drop-target {
				position: absolute;
				top: anchor(top);
				bottom: anchor(bottom);
				left: anchor(right);
				width: 100dvw;
				position-anchor: --last-attendant;
			}

			.drop-target::before {
				position: absolute;
				top: 0;
				left: -18px;
				display: inline-block;
				height: 100%;
				pointer-events: none;
				content: '';
				border-right: 10px dashed red;
			}

			.no-team {
				position: fixed;
				top: 50%;
				left: 50%;
				color: #fff;
				text-align: center;
				transform: translate(-50%, -50%);
			}
		}
	}

	@keyframes blink-animation {
		to {
			opacity: 0.3;
		}
	}

	@keyframes answerer-1st-wrapper {
		to {
			scale: 1.05;
		}
	}

	#bulk-menu:popover-open {
		position: absolute;
		display: flex;
		gap: 0.5em;
		margin-bottom: 0.25em;
		position-area: top;
		font-size: 1.5em;
		border: 0;
		box-shadow: 0 0 5px #0008;

		select {
			font-size: 1em;
		}
	}

	:global([data-theme='high-contrast']) {
		main .attendants .attendant {
			color: black;
			text-shadow: none;
			background-color: #fff;

			&.lizhi {
				background-color: color-mix(in oklab, rgba(255 255 158), white 50%);
			}
			&.won {
				background-color: color-mix(in oklab, rgba(114 250 114), white 50%);
			}
			&.lost {
				background-color: color-mix(in oklab, rgba(240 128 128), white 50%);
			}
		}
	}
</style>
