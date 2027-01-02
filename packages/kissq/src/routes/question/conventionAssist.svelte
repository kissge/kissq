<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import Toastify from 'toastify-js';

	import RuleEditDialog from '$lib/components/ruleEditDialog.svelte';
	import RuleTeamEditDialog from '$lib/components/ruleTeamEditDialog.svelte';
	import { loadConvention, saveConvention, type ConventionGame } from '$lib/conventionAssist';
	import {
		getAccessToken,
		getSpreadsheetURL,
		GoogleSheetsError,
		hasExistingValues,
		loadLinkedSpreadsheet,
		pickSpreadsheet,
		preloadLoginLibrary,
		readValues,
		saveLinkedSpreadsheet,
		writeValues,
		type LinkedSpreadsheet
	} from '$lib/googleSheets';
	import { defaultSingleRule, defaultTeamRule, Rule } from '$lib/rule';
	import { buildResults, FIRST_ATTENDANT_ROW, parseSheet, sheetTemplate } from '$lib/sheetTemplate';
	import { tooltip } from '$lib/tooltip.svelte';
	import { AttendantID, BrandedArray, FullAttendantID, TeamID, type DataOnly } from '$lib/types';
	import { getGroupSymbol, NotAvailable } from '$lib/utils';

	import type { Attendant } from '$lib/attendant';
	import type { GameState } from '$lib/state';
	import type { Team } from '$lib/team';

	let {
		show = $bindable(),
		fullAttendants = $bindable(),
		games = $bindable(),
		battleMode,
		latestAttendants,
		currentState,
		teams,
		reset,
		setAttendantList,
		setGameTitle,
		setRules,
		toggleTotalStats,
		updateAttendant
	}: {
		show: 'full' | 'half' | 'none';
		fullAttendants: BrandedArray<Attendant, FullAttendantID>;
		games: ConventionGame[];
		battleMode: 'single' | 'team';
		latestAttendants: BrandedArray<Attendant, AttendantID>;
		currentState: DataOnly<GameState> | undefined;
		teams: BrandedArray<Team, TeamID> | undefined;
		reset: () => void;
		setAttendantList: (attendants: BrandedArray<Attendant, AttendantID>) => void;
		setGameTitle: (title: string) => void;
		setRules: (rules: DataOnly<Rule>[]) => void;
		toggleTotalStats: () => void;
		updateAttendant: (attendantID: AttendantID, diff: { group?: number; name?: string }) => void;
	} = $props();

	let applyTarget = $state<number>();

	/** どちらのモードの保存内容を復元済みか。undefinedなら、まだ一度も開かれていない */
	let restoredMode = $state<'single' | 'team'>();
	let hasSaveFailed = false;

	let ruleEditDialog: ReturnType<typeof RuleEditDialog>;
	let ruleTeamEditDialog: ReturnType<typeof RuleTeamEditDialog>;

	let linkedSpreadsheet = $state<LinkedSpreadsheet>();
	let isAccessingSheet = $state(false);

	let gameInProgress = $derived(games.find((g) => g.status === 'in-progress'));

	let stats = $derived(
		fullAttendants.map((_, ai) =>
			games.reduce(
				(acc, game) => {
					if (game.status !== 'not-started' && game.attendantIDs.includes(ai)) {
						const cai = game.attendantIDs.indexOf(ai);
						const att =
							game.status === 'in-progress'
								? currentState!.attendants[cai]
								: game.state!.attendants[cai];

						// メイン画面が再読み込みされた直後などは、人数が足りないことがある
						// oxlint-disable-next-line typescript/no-unnecessary-condition
						if (!att) {
							return acc;
						}

						acc.competed++;

						if (battleMode === 'team') {
							acc.won += att.team!.teamLife === 'won' ? 1 : 0;
							acc.lost += att.team!.teamLife === 'lost' ? 1 : 0;
						} else {
							acc.won += att.life === 'won' ? 1 : 0;
							acc.lost += att.life === 'lost' ? 1 : 0;
						}
					}
					return acc;
				},
				{ competed: 0, won: 0, lost: 0 }
			)
		)
	);

	$effect(() => {
		if (show !== 'none' && currentState && restoredMode !== battleMode) {
			untrack(() => restore(currentState));
		}
	});

	$effect(() => {
		if (show !== 'none' && restoredMode && games.length === 0) {
			addGame();
		}
	});

	// 参加者やゲームのどこかが変わるたびに保存する
	$effect(() => {
		if (!restoredMode) {
			return;
		}

		try {
			saveConvention(restoredMode, { fullAttendants, games });
			hasSaveFailed = false;
		} catch (e) {
			console.error(e);

			if (!hasSaveFailed) {
				hasSaveFailed = true;
				Toastify({
					text: '大会アシストの内容をブラウザに保存できませんでした。このウィンドウを閉じると内容が失われます。',
					duration: -1,
					close: true
				}).showToast();
			}
		}
	});

	function restore(currentState: DataOnly<GameState>) {
		const stored = loadConvention(battleMode);
		fullAttendants = stored?.fullAttendants ?? BrandedArray<Attendant, FullAttendantID>([]);
		games = stored?.games ?? [];
		restoredMode = battleMode;

		// 進行中だったゲームが、今のメイン画面に表示されているものと同じかどうかを確かめる。
		// 違うまま終了すると、無関係な内容が結果として記録されてしまう
		const game = games.find(({ status }) => status === 'in-progress');

		if (game) {
			// 名前はメイン画面側で編集できるので、一部の違いは許容する
			const matchCount = game.attendantIDs.filter(
				(fai, cai) => currentState.attendants.at(cai)?.name === fullAttendants[fai].name
			).length;

			if (
				currentState.attendants.length < game.attendantIDs.length ||
				matchCount * 2 < game.attendantIDs.length
			) {
				game.status = 'not-started';
				Toastify({
					text: `進行中だった「${game.title || `ゲーム${games.indexOf(game) + 1}`}」がメイン画面に見つからないため、開始前の状態に戻しました。`,
					duration: 10000,
					close: true
				}).showToast();
			}
		}
	}

	function resetAll() {
		if (
			confirm(
				[
					'大会アシストの参加者リストと、全ゲームの設定・結果を消去します。',
					...(gameInProgress ? ['進行中のゲームの記録も失われます。'] : []),
					'この操作は取り消せません。よろしいですか？'
				].join('\n')
			)
		) {
			unlinkSpreadsheet();
			games = [];
			fullAttendants = BrandedArray<Attendant, FullAttendantID>([]);
		}
	}

	export async function attendantAddedCallback(attendant: Attendant) {
		// attendantsの更新より先に起きないようにちょっと待つ
		await new Promise((resolve) => setTimeout(resolve, 500));

		if (!restoredMode) {
			// 大会アシストを使っていない
			return;
		}

		fullAttendants.push(attendant);

		if (gameInProgress) {
			gameInProgress.attendantIDs.push(FullAttendantID(fullAttendants.length - 1));
		}
	}

	function addAttendant(name: string = '') {
		fullAttendants.push({
			name,
			group: 0,
			team: TeamID(0),
			seat: 0,
			trophyCount: 0,
			starCount: 0,
			totalScore: { maru: 0, batsu: 0 },
			manualOrder: fullAttendants.length
		});
	}

	function addGame(title: string = '') {
		games.push({
			status: 'not-started',
			title,
			attendantIDs: BrandedArray<FullAttendantID, AttendantID>([]),
			rules: [battleMode === 'single' ? defaultSingleRule : defaultTeamRule],
			state: undefined,
			teams: undefined,
			bonus: BrandedArray<number, FullAttendantID>([])
		});
	}

	async function editRule(gi: number) {
		applyTarget = gi;
		const game = games[gi];

		if (battleMode === 'team') {
			const result = await ruleTeamEditDialog.open(game.rules);

			if (result) {
				game.rules = result;
			}
		} else {
			const result = await ruleEditDialog.open(game.rules);

			if (result) {
				game.rules = result;
			}
		}
	}

	function apply(rules: Rule[], resetGroups: 'reset' | 'keep'): void {
		if (applyTarget === undefined) {
			NotAvailable();
		}

		games[applyTarget].rules = rules;

		if (resetGroups === 'reset') {
			games[applyTarget].attendantIDs.forEach((fai) => {
				fullAttendants[fai].group = 0;
			});
		} else {
			const removedIndices = rules.flatMap(({ isRemoved }, i) => (isRemoved ? [i] : []));
			games[applyTarget].attendantIDs.forEach((fai) => {
				const att = fullAttendants[fai];
				att.group = Math.max(0, att.group - removedIndices.filter((i) => i <= att.group).length);
			});
		}

		games[applyTarget].rules = rules.filter(({ isRemoved }) => !isRemoved);
	}

	onMount(() => {
		linkedSpreadsheet = loadLinkedSpreadsheet();
	});

	$effect(() => {
		if (linkedSpreadsheet) {
			// クリック後に読み込むとログイン画面がブロックされうるので、先に読み込んでおく。
			// 失敗した場合は、実際に使うときに再試行・エラー表示する
			preloadLoginLibrary().catch(() => {});
		}
	});

	function showSheetsError(e: unknown, fallbackMessage: string, duration?: number) {
		console.error(e);
		Toastify({
			text: e instanceof GoogleSheetsError ? e.message : fallbackMessage,
			duration,
			close: true
		}).showToast();
	}

	function unlinkSpreadsheet() {
		linkedSpreadsheet = undefined;
		saveLinkedSpreadsheet(undefined);
	}

	async function linkSpreadsheet() {
		if (!(await isUnlocked())) {
			Toastify({ text: '機能アンロックが必要です。', close: true }).showToast();
			return;
		}

		try {
			const picked = await pickSpreadsheet();

			if (picked) {
				linkedSpreadsheet = picked;
				saveLinkedSpreadsheet(picked);
			}
		} catch (e) {
			showSheetsError(e, 'Google Sheetsと連携できませんでした。');
		}
	}

	async function applyTemplate(linked: LinkedSpreadsheet) {
		isAccessingSheet = true;

		try {
			const accessToken = await getAccessToken();

			if (!accessToken) {
				// ログインがキャンセルされた
				return;
			}

			const sheetName = `「${linked.file.name}」の「${linked.sheet.title}」`;

			if (
				(await hasExistingValues(accessToken, linked, sheetTemplate)) &&
				!confirm(
					`${sheetName}には、テンプレを書き込む範囲にすでに入力があります。上書きしてよろしいですか？`
				)
			) {
				return;
			}

			await writeValues(accessToken, linked, sheetTemplate, 'USER_ENTERED');
			Toastify({
				text: `${sheetName}にテンプレを書き込みました。クリックで開きます。`,
				destination: getSpreadsheetURL(linked),
				newWindow: true,
				close: true
			}).showToast();
		} catch (e) {
			showSheetsError(e, 'テンプレを書き込めませんでした。');
		} finally {
			isAccessingSheet = false;
		}
	}

	async function importFromSheet(linked: LinkedSpreadsheet) {
		isAccessingSheet = true;

		try {
			const accessToken = await getAccessToken();

			if (!accessToken) {
				// ログインがキャンセルされた
				return;
			}

			const { attendantNames, gameTitles } = parseSheet(await readValues(accessToken, linked));

			if (attendantNames.length === 0) {
				throw new GoogleSheetsError(
					'参加者が見つかりませんでした。シートのA3から下に名前を入力してください。'
				);
			}

			const blankIndex = attendantNames.indexOf('');

			if (blankIndex !== -1) {
				// 詰めて取り込むと、結果を書き込むときに行がずれてしまう
				throw new GoogleSheetsError(
					`A${FIRST_ATTENDANT_ROW + blankIndex + 1}が空欄です。参加者は間を空けずに入力してください。`
				);
			}

			if (gameTitles.length === 0) {
				throw new GoogleSheetsError(
					'ゲームが見つかりませんでした。シートの1行目にゲーム名を入力してください。'
				);
			}

			if (
				!confirm(
					[
						`「${linked.file.name}」の「${linked.sheet.title}」から取り込みます。`,
						'',
						`【参加者】${attendantNames.length}人`,
						attendantNames.join('、'),
						'',
						`【ゲーム】${gameTitles.length}個`,
						...gameTitles.map((title, i) => `${i + 1}. ${title || '（名前なし）'}`),
						'',
						'既存の内容は全て消去されます。よろしいですか？'
					].join('\n')
				)
			) {
				return;
			}

			games = [];
			fullAttendants = BrandedArray<Attendant, FullAttendantID>([]);
			attendantNames.forEach((name) => addAttendant(name));
			gameTitles.forEach((title) => addGame(title));

			Toastify({
				text: `参加者${attendantNames.length}人、ゲーム${gameTitles.length}個を取り込みました。`,
				close: true
			}).showToast();
		} catch (e) {
			showSheetsError(e, 'シートから取り込めませんでした。');
		} finally {
			isAccessingSheet = false;
		}
	}

	/**
	 * 終了した全ゲームの結果をシートに書き込む
	 * @param isManual ボタンから実行されたか
	 */
	async function exportResults(
		linked: LinkedSpreadsheet,
		tokenPromise: Promise<string | undefined>,
		isManual: boolean
	) {
		isAccessingSheet = true;

		try {
			const accessToken = await tokenPromise;

			if (!accessToken) {
				if (isManual) {
					return;
				}

				throw new GoogleSheetsError(
					'Googleにログインしていないため、結果をシートに書き込めませんでした。「結果書込」ボタンでやり直せます。'
				);
			}

			const current = await readValues(accessToken, linked);
			const { values, conflicts } = buildResults(
				fullAttendants.map<string, true>(({ name }) => name),
				games.flatMap(({ status, state, title, attendantIDs, bonus }, index) =>
					status === 'finished' && state ? { index, title, attendantIDs, state, bonus } : []
				),
				games.map(({ title }) => title),
				current
			);

			if (conflicts.length > 0) {
				if (
					!confirm(
						[
							`「${linked.file.name}」の「${linked.sheet.title}」の次の内容が上書き・削除され、結果もアプリの内容に置き換わります。`,
							'',
							...conflicts,
							'',
							'よろしいですか？'
						].join('\n')
					)
				) {
					return;
				}
			}

			await writeValues(accessToken, linked, values, 'RAW');
			Toastify({ text: 'シートに結果を書き込みました。', close: true }).showToast();
		} catch (e) {
			showSheetsError(
				e,
				'シートに結果を書き込めませんでした。「結果書込」ボタンでやり直せます。',
				// 自動実行の失敗は見落とされやすいので、閉じるまで表示し続ける
				isManual ? undefined : -1
			);
		} finally {
			isAccessingSheet = false;
		}
	}

	async function finishGame() {
		const game = gameInProgress;
		const linked = game && linkedSpreadsheet;
		// ログイン画面がブロックされないように、クリック直後（最初のawaitより前）に呼ぶ
		const tokenPromise = linked && getAccessToken();
		// エラーはexportResultsで処理する
		tokenPromise?.catch(() => {});

		// リセットするとcurrentStateの人数が変わりうるので、先に結果を確定させる
		if (game) {
			game.state = currentState;
			game.teams = $state.snapshot(teams) as BrandedArray<Team, TeamID> | undefined;
			game.status = 'finished';
		}

		// リセット
		reset();
		// 一応非同期処理なのでちょっと待つ
		await new Promise((resolve) => setTimeout(resolve, 100));

		// 累計成績などを引き継ぐ
		if (game) {
			// ゲーム中に削除されたプレイヤーは、リセット後のlatestAttendantsには含まれない
			const remainingIDs = game.attendantIDs.filter(
				(_, cai) => game.state?.attendants.at(cai)?.life !== 'removed'
			);
			latestAttendants.forEach((att, i) => {
				if (i >= remainingIDs.length) {
					// 追加の通知が届いていないプレイヤー
					fullAttendants.push(att);
					game.attendantIDs.push(FullAttendantID(fullAttendants.length - 1));
					return;
				}

				const ai = remainingIDs[i];
				fullAttendants[ai] = { ...att, group: fullAttendants[ai].group };
			});
		}

		if (linked && tokenPromise) {
			// 書き込みを待たずに次のゲームを始められるように、awaitしない
			void exportResults(linked, tokenPromise, false);
		}
	}
</script>

{#if show !== 'none'}
	<dialog
		open
		closedby="any"
		class={`show-${show}`}
		transition:fly={{ y: 100 }}
		onclose={() => (show = 'half')}
	>
		{#if !restoredMode}
			<p>メイン画面からの情報を待っています……</p>
		{:else if fullAttendants.length === 0}
			<div class="welcome" in:fly={{ y: 100 }}>
				<div>
					<p>
						大会アシストを使うと、「参加者リスト（例えば大会の全参加者）」を作った上で、1ゲーム目（例えば1回戦）はそのうち一部が参加、2ゲーム目（例えば2回戦）はまた別の一部が参加、……のようなことが簡単にできます。
					</p>
					<p>
						早稲田式早押しボタンとの紐づけや累計正答・誤答数も消えずに次のゲームに引き継がれます。
					</p>
					<p>まずは参加者リストを用意しましょう。</p>
					<button
						onclick={() => {
							fullAttendants = latestAttendants as unknown as BrandedArray<
								Attendant,
								FullAttendantID
							>;
						}}
					>
						現在のメイン画面のプレイヤーリスト（{latestAttendants.length}人）をコピーして開始する
					</button>
					<button
						onclick={() => {
							fullAttendants = BrandedArray<Attendant, FullAttendantID>([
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
						}}
					>
						空の参加者リストで開始する
					</button>
				</div>
			</div>
		{:else}
			{#if show === 'full'}
				<div
					class="assist-table"
					in:fly={{ y: 100 }}
					style:grid-template-rows={`auto repeat(${fullAttendants.length}, auto) 1fr auto`}
					style:grid-template-columns={`auto repeat(${games.length}, auto) 1fr auto`}
				>
					<!-- Header (left) -->
					<div class="header-left header-top"></div>
					{#each fullAttendants as attendant, ai (ai)}
						<div
							class="header-left"
							{@attach tooltip('ここでも、複数行をペーストすると一括入力ができます')}
						>
							<input
								bind:value={attendant.name}
								type="text"
								placeholder="プレイヤー{ai + 1}"
								ondblclick={() => {
									const value = prompt(
										'プレイヤーのニックネームを入力してください',
										attendant.nickname
									);
									if (value === null) {
										return;
									} else if (!value) {
										attendant.nickname = undefined;
									} else {
										attendant.nickname = value;
									}
								}}
								onchange={() => {
									if (gameInProgress) {
										const cai = gameInProgress.attendantIDs.indexOf(FullAttendantID(ai));
										if (cai !== -1) {
											updateAttendant(cai, { name: attendant.name });
										}
									}
								}}
								onpaste={(event) => {
									const text = (event.clipboardData?.getData('text') || '').trim();
									const lines = text.split(/[\r\n]+/);
									if (lines.length >= 2) {
										event.preventDefault();
										lines.forEach((line, i) => {
											if (ai + i < fullAttendants.length) {
												fullAttendants[FullAttendantID(ai + i)] = {
													name: line,
													group: 0,
													team: TeamID(0),
													seat: 0,
													trophyCount: 0,
													starCount: 0,
													totalScore: { maru: 0, batsu: 0 },
													manualOrder: fullAttendants[FullAttendantID(ai + i)].manualOrder
												};
											} else {
												addAttendant(line);
											}
										});
									}
								}}
								onkeyup={(event) => {
									if (event.key === 'Enter' && ai === fullAttendants.length - 1) {
										addAttendant();
										setTimeout(() => {
											document
												.querySelector<HTMLInputElement>(
													`.assist-table .header-left:nth-child(${fullAttendants.length + 1}) input`
												)
												?.focus();
										}, 10);
									}
								}}
							/>
							<div class="nickname">{attendant.nickname}</div>
						</div>
					{/each}
					<div class="header-left filler"></div>
					<div class="header-left footer-bottom">
						<button onclick={() => addAttendant()}>プレイヤーを追加</button>
					</div>

					<!-- Body (right)-->
					{#each games as game, gi (gi)}
						{@const state = game.status === 'in-progress' ? currentState! : game.state}
						{@const atts =
							game.status === 'finished'
								? game.attendantIDs.map((fai) => fullAttendants[fai])
								: latestAttendants}
						{@const _teams = game.status === 'finished' ? game.teams : teams}

						<!-- Header (top) -->
						<div class="header-top">
							<div>
								<!--全選択-->
								{#if game.status === 'not-started'}
									<input
										type="checkbox"
										checked={game.attendantIDs.length === fullAttendants.length}
										indeterminate={game.attendantIDs.length > 0 &&
											game.attendantIDs.length < fullAttendants.length}
										onchange={() => {
											if (game.attendantIDs.length === fullAttendants.length) {
												game.attendantIDs = BrandedArray<FullAttendantID, AttendantID>([]);
											} else {
												game.attendantIDs = fullAttendants.map<AttendantID>((_, i) =>
													AttendantID(i)
												) as unknown as BrandedArray<FullAttendantID, AttendantID>;
											}
										}}
										{@attach tooltip('全選択・全選択解除')}
									/>
								{/if}
								<input
									bind:value={game.title}
									type="text"
									placeholder="ゲーム{gi + 1}"
									onchange={() => {
										if (game.status === 'in-progress') {
											setGameTitle(game.title);
										}
									}}
								/>
							</div>

							<div class="rules">
								<div class="rule-text">
									{Rule.getActiveRulesText(
										game.rules.flatMap((rule, i) => (rule.isRemoved ? [] : { rule, i })),
										battleMode
									)}
								</div>

								{#if game.status === 'not-started'}
									<button onclick={() => editRule(gi)}>編集</button>
								{/if}
							</div>
						</div>

						<!-- Body -->
						{#each fullAttendants, fai (fai)}
							<div>
								{#if game.status === 'not-started'}
									{@const att = fullAttendants[FullAttendantID(fai)]}
									<label>
										<input type="checkbox" bind:group={game.attendantIDs} value={fai} /> 参加
									</label>

									{#if game.rules.length > 1}
										&nbsp;
										<select bind:value={att.group}>
											{#each game.rules as rule, ri (ri)}
												{#if !rule.isRemoved}
													<option value={ri}>{getGroupSymbol(ri)}</option>
												{/if}
											{/each}
										</select>
									{/if}
								{:else if game.attendantIDs.includes(FullAttendantID(fai)) && state && game.attendantIDs.indexOf(FullAttendantID(fai)) < state.attendants.length}
									{@const cai = AttendantID(game.attendantIDs.indexOf(FullAttendantID(fai)))}
									{@const att = state.attendants[cai]}
									{@const ti = (
										game.status === 'in-progress'
											? latestAttendants
											: game.attendantIDs.map((fai) => fullAttendants[fai])
									)[cai].team}

									{#if battleMode === 'single'}
										{#if att.life === 'won'}
											<span class="life won">{state.ranks[cai]}位</span>
										{:else if att.life === 'lost'}
											<span class="life lost">{state.ranks[cai]}位</span>
										{:else if game.status === 'finished'}
											<span class="life">{state.ranks[cai]}位</span>
										{/if}

										{#if att.rule.mode === 'marubatsu'}
											{att.maruCount}◯{att.batsuCount}×
										{:else}
											{att.score} pt{#if att.score !== 1}s{/if}
										{/if}
									{:else}
										{#if att.team?.teamLife === 'won'}
											<span class="life won">{state.teamRanks[ti]}位</span>
										{:else if att.team?.teamLife === 'lost'}
											<span class="life lost">{state.teamRanks[ti]}位</span>
										{:else if game.status === 'finished'}
											<span class="life">{state.teamRanks[ti]}位</span>
										{/if}

										<span
											class="team-name"
											style:background={`hsl(${(360 / (_teams?.length ?? 0)) * atts[cai].team}, 90%, 40%)`}
										>
											{_teams ? _teams[ti].name || `チーム${ti + 1}` : '???'}
										</span>

										{att.team?.teamScore} pt{#if att.team?.teamScore !== 1}s{/if}
									{/if}

									{#if game.bonus[FullAttendantID(fai)]}
										<a
											href="./"
											class="bonus"
											onclick={(event) => {
												event.preventDefault();
												const newValue = prompt(
													'ボーナス点を入力してください',
													String(game.bonus[FullAttendantID(fai)])
												);
												if (newValue !== null) {
													game.bonus[FullAttendantID(fai)] = Number(newValue);
												}
											}}
											{@attach tooltip('クリックでボーナス点を編集')}
										>
											ボ{game.bonus[FullAttendantID(fai)]}
										</a>
									{/if}
								{/if}
							</div>
						{/each}

						<!-- Footer (bottom) -->
						<div class="filler"></div>
						<div class="footer-bottom">
							{#if game.status === 'not-started'}
								<button
									class:disabled={game.attendantIDs.length === 0 ||
										battleMode !== game.rules[0].battleMode}
									onclick={async () => {
										if (game.attendantIDs.length === 0) {
											Toastify({ text: '参加者を選んでください。', close: true }).showToast();
											return;
										}

										if (battleMode !== game.rules[0].battleMode) {
											Toastify({
												text: 'チーム戦と個人戦がミックスされてよくわからない状況です。',
												close: true
											}).showToast();
											return;
										}

										await finishGame();

										// 新しい設定を送信
										setAttendantList(
											game.attendantIDs.map((fai) => {
												const attendant = fullAttendants[fai];

												if (!attendant.name) {
													attendant.name = `プレイヤー${fai + 1}`;
												}

												if (attendant.group >= game.rules.length) {
													attendant.group = game.rules.length - 1;
												}

												return attendant;
											})
										);
										setRules(game.rules);
										setGameTitle(game.title);

										// 一応非同期処理なのでちょっと待つ
										await new Promise((resolve) => setTimeout(resolve, 100));
										game.status = 'in-progress';

										setTimeout(() => {
											show = 'half';
										}, 1000);
									}}
								>
									{game.attendantIDs.length}名でゲームを開始
								</button>
							{:else if game.status === 'in-progress'}
								進行中&nbsp;
								<button onclick={finishGame}>終了</button>
							{:else if game.status === 'finished'}
								終了
							{/if}
						</div>
					{/each}

					<!-- Footer (right) -->
					<div class="header-top filler"></div>
					{#each fullAttendants, fai (fai)}
						<div class="filler"></div>
					{/each}
					<div class="filler"></div>
					<div class="footer-bottom filler"></div>

					<div class="header-top footer-right">
						<button onclick={() => addGame()}> ゲームを追加 </button>
					</div>
					{#each fullAttendants, fai (fai)}
						<div class="footer-right">
							{stats[FullAttendantID(fai)].competed}<i>戦</i>{stats[FullAttendantID(fai)].won}<i
								>勝</i
							>
							{stats[FullAttendantID(fai)].lost}<i>失格</i>
						</div>
					{/each}
					<div class="filler footer-right"></div>
					<div class="footer-bottom footer-right"></div>
				</div>
			{/if}

			<div class="toolbar">
				<button
					disabled={!!gameInProgress}
					onclick={() => {
						setAttendantList(fullAttendants as unknown as BrandedArray<Attendant, AttendantID>);
						toggleTotalStats();
					}}
				>
					通算成績表示
				</button>

				<select
					disabled={!gameInProgress}
					onchange={(event) => {
						if (!gameInProgress) {
							return;
						}

						const select = event.currentTarget;

						const num = Math.floor((select.selectedIndex - 1) / fullAttendants.length) + 1;
						const fai = FullAttendantID(Number.parseInt(select.value));
						gameInProgress.bonus[fai] = (gameInProgress.bonus[fai] || 0) + num;

						setTimeout(() => (select.selectedIndex = 0), 100);
					}}
				>
					<option>ボーナス点付与</option>
					{#each [1, 2, 3] as num}
						<optgroup label={`+${num}点`}>
							{#each fullAttendants as { name }, fai (fai)}
								<option value={fai}>
									{name || `プレイヤー${fai + 1}`}
								</option>
							{/each}
						</optgroup>
					{/each}
				</select>

				{#if show === 'full'}
					<button disabled={isAccessingSheet} onclick={resetAll}>全リセット</button>

					{#if linkedSpreadsheet}
						<div class="sheets-integration-buttons">
							Sheets連携
							<button onclick={linkSpreadsheet}>変更</button>
							<button onclick={unlinkSpreadsheet}>解除</button>
							<button disabled={isAccessingSheet} onclick={() => applyTemplate(linkedSpreadsheet!)}>
								テンプレ書込
							</button>
							<button
								disabled={isAccessingSheet}
								onclick={() => importFromSheet(linkedSpreadsheet!)}
							>
								情報取込
							</button>
							<button
								disabled={isAccessingSheet || !games.some(({ status }) => status === 'finished')}
								onclick={() => exportResults(linkedSpreadsheet!, getAccessToken(), true)}
							>
								結果書込
							</button>
						</div>
					{:else}
						<button
							onclick={linkSpreadsheet}
							{@attach tooltip(
								'プレイヤーリストを取り込んだり、結果を自動で書き出したりできます（※ 機能アンロックが必要です）'
							)}
						>
							Google Sheets連携🔒
						</button>
					{/if}
				{/if}
			</div>
		{/if}
		<button
			class="close-btn"
			onclick={() => {
				if (show === 'full') {
					show = 'none';
				} else {
					show = 'full';
				}
			}}
		>
			{#if show === 'full'}
				×
			{:else}
				↑
			{/if}
		</button>
	</dialog>
{/if}

<RuleEditDialog bind:this={ruleEditDialog} {apply} />
<RuleTeamEditDialog bind:this={ruleTeamEditDialog} {apply} />

<style>
	dialog {
		display: flex;
		flex-direction: column;
		gap: 1em;
		width: calc(100% - 5em);
		padding: 1em;
		overflow-y: auto;
		font-size: 1em;
		background: white;

		&.show-full {
			top: 50%;
			height: calc(100% - 5em);
			transform: translate(0, -50%);
		}

		&.show-half {
			bottom: 5em;
		}

		&:has([class*='welcome']) {
			justify-content: center;
		}

		&:has([class*='assist-table']) {
			align-content: center;
		}
	}

	.close-btn {
		position: absolute;
		top: 1em;
		right: 1em;
		z-index: 10000;
		font-weight: bold;
		border: 2px solid black;
		border-radius: 3em;
	}

	.welcome {
		display: flex;
		flex-direction: column;
		min-height: 100%;

		& > div {
			max-width: 50em;
			margin: auto;
		}
	}

	.assist-table {
		display: grid;
		flex: 1;
		grid-auto-flow: column;
		align-self: flex-start;
		width: 100%;
		overflow-y: auto;

		& > div {
			display: flex;
			align-items: center;
			justify-content: center;
			min-width: 9em;
			padding: 0.25em;
			border-right: 1px solid #0001;

			input[type='text'] {
				width: 100%;
				font-size: 1em;
				text-align: center;
				border: 0;
				border-bottom: 1px solid #ccc;
			}

			input[type='checkbox'] {
				width: 1em;
				height: 1em;
				font-size: 0.8em;
				cursor: pointer;
			}
		}

		.header-top {
			position: sticky;
			top: 0;
			display: block;
			min-width: 6em;
			background: white;
			border-bottom: 2px solid #444;

			& > div {
				display: flex;
				gap: 0.5em;
				align-items: center;
				justify-content: center;
				margin-bottom: 0.5em;
			}

			.rules {
				display: flex;
				align-items: baseline;
				justify-content: center;
				font-size: 0.6em;

				.rule-text {
					max-width: 20em;
					height: 1.4em;
					overflow-y: auto;
					line-height: 1.1em;
				}

				button {
					word-break: keep-all;
				}
			}
		}

		a.bonus {
			color: blue;
			text-decoration: none;
		}
	}

	.filler {
		min-width: 0 !important;
		padding: 0;
	}

	.header-left {
		position: sticky;
		left: 0;
		justify-content: flex-end !important;
		min-width: 8em;
		background: white;
		border-right: 2px solid #444;
		box-shadow: 5px 0 5px rgba(0, 0, 0, 0.1);

		input[type='text'] {
			text-align: right !important;
		}

		.nickname {
			position: absolute;
			bottom: -0.125em;
			font-size: 0.8em;
		}
	}

	.footer-bottom {
		position: sticky;
		bottom: 0;
		background: white;
		box-shadow: 0 -5px 5px rgba(0, 0, 0, 0.1);
	}

	.footer-right {
		position: sticky;
		right: 0;
		background: white;
		box-shadow: -5px 0 5px rgba(0, 0, 0, 0.1);
	}

	.header-top.footer-right {
		display: flex;
	}

	.team-name {
		padding: 0.1em 0.5em;
		margin-right: 0.5em;
		font-size: 0.5em;
		color: white;
		border-radius: 0.5em;
	}

	.life {
		display: inline-block;
		padding: 0.1em 0.5em;
		margin-right: 0.5em;
		color: white;
		background-color: #555;
		border-radius: 0.5em;

		&.won {
			background-color: green;
		}

		&.lost {
			background-color: red;
		}
	}

	.header-top.header-left,
	.header-left.footer-bottom,
	.header-top.footer-right,
	.footer-bottom.footer-right {
		z-index: 1000;
	}

	i {
		font-style: normal;
		color: #888;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2em;
	}

	.sheets-integration-buttons {
		display: inline-block;
		padding: 0.25em 0.5em;
		background: #ddd;
		border-radius: 0.5em;
	}
</style>
