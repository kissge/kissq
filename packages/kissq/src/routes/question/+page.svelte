<script lang="ts">
	import 'toastify-js/src/toastify.css';

	import { watch } from 'runed';
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { SvelteDate } from 'svelte/reactivity';
	import { fade, slide } from 'svelte/transition';
	import Toastify from 'toastify-js';

	import { getAPIClient, type APIClient } from '$lib/api';
	import { isMacOS } from '$lib/browser';
	import RuleEditDialog from '$lib/components/ruleEditDialog.svelte';
	import RuleTeamEditDialog from '$lib/components/ruleTeamEditDialog.svelte';
	import { getDisplayText, type HistoryEntry } from '$lib/historyEntry';
	import { parseComment, qZero, type RawQuestion } from '$lib/question';
	import { Rule } from '$lib/rule';
	import { getTimeElapsedString } from '$lib/time';
	import { tooltip } from '$lib/tooltip.svelte';
	import {
		THROUGH,
		AttendantID,
		BrandedArray,
		ButtonID,
		type TeamID,
		type DataOnly,
		type FullAttendantID
	} from '$lib/types';
	import { collapseArray, getGroupSymbol, splitQuestion } from '$lib/utils';

	import ConventionAssist from './conventionAssist.svelte';
	import EditQuestionDialog from './editQuestionDialog.svelte';
	import StateHistoryDialog from './stateHistoryDialog.svelte';

	import type { Attendant } from '$lib/attendant';
	import type { ConventionGame } from '$lib/conventionAssist';
	import type { GameClassSerialized } from '$lib/game';
	import type { IncomingMessage, OutgoingMessage } from '$lib/questionConsole.svelte';
	import type { WasedashikiMode } from '$lib/serial';
	import type { AttendantState, GameState } from '$lib/state';
	import type { Team } from '$lib/team';
	import type { ImportedQuestion } from 'kisscsvimport';

	const opener = (typeof window !== 'undefined' ? window.opener : {}) as Window;

	let rawQuestions = $state<RawQuestion[]>([qZero]);
	let questions = $derived(rawQuestions.map(parseComment));
	let currentIndex = $state(0);

	let baseZoomLevel = $state(1);
	let fontSize = $state(16);
	let isKeyboardEnabled = $state(true);

	let latestAttendants = $state(BrandedArray<Attendant, AttendantID>([]));
	let currentState = $state<DataOnly<GameState>>();
	let history = $state<DataOnly<HistoryEntry>[]>([]);
	let rules = $state<DataOnly<Rule>[]>([]);
	let mainScreenOrder = $state<AttendantID[]>();
	let mainScreenOrderingMode = $state<'ranking' | 'manual'>();
	let previousTrophyGetters = $state<AttendantID[]>();
	let answerers = $state<
		({ currentRank: 1 | 2 | 'late'; totalRank: number; delay: number } | null)[]
	>([]);
	/** attendant ID -> button ID */
	let buttonMapping = $state<Record<AttendantID, ButtonID>>({});
	let wasedashikiMode = $state<WasedashikiMode>();
	let effect2Name = $state<string>();
	let effect3Name = $state<string>();
	let starName = $state<string>();
	let teams = $state<BrandedArray<Team, TeamID>>();
	let order = $state<'added' | 'same' | 'reverse'>('added');
	let gameStartedAt = $state(new SvelteDate());
	let gameSerialized = $state<GameClassSerialized>();

	let fullAttendants = $state(BrandedArray<Attendant, FullAttendantID>([]));
	let conventionGames = $state<ConventionGame[]>([]);

	let client = $state<APIClient>();
	let correctAnswererInput = $state<AttendantID | THROUGH | null>(null);
	let starInput = $state<boolean>(false);

	let showComponents = $state({
		operation: true,
		history: true,
		questions: true
	});
	let showConventionAssist = $state<'full' | 'half' | 'none'>('none');

	let showQuestionCount = $state(true);

	let timeElapsed = $state('');
	let showTimer = $state(false);
	let timeTargetString = $state('');
	let timeTarget = $derived.by(() => {
		if (!timeTargetString) {
			return null;
		}

		const [hours, minutes] = timeTargetString.split(':').map(Number);
		const target = new Date(gameStartedAt.getTime());
		target.setHours(hours, minutes, 0, 0);
		return target;
	});

	let csvImportDialogOpen = $state(false);

	let gameIDs = $state<string[]>([]);

	let orderedAttendants = $derived.by(() => {
		const array: {
			att: AttendantState;
			ai: AttendantID;
			ord: number;
			startOfTeam?: number;
			startOfSeat?: number;
		}[] = (() => {
			if (!currentState || !mainScreenOrder) {
				return [];
			}

			if (battleMode === 'team') {
				const array = [];

				for (const [ti, team] of (currentState.teams ?? []).entries()) {
					let startOfTeam: number | undefined = ti;
					for (const [si, seat] of team.attendantIDsPerSeat.entries()) {
						let startOfSeat: number | undefined = si;
						for (const ai of seat ?? []) {
							array.push({
								att: currentState.attendants[ai],
								ai,
								ord: 0,
								startOfTeam,
								startOfSeat
							});
							startOfTeam = undefined;
							startOfSeat = undefined;
						}
					}
				}

				return array;
			}

			switch (order) {
				case 'added':
					return currentState.attendants.map<
						{ att: AttendantState; ai: AttendantID; ord: number },
						true
					>((att, ai) => ({ att, ai, ord: 0 }));
				case 'same':
					return mainScreenOrder.map((ai) => ({ att: currentState!.attendants[ai], ai, ord: 0 }));
				case 'reverse':
					return mainScreenOrder
						.map((ai) => ({ att: currentState!.attendants[ai], ai, ord: 0 }))
						.reverse();
				default:
					throw new Error(order satisfies never);
			}
		})();

		for (let i = 0, j = 0; i < array.length; i++) {
			if (array[i].att.life !== 'removed') {
				array[i].ord = j++;
			}
		}

		return array;
	});
	let latestFullAttendants = $derived.by(() => {
		if (conventionGames.length === 0 || fullAttendants.length === 0) {
			return latestAttendants;
		}

		const gameInProgress = conventionGames.find((game) => game.status === 'in-progress');

		if (!gameInProgress) {
			return fullAttendants;
		} else {
			return fullAttendants.map((fa, fai) => {
				const cai = gameInProgress.attendantIDs.indexOf(fai);
				if (cai === -1) {
					return fa;
				} else {
					return latestAttendants[cai];
				}
			});
		}
	});

	let historyDisplay = $derived(
		history.slice(-5).map((entry) => ({ entry, text: getDisplayText(entry, currentState) }))
	);

	let activeRules = $derived(rules.flatMap((rule, i) => (rule.isRemoved ? [] : { rule, i })));

	let chance = $derived.by(() => {
		switch (wasedashikiMode || rules[0]?.chance) {
			case 'single':
			case 'handicap':
				return '(1C)';
			case 'double':
				return '(2C)';
			case 'endless':
				return '(∞C)';
			default:
				return '';
		}
	});

	let conventionAssist: ReturnType<typeof ConventionAssist>;
	let ruleEditDialog: ReturnType<typeof RuleEditDialog>;
	let ruleTeamEditDialog: ReturnType<typeof RuleTeamEditDialog>;
	let stateHistoryDialog: ReturnType<typeof StateHistoryDialog>;
	let editQuestionDialog: ReturnType<typeof EditQuestionDialog>;

	let attendantElements: HTMLElement[] = $state([]);
	let isDragging = $state<AttendantID | null>(null);
	let dropTarget = $state<AttendantID | null>(null);
	let isDragAvailable = $derived(
		mainScreenOrderingMode === 'manual' && (order === 'same' || order === 'reverse')
	);

	let battleMode = $state<'single' | 'team'>('single');
	let lastSyncedTime = -Infinity;
	let isSyncAlive = $state(false);

	let isMounted = $state(false);

	const Keys = [0, 0].flatMap((_, i) =>
		[
			['Q', 'A'],
			['W', 'S'],
			['E', 'D'],
			['R', 'F'],
			['T', 'G'],
			['Y', 'H'],
			['U', 'J'],
			['I', 'K'],
			['O', 'L'],
			['P', ';']
		].map((keys) => (i === 0 ? keys : keys.map((k) => '⇧' + k)))
	);

	function processWindowMessage(event: MessageEvent<OutgoingMessage>) {
		switch (event.data.command) {
			case 'syncState':
				lastSyncedTime = Date.now();

				battleMode = event.data.mode;
				latestAttendants = event.data.latestAttendants;
				currentState = event.data.currentState;
				history = event.data.history;
				rules = event.data.rules;
				mainScreenOrder = event.data.orderedAttendants;
				mainScreenOrderingMode = event.data.orderingMode;
				previousTrophyGetters = event.data.previousTrophyGetters;
				answerers = event.data.answerers;
				buttonMapping = event.data.buttonMapping;
				wasedashikiMode = event.data.wasedashikiMode;
				effect2Name = event.data.effect2Name;
				effect3Name = event.data.effect3Name;
				starName = event.data.starName;
				teams = event.data.teams;
				gameStartedAt = new SvelteDate(event.data.gameStartedAt);
				gameSerialized = event.data.gameSerialized;
				if (battleMode === 'team') {
					order = 'added';
				}

				if (!gameIDs.includes(event.data.gameSerialized.id) && event.data.history.length > 0) {
					gameIDs.push(event.data.gameSerialized.id);
				}

				break;

			case 'attendantAdded':
				conventionAssist.attendantAddedCallback(event.data.attendant);
				break;

			default:
				event.data satisfies never;
		}
	}

	function processKeyboardInput(event: KeyboardEvent) {
		if (isKeyboardEnabled) {
			const tag = (event.target as HTMLElement | null)?.tagName.toLowerCase();
			if (
				tag === 'input' ||
				tag === 'textarea' ||
				(event.target as HTMLElement | null)?.isContentEditable ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey
			) {
				return;
			}

			const label = (event.shiftKey ? '⇧' : '') + event.key.toUpperCase();
			const button = document.querySelector<HTMLElement>(`button.labeled[data-label="${label}"]`);
			if (button) {
				button.classList.add('active');
				setTimeout(() => button.click(), 0);
				setTimeout(() => button.classList.remove('active'), 500);
			}
		}
	}

	function onDragEnd() {
		if (orderedAttendants && isDragging != null && dropTarget != null) {
			postMessage({
				command: 'reorderAttendants',
				attendantID:
					order === 'same' ? isDragging : AttendantID(orderedAttendants.length - isDragging - 1),
				newOrder: order === 'same' ? dropTarget - 0.5 : orderedAttendants.length - dropTarget - 0.5
			});
			isDragging = null;
			dropTarget = null;
		}
	}

	function apply(rules: Rule[], resetGroups: 'reset' | 'keep'): void {
		postMessage({
			command: 'updateRules',
			rules: rules.map((r) => ({ ...r })),
			doClear:
				history.length > 0 &&
				confirm(
					'全員のスコアのリセットも行いますか？\n\n※ しない場合、トロフィーが消えることなどがあります\n※ まだゲームの途中であれば無視してください'
				),
			resetGroups
		});
	}

	function showQuestion(index: number, syncCloud: boolean = false) {
		currentIndex = index;
		if (correctAnswererInput === THROUGH) {
			rawQuestions[currentIndex].slashOffset = undefined;
		}
		postMessage({
			command: 'updateQuestion',
			...questions[currentIndex]
		});

		rawQuestions[index].shown = 1;

		if (syncCloud && client && gameSerialized?.companionSessionID && index > 0) {
			(async () => {
				await client.api.question.show.$post({
					json: {
						sessionID: gameSerialized.companionSessionID!,
						questionID: index,
						correctAnswerer:
							typeof correctAnswererInput === 'number'
								? currentState?.attendants[correctAnswererInput]?.name ||
									`プレイヤー${correctAnswererInput + 1}`
								: correctAnswererInput,
						slashOffset: questions[currentIndex].slashOffset ?? null,
						stars: starInput ? 1 : 0
					}
				});
				await fetchRemoteQuestions();
				correctAnswererInput = null;
			})();
		}

		document.querySelector('table:not(:hover) tr.current')?.scrollIntoView({ block: 'center' });
	}

	function postMessage(message: IncomingMessage) {
		opener.postMessage($state.snapshot(message));
	}

	async function fetchRemoteQuestions() {
		if (client && gameSerialized?.companionSessionID) {
			const response = await client.api.questions[':session_id'].$get({
				param: { session_id: gameSerialized.companionSessionID },
				query: { shown: 'all', orderBy: 'id' }
			});
			if (!response.ok) {
				throw new Error(`Failed to fetch questions: ${response.status}`);
			}

			rawQuestions = [qZero, ...(await response.json())];
		}
	}

	async function editQuestion(questionID: number) {
		const result = await editQuestionDialog.open(rawQuestions[questionID]);

		if (result) {
			rawQuestions[questionID] = result;

			if (currentIndex === questionID) {
				showQuestion(currentIndex, false);
			}

			window.localStorage.setItem('questions', JSON.stringify(rawQuestions));
		}
	}

	function charPopup(char: string, nextChar: string | undefined) {
		function _(c: string | undefined) {
			return !c ? '🔚' : c === '\n' ? '⏎' : /\s/.test(c) ? '␣' : c;
		}

		return tooltip(`<span class="char-popup">${_(char)} | ${_(nextChar)}</span>`, {
			allowHTML: true
		});
	}

	$effect(() => {
		const root = document.querySelector<HTMLElement>(':root')!;
		root.style.setProperty('--root-font-size', `${fontSize}px`);
		root.style.setProperty('--base-zoom-level', baseZoomLevel.toString());
	});

	$effect(() => {
		if (isMounted) {
			window.localStorage.setItem('kissQ.consoleFontSize', fontSize.toString());
		}
	});

	$effect(() => {
		if (!client && gameSerialized?.companionSessionID) {
			client = getAPIClient();
			fetchRemoteQuestions().then(() =>
				Toastify({ text: '問題をクラウドから同期しました', close: true }).showToast()
			);
		}
	});

	watch(
		() => historyDisplay.at(-1),
		(curr, prev) => {
			if (JSON.stringify(curr) === JSON.stringify(prev)) {
				return;
			}

			correctAnswererInput = !curr
				? null
				: curr.entry.type === 'maru'
					? curr.entry.attendantID
					: curr.entry.type === 'through'
						? THROUGH
						: correctAnswererInput;

			starInput = !curr ? false : curr.entry.type === 'add-star';
		}
	);

	onMount(() => {
		import('kisscsvimport');

		const stored = window.localStorage.getItem('questions');
		if (stored) {
			rawQuestions = JSON.parse(stored);
		}

		fontSize = Number(window.localStorage.getItem('kissQ.consoleFontSize') ?? fontSize);
		updateBrowserZoom();

		timeElapsed = getTimeElapsedString(gameStartedAt);
		const updateTimeTimer = setInterval(() => {
			timeElapsed = getTimeElapsedString(gameStartedAt);
		}, 1000);

		window.addEventListener('message', processWindowMessage);
		window.addEventListener('keydown', processKeyboardInput);
		window.addEventListener('keydown', hookZoomKeyboardShortcut, { passive: false });
		window.addEventListener('resize', updateBrowserZoom);

		const timer = setInterval(() => postMessage({ command: 'ping' }), 1000);

		const syncCheckTimer = setInterval(() => {
			isSyncAlive = Date.now() - lastSyncedTime < 5000;
		}, 1000);

		isMounted = true;

		return () => {
			window.removeEventListener('message', processWindowMessage);
			window.removeEventListener('keydown', processKeyboardInput);
			window.removeEventListener('keydown', hookZoomKeyboardShortcut);
			window.removeEventListener('resize', updateBrowserZoom);
			clearInterval(updateTimeTimer);
			clearInterval(timer);
			clearInterval(syncCheckTimer);
		};
	});

	function updateBrowserZoom() {
		baseZoomLevel = window.outerWidth / window.innerWidth;
	}

	function hookZoomKeyboardShortcut(event: KeyboardEvent) {
		if (!(event.ctrlKey || event.metaKey)) {
			return;
		}

		switch (event.key) {
			case '+':
			case ';':
			case '=':
				fontSize = Math.min(fontSize + 1, 40);
				break;
			case '0':
				fontSize = 16;
				break;
			case '-':
				fontSize = Math.max(fontSize - 1, 1);
				break;
			default:
				return;
		}

		event.preventDefault();
	}

	async function onImport(questions: ImportedQuestion[]) {
		rawQuestions = [qZero, ...questions.map((q) => ({ ...q, slashOffset: undefined }))];
		window.localStorage.setItem('questions', JSON.stringify(rawQuestions));

		if (rawQuestions.length < currentIndex + 1) {
			currentIndex = 0;
		} else {
			showQuestion(currentIndex, false);
		}

		if (gameSerialized?.companionSessionID && client) {
			console.log(
				await (
					await client.api.questions.$put({
						json: {
							sessionID: gameSerialized.companionSessionID,
							questions
						}
					})
				).json()
			);

			fetchRemoteQuestions().then(() =>
				Toastify({ text: '問題をクラウドに同期しました', close: true }).showToast()
			);
		}
	}

	function getSameSeatAttendantIDs(ai: AttendantID) {
		return new Set(
			latestAttendants
				.map((att, ai) => ({ ...att, ai }))
				.filter(
					({ team, seat }) =>
						team === latestAttendants[ai].team && seat === latestAttendants[ai].seat
				)
				.map(({ ai }) => ai)
		);
	}

	function isSeatLost(ai: AttendantID) {
		const sameSeatAttendantIDs = getSameSeatAttendantIDs(ai);
		return (
			battleMode === 'team' &&
			currentState?.attendants.some(
				(att, ai) => sameSeatAttendantIDs.has(ai) && att.life === 'lost'
			)
		);
	}

	function clamp(value: number, min: number = 0, max: number = 100) {
		return Math.min(Math.max(value, min), max);
	}
</script>

<svelte:head>
	<title>操作盤 - kissQ</title>
</svelte:head>

{#if showComponents.operation || showComponents.history}
	<header
		class="console"
		class:show-keyboard={isKeyboardEnabled}
		class:without-questions={!showComponents.questions}
	>
		{#if showComponents.operation}
			<div>
				<button
					class="labeled"
					data-label="Z"
					disabled={history.length === 0}
					onclick={() => postMessage({ command: 'clickUndo' })}
				>
					元に戻す
				</button>
				<button
					class="labeled"
					class:blink={currentState?.attendants.some(
						({ yasuCount, rule: { yasuMode, yasuPerBatsu } }) =>
							yasuCount === 'next' && (yasuMode !== 'constant' || yasuPerBatsu > 0)
					)}
					data-label="X"
					onclick={() => postMessage({ command: 'clickThrough' })}
				>
					スルー
				</button>
				<button
					class="labeled"
					data-label="C"
					disabled={history.length === 0}
					onclick={() => {
						if (confirm('リセットしてよろしいですか？')) {
							postMessage({ command: 'clickReset' });
						}
					}}
				>
					全員リセット
				</button>
				<button
					class="labeled"
					data-label="V"
					onclick={() => {
						let name = prompt('プレイヤーの名前を入力してください');
						if (name) {
							postMessage({ command: 'addAttendant', name });
						}
					}}
				>
					プレイヤー追加
				</button>
				<button
					class="labeled"
					data-label="B"
					onclick={() => {
						(battleMode === 'single' ? ruleEditDialog : ruleTeamEditDialog)
							.open(rules)
							.then((newRules) => {
								if (newRules) {
									postMessage({
										command: 'updateRules',
										rules: newRules,
										doClear:
											history.length > 0 &&
											confirm(
												'全員のスコアのリセットも行いますか？\n\n※ しない場合、トロフィーが消えることなどがあります\n※ まだゲームの途中であれば無視してください'
											),
										resetGroups: 'keep'
									});
								}
							});
					}}
					{@attach tooltip(
						rules.length > 0
							? Rule.getActiveRulesText(
									rules.map((rule, i) => ({ rule, i })),
									battleMode
								) + chance
							: 'Loading...'
					)}
				>
					ルール編集
				</button>
			</div>
			{#if currentState && orderedAttendants}
				<div>
					{#each orderedAttendants as { att, ai, ord: ord2 }, ord (ai)}
						<div
							class={[
								'attendant',
								{
									'answerer-1st': answerers[(buttonMapping[ai] ?? 0) - 1]?.currentRank === 1,
									'answerer-2nd':
										(wasedashikiMode === 'endless' || wasedashikiMode === 'double') &&
										answerers[(buttonMapping[ai] ?? 0) - 1]?.currentRank === 2,
									'answerer-late':
										wasedashikiMode === 'endless' &&
										answerers[(buttonMapping[ai] ?? 0) - 1]?.currentRank === 'late',
									'drop-target': dropTarget === ord
								}
							]}
							animate:flip={{ duration: 500 }}
							bind:this={attendantElements[ai]}
							role="listitem"
							ondragstart={() => {
								if (isDragAvailable) {
									isDragging = AttendantID(ord);
								}
							}}
							ondragover={(event) => {
								if (isDragAvailable) {
									event.preventDefault();
									dropTarget = AttendantID(ord);
								}
							}}
							ondragend={() => {
								if (isDragAvailable) {
									onDragEnd();
								}
							}}
							style:opacity={isDragging === ord ? 0.25 : 1}
							draggable={isDragAvailable}
						>
							{#if isDragAvailable}
								<span class="drag-handle">⠿</span>
							{/if}

							{#if activeRules.length > 1}
								<select
									bind:value={currentState.attendants[ai].group}
									oninput={(event) => {
										const newGroup = Number.parseInt((event.target as HTMLSelectElement).value);
										if (
											history.length > 0 &&
											rules[currentState!.attendants[ai].group].mode !== rules[newGroup].mode
										) {
											Toastify({
												text: 'ゲーム途中でルールモードが変わる危険な変更です。ぶっ壊れたら元に戻してください。',
												close: true
											}).showToast();
										}
									}}
									onchange={() =>
										postMessage({
											command: 'updateAttendant',
											attendantID: ai,
											diff: { group: currentState!.attendants[ai].group }
										})}
								>
									{#each activeRules as { i } (i)}
										<option value={i}>
											{getGroupSymbol(i)}
											{#if history.length > 0 && rules[currentState.attendants[ai].group].mode !== rules[i].mode}
												⚠️
											{/if}
										</option>
									{/each}
								</select>
							{/if}

							{#if att.life !== 'removed'}
								{#if battleMode === 'team' && teams}
									<div
										class="team-name"
										style:background={`hsl(${(360 / teams.length) * latestAttendants[ai].team}, 90%, 40%)`}
									>
										{teams[latestAttendants[ai].team].name || `T-${latestAttendants[ai].team + 1}`}
									</div>
									<div class="seat-number {latestAttendants[ai].seat % 2 === 0 ? 'even' : 'odd'}">
										{latestAttendants[ai].seat + 1}
									</div>
								{/if}
								<input
									value={att.name}
									placeholder={`${ai + 1}P`}
									onkeyup={(event) => {
										const newName = (event.target as HTMLInputElement).value;
										postMessage({
											command: 'updateAttendant',
											attendantID: ai,
											diff: { name: newName }
										});
									}}
									ondblclick={() => {
										const newNickname = prompt(
											'プレイヤーのニックネームを入力してください',
											att.nickname
										);
										if (newNickname != null) {
											postMessage({
												command: 'updateAttendant',
												attendantID: ai,
												diff: { nickname: newNickname }
											});
										}
									}}
								/>
								{#if att.isLizhi}
									{#if att.isLoseLizhi}
										<span class="lizhi" transition:fade>ダブルリーチ</span>
									{:else}
										<span class="lizhi" transition:fade>リーチ</span>
									{/if}
								{:else if att.isLoseLizhi}
									<span class="lizhi" transition:fade>
										{#if battleMode === 'team'}封鎖リーチ{:else}失格リーチ{/if}
									</span>
								{/if}
								{#if battleMode === 'single'}
									<span class="score">
										{#if att.rule.mode === 'marubatsu'}
											{att.maruCount}〇{att.batsuCount}×
										{:else if att.rule.mode === 'score' || att.rule.mode === 'survival' || att.rule.mode === 'MbyN'}
											{att.score} pt{#if att.score !== 1}s{/if}
										{/if}
									</span>
								{/if}
								{#if att.life === 'won'}
									<span class="won" transition:fade>勝ち</span>
								{:else if att.life === 'lost' || isSeatLost(ai)}
									<span class="lost" transition:fade>
										{#if battleMode === 'team'}封鎖{:else}失格{/if}
									</span>
								{:else if att.yasuDisplay > 0}
									{#if att.yasuCount === 'next'}次{/if}{att.yasuDisplay}休
								{:else}
									<div class="btn-wrapper">
										<button
											class="labeled"
											data-label={Keys[ord2]?.[0] || undefined}
											onclick={() => postMessage({ command: 'clickMaru', attendantID: ai })}
										>
											O
										</button>

										{#if effect2Name}
											<button
												onclick={() => postMessage({ command: 'clickEffect2', attendantID: ai })}
											>
												2O
											</button>
										{/if}
										{#if effect3Name}
											<button
												onclick={() => postMessage({ command: 'clickEffect3', attendantID: ai })}
											>
												3O
											</button>
										{/if}

										<button
											class="labeled"
											data-label={Keys[ord2]?.[1] || undefined}
											onclick={() => postMessage({ command: 'clickBatsu', attendantID: ai })}
										>
											X
										</button>

										{#if starName}
											<button
												onclick={() => postMessage({ command: 'clickStar', attendantID: ai })}
											>
												★
											</button>
										{/if}
									</div>
								{/if}

								{#if previousTrophyGetters?.includes(ai)}
									<div
										class="previous-trophy"
										transition:fade
										{@attach tooltip('直前のゲームで勝ち抜けています')}
									>
										🏆
									</div>
								{/if}
							{/if}
							<span class="nickname {battleMode === 'team' && teams ? 'with-team' : ''}">
								{att.nickname}
							</span>
						</div>
					{:else}
						{#if !isSyncAlive}
							メイン画面からの通信が来ていません……
						{/if}
					{/each}
					{#if isDragAvailable}
						<div
							class="dummy-drop-target"
							class:drop-target={dropTarget === orderedAttendants.length}
							role="listitem"
							ondragover={(event) => {
								event.preventDefault();
								dropTarget = AttendantID(orderedAttendants.length);
							}}
							ondragend={onDragEnd}
						></div>
					{/if}
				</div>
			{/if}
		{/if}

		{#if showComponents.history}
			<div>
				<button
					onclick={() => (showQuestionCount = !showQuestionCount)}
					class="question-count"
					{@attach tooltip('問題数の表示/非表示')}
				>
					Next: Q{showQuestionCount ? currentState?.questionCount : '???'}
					{#if rules[0]?.questionLimit != null}
						/ {rules[0].questionLimit}
					{/if}
				</button>
				{#if battleMode === 'single'}
					全{latestAttendants.length}人（勝 {currentState?.attendants.filter(
						(a) => a.life === 'won'
					).length ?? 0}人・失 {currentState?.attendants.filter((a) => a.life === 'lost').length ??
						0}人）
				{:else}
					全{teams?.length}チーム（勝 {currentState?.teams.filter((a) => a.teamLife === 'won')
						.length ?? 0}チーム・負 {currentState?.teams.filter((a) => a.teamLife === 'lost')
						.length ?? 0}チーム）
				{/if}
				<div class="timer">
					{timeElapsed}
					<button
						{@attach tooltip('ゲーム開始時刻をリセット')}
						onclick={() => postMessage({ command: 'resetStartTime' })}
					>
						Reset
					</button>
					<button
						class:disabled={!gameSerialized?.companionSessionID}
						onclick={() => {
							if (gameSerialized?.companionSessionID) {
								showTimer = !showTimer;
							} else {
								Toastify({ text: 'コンパニオンモードが無効です', close: true }).showToast();
							}
						}}
						{@attach tooltip(`プログレスバーを${showTimer ? '非表示' : '表示'}`)}
					>
						Progress
					</button>
				</div>
				<div class="history-wrapper">
					{#each historyDisplay as { entry, text }, i (entry.uid)}
						<div
							class={['history-entry', entry.type]}
							in:slide={{ axis: 'x', delay: i === 0 ? 0 : 300, duration: 100 }}
							animate:flip
						>
							{text}
						</div>
					{/each}
					{#if rules[0]?.questionLimit != null && (currentState?.questionCount ?? 0) > rules[0].questionLimit}
						<div class="history-entry finished" in:slide={{ axis: 'x', delay: 300, duration: 100 }}>
							問題終了
						</div>
					{/if}
				</div>
			</div>

			{#if showTimer}
				<div class="timer-wrapper" transition:fade>
					<div>
						<button
							{@attach tooltip('ゲーム開始時刻をリセット')}
							onclick={() => postMessage({ command: 'resetStartTime' })}
						>
							{gameStartedAt.toLocaleTimeString('ja-JP')}
						</button>
					</div>
					<div class="timer-bar">
						<div
							class="timer-bar-inner"
							style:width={clamp(
								((SvelteDate.now() - gameStartedAt.getTime()) /
									((timeTarget?.getTime() ?? Infinity) - gameStartedAt.getTime())) *
									100
							) + '%'}
						></div>
					</div>
					<div>
						<input type="time" bind:value={timeTargetString} />
					</div>

					<div>
						{rawQuestions.filter((q) => q.shown).length}問表示済
					</div>
					<div class="timer-bar">
						<div
							class="timer-bar-inner"
							style:width={clamp(
								(rawQuestions.filter((q) => q.shown).length / (rawQuestions.length - 1)) * 100
							) + '%'}
						></div>
					</div>
					<div>{rawQuestions.length - 1}問</div>
				</div>
			{/if}
		{/if}
	</header>
{/if}

{#if showComponents.questions}
	<main class="console">
		<table>
			<tbody>
				{#each questions as { id, question, answer, comment, media, shown, correctAnswerer, slashOffset, likedBy } (question + id)}
					<tr class:current={id === currentIndex} class:shown>
						<td
							rowspan={1 +
								(comment || media || (likedBy?.length ?? 0) > 0 ? 1 : 0) +
								(gameSerialized?.companionSessionID && id > 0 ? 1 : 0)}
							class="question-header"
						>
							{id}.
							<button
								{@attach gameSerialized?.companionSessionID
									? tooltip('問題を画面に表示（ローカルのみ）')
									: tooltip('問題を画面に表示')}
								onclick={() => showQuestion(id)}
							>
								表示
							</button>
							<button
								class="edit-button"
								{@attach gameSerialized?.companionSessionID
									? tooltip('問題を編集（ローカルのみ）')
									: tooltip('問題を編集')}
								onclick={() => editQuestion(id)}
							>
								編集
							</button>
						</td>
						<td class:error={!question?.trim?.()}>
							{#each splitQuestion(question, slashOffset) as { c, next, kind, slash }, i (i)}
								<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
								<span
									class="char kind-{kind}"
									class:slash={slash === 'before' || slash === 'on'}
									{@attach rawQuestions[id].slashOffset === i
										? tooltip('削除', { placement: 'right' })
										: charPopup(c, next)}
									onclick={() => {
										if (rawQuestions[id].slashOffset === i) {
											rawQuestions[id].slashOffset = undefined;
										} else {
											rawQuestions[id].slashOffset = i;
										}
									}}
								>
									{c}
								</span>
							{/each}
						</td>
						<td class:error={!answer?.trim?.()}>
							{answer}
						</td>
					</tr>

					{#if comment || media || (likedBy?.length ?? 0) > 0}
						<tr class:current={id === currentIndex} class:shown>
							<td colspan="2" class="comment">
								<small>
									{comment}
									{#if media}
										<span class="media-indicator">{media.type}</span>
									{/if}

									{#if likedBy && likedBy.length > 0}
										<br />
										Liked by
										<span style=" font-weight: bold;color: red;">
											{#each Object.entries(collapseArray(likedBy)) as [user, count], i (user)}
												{#if i > 0}
													,
												{/if}
												{user}
												{#if count > 1}
													× {count}
												{/if}
											{/each}
										</span>
									{/if}
								</small>
							</td>
						</tr>
					{/if}

					{#if gameSerialized?.companionSessionID && id > 0}
						<tr class="companion">
							<td colspan="2">
								<div>
									<div>{correctAnswerer === THROUGH ? 'スルー' : correctAnswerer}</div>
									<div class="spacer"></div>
									<select bind:value={correctAnswererInput}>
										<option value={null}>正解者未設定</option>
										<option value={THROUGH}>スルー</option>
										{#each orderedAttendants ?? [] as { att, ai } (ai)}
											<option value={ai}>
												{att.name || `プレイヤー${ai + 1}`}が正解
											</option>
										{/each}
									</select>

									{#if starName}
										<label>
											<input type="checkbox" bind:checked={starInput} /> ★
										</label>
									{/if}

									<button
										class:shown
										{@attach tooltip('ローカル & クラウド')}
										onclick={() => showQuestion(id, true)}
									>
										{#if shown}
											✔︎ 表示済
										{:else}
											表示する
										{/if}
									</button>
								</div>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	</main>
{/if}

<footer class="console" class:show-keyboard={isKeyboardEnabled}>
	<button
		onclick={(event) => {
			if (event.shiftKey) {
				if (confirm('問題を初期化します。よろしいですか？')) {
					rawQuestions = [qZero];
					window.localStorage.removeItem('questions');
				}
			} else {
				csvImportDialogOpen = true;
			}
		}}>問読込</button
	>
	<button
		class="labeled"
		data-label="N"
		disabled={currentIndex === 0}
		{@attach !!gameSerialized?.companionSessionID && tooltip('ローカルのみ')}
		onclick={() => showQuestion(currentIndex - 1)}
	>
		← 前問
	</button>
	<button
		class="labeled"
		data-label="M"
		disabled={currentIndex === questions.length - 1}
		{@attach !!gameSerialized?.companionSessionID && tooltip('ローカルのみ')}
		onclick={() => showQuestion(currentIndex + 1)}
	>
		次問 →
	</button>
	<button onclick={() => postMessage({ command: 'toggleQuestionWindow' })}>問表示</button>
	<button onclick={() => postMessage({ command: 'toggleWinner' })}>表彰</button>
	<button
		{@attach tooltip(
			'全体メンバーリストの中から選択した何人かだけでゲームを行うことができます。大会にべんり！！！'
		)}
		onclick={() => {
			postMessage({ command: 'activateConventionAssist' });
			showConventionAssist = showConventionAssist === 'none' ? 'full' : 'none';
		}}
	>
		大会アシスト{#if showConventionAssist !== 'none'}を非表示に{/if}
	</button>
	<button
		disabled={!gameSerialized?.companionSessionID}
		onclick={() => postMessage({ command: 'toggleQRCode' })}
	>
		QR表示
	</button>
	<button disabled={!gameSerialized?.companionSessionID} onclick={(e) => fetchRemoteQuestions()}>
		クラウドから同期
	</button>
	<button
		disabled={!gameSerialized?.companionSessionID}
		onclick={() => {
			const search = new URLSearchParams(location.search);
			search.set('session', gameSerialized?.companionSessionID ?? '');
			search.set('gameIDs', JSON.stringify(gameIDs));
			search.set('attendants', JSON.stringify(latestFullAttendants));
			search.set('hideBatsu', String(rules[0].batsu === 0));
			if (starName) {
				search.set('starName', starName);
			}
			window.open(`./records?${search}`, 'records');
		}}
	>
		記録集 ({gameIDs.length})
	</button>
	<button
		disabled={!gameSerialized?.companionSessionID || !client}
		onclick={async () => {
			if (
				gameSerialized?.companionSessionID &&
				client &&
				window.confirm('問題の表示状況・いいねをリセットします。よろしいですか？')
			) {
				await client.api.question.reset.$post({
					json: { sessionID: gameSerialized.companionSessionID }
				});
				void fetchRemoteQuestions();
			}
		}}
	>
		コンパニオンリセット
	</button>

	<div class="spacer"></div>

	<button
		popovertarget="other-menu"
		class="other-menu-button"
		onclick={() => setTimeout(() => (document.getElementById('other-menu')!.scrollTop = 0), 100)}
		{@attach tooltip('その他の操作を表示します。')}
	>
		⋮
	</button>
</footer>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div popover id="other-menu" role="menu" tabindex="-1">
	<h3>表示設定</h3>
	<label class="menu-item">
		プレイヤーの表示順
		<select bind:value={order} disabled={battleMode === 'team'}>
			<option value="added">追加順</option>
			<option value="same">画面と同じ</option>
			<option value="reverse">画面の逆順</option>
		</select>
	</label>
	<label class="menu-item">
		<div>
			フォントサイズ
			<small>
				{#if isMacOS}
					（⌘＋ / ⌘−）
				{:else}
					（Ctrl + ＋ / Ctrl + −）
				{/if}
			</small>
		</div>
		<input type="number" bind:value={fontSize} min="1" max="40" />
	</label>
	<div class="menu-item subitems">
		<div class="subitems-left">表示要素</div>
		<div class="subitems-right">
			<label>
				<input type="checkbox" bind:checked={showComponents.operation} />
				点数操作・進行
			</label>
			<label>
				<input type="checkbox" bind:checked={showComponents.history} />
				操作履歴
			</label>
			<label>
				<input type="checkbox" bind:checked={showComponents.questions} />
				問題表示
			</label>
		</div>
	</div>

	<h3>操作設定</h3>
	<button class:active={isKeyboardEnabled} onclick={() => (isKeyboardEnabled = !isKeyboardEnabled)}>
		キーボード操作：{isKeyboardEnabled ? '有効' : '無効'}
		<small>
			（を{isKeyboardEnabled ? '無効' : '有効'}に）
		</small>
	</button>

	<h3>かなりべんりな機能</h3>
	<button onclick={() => stateHistoryDialog.open()}>ステートの保存・復元🔒</button>
</div>

<ConventionAssist
	bind:this={conventionAssist}
	bind:show={showConventionAssist}
	bind:fullAttendants
	bind:games={conventionGames}
	{battleMode}
	{latestAttendants}
	{currentState}
	{teams}
	reset={() => postMessage({ command: 'clickReset' })}
	setAttendantList={(attendants) => postMessage({ command: 'setAttendantList', attendants })}
	setGameTitle={(title) => postMessage({ command: 'setGameTitle', title })}
	setRules={(rules) =>
		postMessage({ command: 'updateRules', rules, doClear: true, resetGroups: 'keep' })}
	toggleTotalStats={() => postMessage({ command: 'toggleTotalStats' })}
	updateAttendant={(attendantID, diff) =>
		postMessage({ command: 'updateAttendant', attendantID, diff })}
/>

<csv-import-dialog
	open={csvImportDialogOpen ? 'true' : undefined}
	onimport={({ detail }: CustomEvent<ImportedQuestion[]>) => onImport(detail)}
	onclose={() => (csvImportDialogOpen = false)}
	onkeydown={(e: KeyboardEvent) => e.stopPropagation()}
	role="dialog"
	tabindex="-1"
></csv-import-dialog>
<RuleEditDialog bind:this={ruleEditDialog} {apply} />
<RuleTeamEditDialog bind:this={ruleTeamEditDialog} {apply} />
<StateHistoryDialog bind:this={stateHistoryDialog} {gameSerialized} {buttonMapping} />
<EditQuestionDialog bind:this={editQuestionDialog} />

<style>
	input,
	select {
		font-size: 1.2em;
	}

	button {
		font-size: 1em;
	}

	header.console,
	main.console,
	footer.console {
		padding: 1em;
	}

	header.console {
		z-index: 100;
		box-shadow: 0 2px 5px #0004;

		&.without-questions {
			flex: 1;
			box-shadow: none;
		}
	}

	header.console > div {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5em;
		align-items: stretch;
		margin-bottom: 1em;

		button.blink {
			color: white;
			background-color: red;
			animation: blink-animation 0.5s ease infinite;
		}

		.spacer {
			flex-grow: 1;
		}

		.attendant {
			&:has(.lizhi) {
				box-shadow: 0 0 0.5em #0004;
			}

			.team-name {
				max-width: 4em;
				height: 1em;
				line-height: 1em;
				color: white;
				text-align: center;
				white-space: nowrap;
				user-select: none;
				text-fit: shrink;
			}

			.seat-number {
				width: 2em;
				margin: 0 auto;
				font-size: 0.6em;
				font-weight: bold;
				line-height: 1em;
				text-align: center;
				user-select: none;
				border: 1px solid #ccc;
				border-radius: 1em;

				&.even {
					background-color: #eee;
				}
				&.odd {
					color: white;
					background-color: #888;
					border-color: #666;
				}
			}

			.btn-wrapper {
				display: flex;
				flex-wrap: wrap;
				max-width: 5em;

				&:not(:has(:nth-child(3))) {
					flex-direction: column;
					align-items: center;
				}
			}
		}

		.lizhi,
		.won,
		.lost {
			text-align: center;
			border-radius: 1em;
		}

		.lizhi {
			position: absolute;
			top: -0.5em;
			left: -0.5em;
			padding: 0.5em 0;
			font-size: 0.75em;
			background: #dddd0e;
			writing-mode: vertical-rl;
		}
		.won {
			background: #7cfc00;
		}
		.lost {
			color: white;
			background: #ff4500;
		}

		.nickname {
			position: absolute;
			top: 0;
			left: -0.5em;
			font-size: 0.675em;
			writing-mode: vertical-rl;

			&.with-team {
				top: 2.5em;
			}
		}

		.previous-trophy {
			position: absolute;
			top: -0.5em;
			right: -0.25em;
			font-size: 1.2em;
		}

		.history-wrapper {
			display: flex;
			align-items: center;
			width: 100%;
			overflow-x: hidden;
		}

		&.timer-wrapper {
			display: grid;
			grid-template-columns: auto 1fr auto;

			.timer-bar {
				height: 1em;
				background-color: #ccc;
				border-radius: 0.5em;
				translate: 0 0.35em;
			}

			.timer-bar-inner {
				height: 100%;
				background-color: #00f;
				border-radius: 0.5em;
			}
		}
	}

	main.console {
		flex-grow: 1;
		overflow: auto;

		table {
			width: 100%;
			border-collapse: collapse;
		}

		tr:nth-child(odd) {
			background-color: #f0f0f0;
		}

		tr.shown {
			background: rgb(118 112 221 / 0.3);
		}

		tr.current {
			font-weight: bold;
			background-color: #ffff99;
		}

		.question-header {
			width: 3em;
			button {
				width: 100%;
			}
		}

		tr.companion {
			td > div {
				display: flex;
				gap: 0.5em;
				justify-content: flex-end;

				div {
					display: flex;
					align-items: center;
				}
			}

			button {
				width: 7em;
			}

			.shown {
				font-weight: bold;
				color: #dd2222;
			}

			&:not(:hover):has(.shown) select {
				opacity: 0.2;
			}
		}

		td {
			padding: 0.5em;
			vertical-align: top;
			border: 1px solid #ccc;

			&:first-child {
				text-align: right;
			}

			&.error {
				animation: errorFlash 0.5s ease-in-out infinite;
			}
		}

		.comment small {
			white-space: pre-wrap;
		}

		.char {
			&.kind-dimmed {
				font-style: normal;
				color: #888;
			}
			&.kind-proper {
				font-style: normal;
				color: #00f;
			}
			&.slash,
			&:hover {
				background-color: #ffcccc;
			}
		}

		.media-indicator {
			padding: 0.1em 0.5em;
			font-weight: bold;
			color: white;
			background-color: #966;
			border-radius: 0.5em;
		}

		label {
			display: flex;
			align-items: center;
		}

		button {
			font-size: 0.7em;
		}
	}

	footer.console {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25em;
		align-items: center;
		box-shadow: 0 -2px 5px #0004;

		button {
			font-size: 0.8em;
		}
	}

	.show-keyboard button.labeled[data-label] {
		position: relative;

		&:after {
			position: absolute;
			top: -0.5em;
			right: -1em;
			z-index: 1;
			display: block;
			min-width: 1em;
			padding: 0.2em 0.2em;
			font-family:
				'Lucida Sans', 'Lucida Sans Regular', 'Lucida Grande', 'Lucida Sans Unicode', Geneva,
				Verdana, sans-serif;
			line-height: 1;
			color: white;
			letter-spacing: 0.05em;
			content: attr(data-label);
			background: rgb(89 89 228);
			border-radius: 0.25em;
		}
	}

	.attendant {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.5em;

		.score {
			padding: 0 0.2em;
			font-size: 0.8em;
			color: white;
			text-align: center;
			background: black;
			border-radius: 0.5em;
		}

		&:nth-last-child(2) {
			anchor-name: --last-attendant;
		}

		input {
			flex-grow: 1;
			min-height: 1ch;
			max-height: 12ch;
			field-sizing: content;
			border-color: transparent;
			writing-mode: vertical-rl;
		}

		&:hover input {
			border-color: #888;
		}
	}

	.question-count {
		padding: 0 0.5em;
		margin: 0;
		&:hover,
		&:focus {
			box-shadow: none;
		}
	}

	.timer {
		display: flex;
		gap: 0.2em;
		align-items: center;
		padding: 0 0.3em;
		color: white;
		background-color: #333;
		border-radius: 0.3em;

		button {
			font-size: 0.7em;
			box-shadow: none;
		}
	}

	.answerer-1st {
		background-color: yellow;
		border: 3px solid orange !important;
		animation: answerer-1st-wrapper 0.3s ease infinite alternate;
	}

	.answerer-2nd {
		background-color: yellow;
		border: 3px solid orange !important;
	}

	.answerer-late {
		background-color: rgb(255 255 192);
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
		top: -25%;
		left: -18px;
		display: inline-block;
		height: 150%;
		pointer-events: none;
		content: '';
		border-right: 10px dashed red;
	}

	.drag-handle {
		color: #888;
		cursor: grab;
	}

	#other-menu {
		max-height: calc(var(--base-zoom-level, 1) * 80dvh);
		font-size: 1em;
	}

	.subitems {
		.subitems-right {
			display: flex;
			flex-direction: column;
			padding-top: 0.25em;
			font-size: 0.8em;

			label {
				padding-right: 2em;
			}
		}
	}

	@keyframes answerer-1st-wrapper {
		to {
			scale: 1.25;
		}
	}

	@keyframes errorFlash {
		0%,
		100% {
			background-color: transparent;
		}
		50% {
			background-color: #ffcccc;
		}
	}

	@keyframes blink-animation {
		to {
			opacity: 0.3;
		}
	}

	:global(dialog) {
		z-index: 1000;
		max-height: calc(var(--base-zoom-level, 1) * 90dvh);
	}

	:global(.toastify) {
		font-size: 1em;
	}

	:global(.char-popup) {
		font-size: 5em;
	}
</style>
