<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade, fly } from 'svelte/transition';
	import Toastify from 'toastify-js';

	import { dev } from '$app/env';
	import { loadFromHash, saveToHash, type Attendant } from '$lib/attendant';
	import AppearanceDialog from '$lib/components/appearanceDialog.svelte';
	import Banner from '$lib/components/banner.svelte';
	import Footer from '$lib/components/footer.svelte';
	import Header from '$lib/components/header.svelte';
	import LogDialog from '$lib/components/logDialog.svelte';
	import Pushers from '$lib/components/pushers.svelte';
	import QuestionWindow from '$lib/components/questionWindow.svelte';
	import RestorePopup from '$lib/components/restorePopup.svelte';
	import RuleTeamEditDialog from '$lib/components/ruleTeamEditDialog.svelte';
	import StarEditDialog from '$lib/components/starEditDialog.svelte';
	import TransferAttendantsDialog from '$lib/components/transferAttendantsDialog.svelte';
	import UndoButton from '$lib/components/undoButton.svelte';
	import UnlockDialog from '$lib/components/unlockDialog.svelte';
	import Winner from '$lib/components/winner.svelte';
	import { LayoutClass, setLayoutContext } from '$lib/layout.svelte';
	import { LoggerClass, setLoggerContext } from '$lib/logs';
	import { QuestionConsoleClass, setQuestionConsoleContext } from '$lib/questionConsole.svelte';
	import { saveRecoveryIfNecessary } from '$lib/restore';
	import { Rule } from '$lib/rule';
	import { reconnect } from '$lib/serial';
	import { tooltip } from '$lib/tooltip.svelte';
	import { AttendantID, BrandedArray, TeamID } from '$lib/types';
	import { setWasedashikiContext, WasedashikiClass } from '$lib/wasedashiki.svelte';
	import { wave } from '$lib/waveEffect';

	import CombinationDialog from './combinationDialog.svelte';
	import { DnDClass, setDnDContext } from './dnd.svelte';
	import { TeamGameClass, setTeamGameContext } from './game.svelte';
	import TeamComponent from './team.svelte';
	import TeamVisibilityDialog from './teamVisibilityDialog.svelte';

	import type { Team } from '$lib/team';

	let Game = new TeamGameClass();
	setTeamGameContext(Game);
	let Wasedashiki = new WasedashikiClass();
	setWasedashikiContext(Wasedashiki);
	let QuestionConsole = new QuestionConsoleClass();
	setQuestionConsoleContext(QuestionConsole);
	let Layout = new LayoutClass();
	setLayoutContext(Layout);
	let Logger = new LoggerClass('team');
	setLoggerContext(Logger);
	let DnD = new DnDClass();
	setDnDContext(DnD);

	Game.inject({ Logger });

	let wallpaper = $state<string | null>(null);
	let trophy = $state<string | null>(null);

	let showHistoryFooter = $state(false);

	let logDialog: ReturnType<typeof LogDialog>;
	let ruleTeamEditDialog: ReturnType<typeof RuleTeamEditDialog>;
	let starEditDialog: ReturnType<typeof StarEditDialog>;
	let appearanceDialog: ReturnType<typeof AppearanceDialog>;
	let unlockDialog: ReturnType<typeof UnlockDialog>;
	let combinationDialog: ReturnType<typeof CombinationDialog>;
	let transferAttendantsDialog: ReturnType<typeof TransferAttendantsDialog>;

	async function editRule() {
		const result = await ruleTeamEditDialog.open(Game.rules);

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

	$effect(() => {
		if (Game.history.length === 0) {
			return;
		}

		Logger.update();
	});

	$effect(() => {
		// eslint-disable-next-line svelte/no-unused-svelte-ignore
		// svelte-ignore state_snapshot_uncloneable
		$state.snapshot([
			Game.currentState,
			Wasedashiki.answerers,
			Wasedashiki.buttonMapping,
			Game.wasedashikiMode
		]);
		QuestionConsole.syncState();
	});

	onMount(() => {
		const data = loadFromHash(true);

		if (data) {
			const groups = Math.max(...data.attendants.map(({ group }) => group));
			Game.rules = Array.from({ length: groups + 1 }, () => Game.rules[0]);
			Game.attendants = data.attendants;
			Game.totalQuestionCount = data.totalQuestionCount ?? 0;
			Wasedashiki.buttonMapping = data.buttonMapping ?? {};
			Wasedashiki.buttonMappingRestored = Object.keys(Wasedashiki.buttonMapping).length > 0;
		} else {
			Game.attendants = BrandedArray<Attendant, AttendantID>(
				Array.from({ length: 2 }, (_, ti) =>
					Array.from({ length: 10 }, (_, ai) => ({
						name: '',
						group: 0,
						team: TeamID(ti),
						seat: Math.floor(ai / 2),
						trophyCount: 0,
						starCount: 0,
						totalScore: { maru: 0, batsu: 0 },
						manualOrder: ti * 10 + ai
					})).flat()
				).flat()
			);
		}

		Game.teams =
			data?.teams && data.teams.length > 0
				? data.teams
				: BrandedArray<Team, TeamID>(
						Array.from(new Set(Game.attendants.map(({ team }) => team)), (_, manualOrder) => ({
							name: '',
							manualOrder,
							hidden: false,
							totalStats: { won: 0, lost: 0, draw: 0 }
						}))
					);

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

		const beforeUnload = (event: BeforeUnloadEvent) => {
			const necessary = saveRecoveryIfNecessary(Game, Wasedashiki);

			if (!dev && necessary) {
				event.preventDefault();
				event.returnValue = '';
			}
		};

		window.addEventListener('message', processWindowMessage);
		window.addEventListener('beforeunload', beforeUnload);

		return () => {
			window.removeEventListener('message', processWindowMessage);
			window.removeEventListener('beforeunload', beforeUnload);
		};
	});

	$effect(() => {
		saveToHash(Game.latestAttendants, Wasedashiki.buttonMapping, Game.teams);
	});
</script>

<svelte:head>
	<title>{Game.windowTitle}</title>
</svelte:head>

<main
	style:grid-template-rows={QuestionConsole.showQuestionWindow
		? 'auto auto 1fr auto'
		: 'auto 1fr auto'}
	class="main"
>
	<Header battleMode="team" {editRule} />

	<QuestionWindow blur={false} />

	<div
		class="attendants-wrapper"
		class:vertical-centering={Layout.attendantsClientHeight < Layout.attendantsWrapperClientHeight}
		style:height={`calc(100dvh - ${Layout.headerClientHeight + Layout.footerClientHeight}px - 25px ${QuestionConsole.showQuestionWindow ? '- 6.25em - 0.7rem' : ''})`}
		bind:clientHeight={Layout.attendantsWrapperClientHeight}
	>
		<div class="attendants" bind:clientHeight={Layout.attendantsClientHeight}>
			{#each Game.attendantsPerTeam
				.toSorted((a, b) => a.manualOrder - b.manualOrder)
				.filter((team) => !team.hidden) as { seats, ti } (ti)}
				<div
					class="team"
					animate:flip={{ duration: 200 }}
					class:won={!QuestionConsole.showTotalStats &&
						Game.currentState.teams[ti].teamLife === 'won'}
					class:showTotalOverride={QuestionConsole.showTotalStats}
				>
					<TeamComponent {seats} {ti} />
				</div>
			{:else}
				<div class="no-team" {@attach wave()}>🍔チームがありません🍔</div>
			{/each}
		</div>
	</div>

	{#if DnD.dragTarget}
		<div
			class="team new-team"
			class:is-drop-target={DnD.dropTarget?.ti === Game.teams.length && DnD.dropTarget.si === 0}
			transition:fly={{ x: 200 }}
			ondragover={(event) => {
				event.preventDefault();
				DnD.setDropTarget({ ti: TeamID(Game.teams.length), si: 0 });
			}}
			ondragleave={() => DnD.setDropTarget()}
			role="listitem"
		>
			新しいチーム
		</div>
	{/if}

	<Footer {showHistoryFooter}>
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
			onclick={() => {
				Game.teams.push({
					name: '',
					manualOrder: Game.teams.length,
					hidden: false,
					totalStats: { won: 0, lost: 0, draw: 0 }
				});
				Game.attendants.push({
					name: '',
					group: 0,
					team: TeamID(Game.teams.length - 1),
					seat: 0,
					trophyCount: 0,
					starCount: 0,
					totalScore: { maru: 0, batsu: 0 },
					manualOrder: Game.attendants.length
				});
			}}
		>
			＋ チーム追加
		</button>
		<TeamVisibilityDialog />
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
		const t = e.currentTarget;
		setTimeout(() => t.hidePopover(), 300);
	}}
	role="menu"
	tabindex="-1"
>
	<h3>よく使う</h3>
	<button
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
		onclick={() => combinationDialog.open()}
		{@attach tooltip('レート順・ランダム・一括入力を使ってチーム分けを補助します。', {
			placement: 'left'
		})}
	>
		チーム分け
	</button>
	<button
		onclick={async () => {
			if (await isUnlocked()) {
				showHistoryFooter = true;
			}
			QuestionConsole.openSubWindow(false);
		}}
		{@attach tooltip('遠隔操作・問題表示などができるサブウィンドウを開きます。', {
			placement: 'left'
		})}
	>
		操作盤を表示する
	</button>
	<button
		disabled={Wasedashiki.serialPort != null}
		onclick={() => Wasedashiki.initiateSerialConnection()}
		{@attach tooltip('早稲田式早押しボタンとの連携機能を使い、接続を開始します。', {
			placement: 'left'
		})}
	>
		早稲田式連携の接続を開始する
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

	<h3>プレイヤー情報の操作</h3>
	<button
		onclick={() => {
			if (
				confirm(
					'プレイヤーリストを空にした上で、初期状態にリセットしますか？\nこの操作は元に戻せません。'
				)
			) {
				Game.history = [];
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
					}
				]);
				Game.teams = BrandedArray<Team, TeamID>([
					{ name: '', manualOrder: 0, hidden: false, totalStats: { won: 0, lost: 0, draw: 0 } }
				]);
				Wasedashiki.buttonMapping = {};
				Wasedashiki.answerers = [];
				Wasedashiki.lastButtonID = undefined;
			}
		}}
		{@attach tooltip('全員の名前・チーム・枠・スコアをリセットします。', {
			placement: 'left'
		})}
	>
		プレイヤーリストを全削除する
	</button>
	<button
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
		onclick={() => logDialog.open()}
		{@attach tooltip('歴代のゲームの戦績を表示します。', { placement: 'left' })}
	>
		歴代のゲームの戦績履歴
	</button>
	<button
		onclick={() => (QuestionConsole.showWinner = !QuestionConsole.showWinner)}
		{@attach tooltip('優勝者等を表彰するいい感じの画面を表示します。', { placement: 'left' })}
	>
		表彰画面
	</button>

	<h3>設定</h3>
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

<Banner />

{#if QuestionConsole.showWinner}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div onclick={() => (QuestionConsole.showWinner = false)} style:cursor="pointer" transition:fade>
		<Winner />
	</div>
{/if}

<template id="hover-menu">
	<button
		data-onclick="document.querySelector('.buttons[data-attendant-id=\'' + this.parentElement.dataset.attendantId + '\'] .delete-btn').click()"
	>
		削除
	</button>
</template>

<Pushers />

<RuleTeamEditDialog bind:this={ruleTeamEditDialog} apply={updateRules} />
<LogDialog bind:this={logDialog} />
<StarEditDialog bind:this={starEditDialog} />
<AppearanceDialog bind:this={appearanceDialog} />
<UnlockDialog bind:this={unlockDialog} />
<CombinationDialog bind:this={combinationDialog} />
<TransferAttendantsDialog bind:this={transferAttendantsDialog} />
<RestorePopup />

<style>
	.attendants-wrapper {
		overflow: auto;
	}
	.attendants-wrapper.vertical-centering {
		display: flex;
		align-items: center;
		overflow-y: auto;
	}

	.attendants {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(560px, 1fr));
		gap: 1em;
		align-content: start;
		align-items: stretch;
		width: 100%;
		user-select: none;
	}

	.team {
		display: grid;
		flex: 1 1 560px;
		grid-template-rows: 2em 1fr;
		grid-template-columns: 4em minmax(0, 1fr) 2em;
		row-gap: 0.25em;
		min-width: 0;
		padding: 0.25em;
		padding-bottom: 1em;
		color: #fff;
		text-shadow:
			0px 10px 50px #444,
			0px 10px 50px #444;
		border-radius: 1.5em 0 1em 0;
		box-shadow: 0 0 15px #eeea;
		backdrop-filter: blur(10px);
		transition:
			background-color 0.3s ease,
			backdrop-filter 0.3s ease,
			scale 0.3s ease;

		&.won {
			background-color: rgba(114 250 114 / 0.5);
			box-shadow: 0 2px 2px 6px rgb(61 184 61);
		}

		&.showTotalOverride {
			/** スコアは出さない */
			grid-template-columns: auto minmax(0, 1fr) 0;
		}

		&:hover {
			scale: 1.02;
		}
	}

	.no-team {
		position: fixed;
		top: 50%;
		left: 50%;
		color: #fff;
		text-align: center;
		text-shadow:
			0px 10px 50px #444,
			0px 10px 50px #444;
		transform: translate(-50%, -50%);
	}

	.new-team {
		position: fixed;
		right: 1em;
		bottom: 1em;
		z-index: 10000;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 10em;
		padding-top: 0.75em;
		background: #0008;

		&.is-drop-target {
			color: black;
			background: yellow;
		}
	}

	:global(.tippy-box:has(button)) {
		font-size: 1.2em;
		text-align: center;

		button {
			min-width: 4em;
			height: 2em;
			font-size: 1em;
		}
	}

	@keyframes answerer-1st {
		to {
			color: yellow;
			text-shadow:
				0px 10px 50px #aa08,
				0px 10px 50px #aa08,
				0px 10px 50px #aa08;
		}
	}

	@keyframes answerer-1st-wrapper {
		to {
			scale: 1.05;
		}
	}

	:global([data-theme='high-contrast']) {
		.team {
			color: black;
			text-shadow: none;
			background: #fff;
		}

		.new-team.is-drop-target {
			background: yellow;
		}
	}
</style>
