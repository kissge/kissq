<script lang="ts">
	import { json2csv } from 'json-2-csv';
	import { onMount } from 'svelte';

	import { getAPIClient, type APIClient } from '$lib/api';
	import { type LogEntry, LoggerClass } from '$lib/logs';
	import { parseComment, type APIQuestion } from '$lib/question';
	import { AttendantID, BrandedArray, THROUGH } from '$lib/types';
	import { collapseArray, countAndSort, getRankingOf, splitQuestion } from '$lib/utils';

	import type { Attendant } from '$lib/attendant';

	const Logger = new LoggerClass('dummy' as any);

	let client: APIClient | undefined;
	let companionSessionID: string | null = null;

	let attendants = $state(BrandedArray<Attendant, AttendantID>([]));
	let hideBatsu = $state(false);
	let starName = $state<string>();
	let gameIDs = $state<string[]>();

	let title = $state('記録集');
	let subtitle = $state(new Date().toLocaleDateString('ja-JP'));
	let showUnused = $state(false);
	let showTotalRanking = $state(true);
	let showStarRanking = $state(true);
	let showLikesRanking = $state(true);
	let showPerGameRanking = $state<boolean[]>([]);

	let games = $state<LogEntry[]>();

	let rawQuestions = $state<APIQuestion[]>([]);
	let questions = $derived.by(() => {
		const questions: RecordQuestion[] = rawQuestions.filter(({ shown }) => shown);

		if (games && games.length > 0) {
			games.forEach((game, gi) => {
				const start = questions.findIndex(({ id }) => game.firstQuestionShownID === id);
				if (start !== -1) {
					questions[start] = { ...questions[start], startOf: { game, gameIndex: gi } };

					if (gi > 0) {
						questions[start - 1] = {
							...questions[start - 1],
							endOfGame: { game: games![gi - 1], gameIndex: gi - 1 }
						};
					}
				}
			});

			questions[questions.length - 1] = {
				...questions[questions.length - 1],
				endOfGame: {
					game: games[games.length - 1],
					gameIndex: games.length - 1
				}
			};
		}

		if (questions.length > 0) {
			questions[questions.length - 1] = { ...questions[questions.length - 1], endOfUsed: true };
		}

		if (showUnused) {
			const unused: RecordQuestion[] = rawQuestions.filter(({ shown }) => !shown);

			if (unused.length > 0) {
				unused[0] = { ...unused[0], startOf: 'unused' };
				questions.push(...unused);
			}
		}

		return questions.map(parseComment);
	});

	let totalRanks = $derived(
		getRankingOf(attendants, (att) => [att.totalScore.maru, -att.totalScore.batsu])
	);
	let totalRanking = $derived(
		attendants
			.map(({ name, totalScore: { maru, batsu } }, ai) => ({
				name: name || `プレイヤー${ai + 1}`,
				maru,
				batsu,
				rank: totalRanks[ai]
			}))
			.sort((a, b) => a.rank - b.rank)
	);
	let starRanks = $derived(getRankingOf(attendants, (att) => [att.starCount]));
	let starRanking = $derived(
		attendants
			.map(({ name, starCount }, ai) => ({
				name: name || `プレイヤー${ai + 1}`,
				starCount,
				rank: starRanks[ai]
			}))
			.sort((a, b) => a.rank - b.rank)
			.filter(({ starCount }) => starCount > 0)
	);

	let likesRanking = $derived(countAndSort(questions.map((q) => q.likedBy ?? []).flat()));

	onMount(async () => {
		client = getAPIClient();

		const search = new URLSearchParams(location.search);
		companionSessionID = search.get('session');
		gameIDs = JSON.parse(search.get('gameIDs') ?? 'null') ?? undefined;
		attendants = JSON.parse(search.get('attendants')!);
		hideBatsu =
			search.get('hideBatsu') === 'true' && attendants.every((att) => att.totalScore.batsu === 0);
		starName = search.get('starName') || undefined;

		await fetchRemoteQuestions();

		if (attendants.every(({ totalScore: { maru, batsu } }) => maru === 0 && batsu === 0)) {
			showTotalRanking = false;
		}
		if (!starName || attendants.every(({ starCount }) => starCount === 0)) {
			showStarRanking = false;
		}
		if (questions.every(({ likedBy }) => !likedBy || likedBy.length === 0)) {
			showLikesRanking = false;
		}

		const logs = Logger.load();
		games = gameIDs?.map((id) => logs.find((log) => log.id === id)!);
	});

	async function fetchRemoteQuestions() {
		if (client && companionSessionID) {
			const response = await client.api.questions[':session_id'].$get({
				param: { session_id: companionSessionID },
				query: { shown: 'all', orderBy: 'shownAt' }
			});
			if (!response.ok) {
				throw new Error(`Failed to fetch questions: ${response.status}`);
			}

			rawQuestions = (await response.json()).filter(
				({ comment }) => !comment.includes('[no-records]')
			);
		}
	}

	function saveCSVFile() {
		const content = questions.map((q, i) => [
			i + 1,
			q.question,
			q.answer,
			q.correctAnswerer === THROUGH ? 'スルー' : (q.correctAnswerer ?? ''),
			q.comment ?? ''
		]);
		// start with BOM (for Excel)
		const csvText = '\uFEFF' + json2csv(content, { prependHeader: false });

		const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.setAttribute('href', url);
		link.setAttribute('download', `${title} - ${subtitle}.csv`);
		link.style.visibility = 'hidden';
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
	}

	function linkifyOnPaste(event: ClipboardEvent) {
		const url = event.clipboardData?.getData('text/plain').trim();
		if (!url || !/^https?:\/\/\S+$/.test(url)) return;

		const selection = window.getSelection();
		if (!selection || selection.isCollapsed) return;

		const target = event.currentTarget as HTMLElement;
		const range = selection.getRangeAt(0);
		if (!target.contains(range.commonAncestorContainer)) return;

		event.preventDefault();
		// execCommand is deprecated but keeps the edit on the native undo stack
		document.execCommand('createLink', false, url);
	}

	interface RecordQuestion extends APIQuestion {
		startOf?: 'unused' | { game: LogEntry; gameIndex: number };
		endOfUsed?: true;
		endOfGame?: {
			game: LogEntry;
			gameIndex: number;
		};
	}
</script>

<svelte:head>
	<title>{title} - {subtitle} - kissQ</title>
</svelte:head>

<header>
	<h1 contenteditable bind:textContent={title} onpaste={linkifyOnPaste}></h1>
	<h2 contenteditable bind:textContent={subtitle} onpaste={linkifyOnPaste}></h2>
	<p class="rule"></p>
</header>

<main contenteditable>
	<table>
		<tbody>
			{#each questions as q, i (i)}
				{#if q.startOf === 'unused'}
					<tr class="section-header always-break">
						<td colspan="3">未使用問題</td>
					</tr>
				{:else if q.startOf}
					<tr class="section-header">
						<td colspan="3">{q.startOf.game.gameTitle || `ゲーム${q.startOf.gameIndex + 1}`}</td>
					</tr>
				{/if}

				<tr>
					<th rowspan={q.comment ? 2 : 1}>{i + 1}</th>
					<td class="question">
						<p>
							{#each splitQuestion(q.question, q.slashOffset) as { c, kind, slash }, i (i)}
								<span class="char kind-{kind}" class:slash={slash === 'on'}>
									{c}
								</span>
							{/each}
						</p>
					</td>
					<td class="answer">
						<p>{q.answer}</p>
						{#if q.correctAnswerer === THROUGH}
							<p class="through">スルー</p>
						{:else if q.correctAnswerer}
							<p class="correct">
								⭕️ {q.correctAnswerer}{' '}{'⭐️'.repeat(q.stars)}
							</p>
						{/if}
					</td>
				</tr>
				{#if q.comment || q.media}
					<tr>
						<td colspan="2" class="comment">
							{#if q.comment}
								<p>
									{#each q.comment.split(/(https?:\/\/[^\s)）]+)/) as part, i}
										{#if i % 2 === 1}
											<a href={part} target="_blank" rel="noopener noreferrer">
												{part}
											</a>
										{:else}
											{part}
										{/if}
									{/each}
								</p>
							{/if}

							{#if q.media}
								<p>
									{#if q.media.type === 'img'}
										（添付画像略）
									{:else if q.media.type === 'youtube'}
										<a href="https://youtu.be/{q.media.videoID}">
											youtu.be/{q.media.videoID}
										</a>
									{:else if q.media.type === 'x'}
										<a href={q.media.url}>
											{q.media.url.replace(/^https:\/\//, '')}
										</a>
									{/if}
								</p>
							{/if}

							{#if q.likedBy && q.likedBy.length > 0}
								<p class="likes">
									❤️&nbsp;
									{#each Object.entries(collapseArray(q.likedBy)) as [user, count], i (user)}
										{#if i > 0}
											、
										{/if}
										{user}
										{#if count > 1}
											× {count}
										{/if}
									{/each}
								</p>
							{/if}
						</td>
					</tr>
				{/if}

				{#if q.endOfGame}
					{#if showPerGameRanking[q.endOfGame.gameIndex]}
						<tr class="tr-ranking">
							<td colspan="3">
								<div>
									<h2>結果</h2>
									<div class="ranking-table with-life">
										{#if q.endOfGame.game.mode === 'single'}
											{#each q.endOfGame.game.state as att, i (i)}
												<div class="rank">
													{#if i === 0 || q.endOfGame.game.state.at(i - 1)?.rank !== att.rank}
														{att.rank}位
													{/if}
												</div>
												<div>{att.name || `プレイヤー${att.i + 1}`}</div>
												<div>
													{#if att.mode === 'marubatsu'}
														{att.maruCount}〇{#if !hideBatsu}{att.batsuCount}×{/if}
													{:else}
														{att.score} pts
													{/if}
												</div>
												<div>
													{#if att.life === 'won'}
														勝抜
													{:else if att.life === 'lost'}
														失格
													{/if}
												</div>
											{/each}
										{:else}
											{#each q.endOfGame.game.teams ?? [] as teamName, ti (ti)}
												{@const { teamRank, teamScore, teamLife } = q.endOfGame.game.state.find(
													({ team }) => team === ti
												)!}
												<div class="rank">
													{teamRank}位
												</div>
												<div>{teamName || `チーム${ti + 1}`}</div>
												<div>
													{teamScore} pts
												</div>
												<div>
													{#if teamLife === 'won'}
														勝利
													{:else if teamLife === 'lost'}
														敗北
													{/if}
												</div>
											{/each}
										{/if}
									</div>
								</div>
							</td>
						</tr>
					{/if}
				{/if}

				{#if q.endOfUsed}
					{#if showTotalRanking}
						<tr class="tr-ranking">
							<td colspan="3">
								<div>
									<h2>通算成績</h2>
									<div class="ranking-table">
										{#each totalRanking as { name, maru, batsu, rank }, i (i)}
											<div class="rank">
												{#if i === 0 || totalRanking.at(i - 1)?.rank !== rank}
													{rank}位
												{/if}
											</div>
											<div>{name}</div>
											<div>
												{maru}〇{#if !hideBatsu}{batsu}×{/if}
											</div>
										{/each}
									</div>
								</div>
							</td>
						</tr>
					{/if}

					{#if showStarRanking}
						<tr class="tr-ranking">
							<td colspan="3">
								<div>
									<h2>通算{starName}数</h2>
									<div class="ranking-table">
										{#each starRanking as { name, starCount, rank }, i (i)}
											<div class="rank">
												{#if i === 0 || starRanking.at(i - 1)?.rank !== rank}
													{rank}位
												{/if}
											</div>
											<div>{name}</div>
											<div>⭐️ ✕ {starCount}</div>
										{/each}
									</div>
								</div>
							</td>
						</tr>
					{/if}

					{#if showLikesRanking}
						<tr class="tr-ranking">
							<td colspan="3">
								<div>
									<h2>いっぱいいいねしてくれた人</h2>
									<div class="ranking-table">
										{#each likesRanking.filter(({ rank }) => rank <= 3) as { value: name, count, rank }, i (i)}
											<div class="rank">
												{#if i === 0 || likesRanking.at(i - 1)?.rank !== rank}
													{rank}位
												{/if}
											</div>
											<div>{name}</div>
											<div>♥️ ✕ {count}</div>
										{/each}
									</div>
								</div>
							</td>
						</tr>
					{/if}
				{/if}
			{/each}
		</tbody>
	</table>
</main>

<nav>
	<label>
		<input
			type="checkbox"
			disabled={rawQuestions.every((q) => q.shown)}
			bind:checked={showUnused}
		/>
		未使用問題
	</label>
	<label>
		<input type="checkbox" bind:checked={showTotalRanking} />
		通算成績
	</label>
	{#if starName}
		<label>
			<input type="checkbox" disabled={starRanking.length === 0} bind:checked={showStarRanking} />
			通算{starName}数
		</label>
	{/if}
	<label>
		<input type="checkbox" disabled={likesRanking.length === 0} bind:checked={showLikesRanking} />
		いいねランキング
	</label>

	{#if games}
		<div class="subitems-wrapper">
			ラウンド成績
			<div>
				{#each games as game, i (game.id ?? i)}
					<label>
						<input type="checkbox" bind:checked={showPerGameRanking[i]} />
						{game.gameTitle || `ゲーム${i + 1}`}
					</label>
				{/each}
			</div>
		</div>
	{/if}

	<div class="footer">
		<button onclick={() => window.print()}>印刷・PDF</button>
		<button onclick={saveCSVFile}>CSV出力</button>
	</div>
</nav>

<style>
	* {
		box-sizing: border-box;
	}

	header {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 60vh;
		padding: 3rem 2rem;
		font-family: serif;
		color: #172a3a;
		text-align: center;
	}

	h1,
	h2 {
		margin: 0;
		outline: none;
	}

	h1 {
		font-size: clamp(2.5rem, 8vw, 5rem);
		line-height: 1.2;
		letter-spacing: 0.08em;
	}

	h2 {
		margin-top: 1.2rem;
		font-size: clamp(1rem, 2vw, 1.4rem);
		font-weight: normal;
		color: #667481;
		letter-spacing: 0.12em;
	}

	header h1 :global(a) {
		color: inherit;
		text-decoration: none;
	}

	.rule {
		width: 5rem;
		margin: 2rem 0 0;
		border-top: 2px solid #c18b4a;
	}

	table {
		width: 100%;
		line-height: 1.75;
		color: #263746;
		border-spacing: 0;
		border-collapse: separate;

		h2 {
			margin: 0;
			margin-top: -0.1em;
			font-weight: bold;
			letter-spacing: 0;
		}
	}

	tr {
		break-inside: avoid;
		page-break-inside: avoid;
	}

	tr.section-header {
		page-break-after: avoid;
		font-family: serif;
		font-size: 1.5em;
		font-weight: bold;

		&.always-break {
			page-break-before: always;
		}
	}

	tr.tr-ranking {
		td > div {
			display: flex;
			gap: 1rem;
			align-items: space-between;
			justify-content: center;
			margin-top: 2em;

			& > :first-child {
				flex: 0 0 10.5em;
				padding-right: 2.5em;
				text-align: right;
				border-right: 1px solid #c18b4a;
			}
		}
	}

	th,
	td {
		padding: 0.8em 0.7em;
		vertical-align: top;
	}

	th {
		width: 3.5em;
		padding-top: 0.7em;
		font-family: serif;
		font-size: 1.15em;
		color: #9a6b32;
		text-align: right;
	}

	.ranking-table {
		display: grid;
		grid-template-columns: 3em 12em 9em;
		gap: 0 1em;

		&.with-life {
			grid-template-columns: 3em 12em 5em 3em;
		}

		.rank {
			text-align: right;
		}
	}

	p {
		margin: 0;
	}

	.question p,
	.answer p {
		white-space: pre-wrap;
	}

	.answer {
		width: 11em;
		font-weight: bold;
		color: #315d72;
	}

	.through,
	.correct {
		margin-top: 0.6em;
		font-weight: lighter;
		color: black;
		text-align: right;
	}

	.comment {
		padding: 0;

		p {
			padding: 0.35em 1em;
			margin-left: 5em;
			font-size: 0.8em;
			color: #667481;
			white-space: pre-wrap;
			border-left: 3px solid #c18b4a;
		}

		a {
			font-family: monospace;
			letter-spacing: 0.05em;
			text-underline-offset: 0.3em;
		}

		a,
		a:visited {
			color: blue;
		}

		.likes {
			color: red;
		}
	}

	.char {
		&.kind-dimmed {
			font-size: 0.8em;
			font-style: normal;
			color: #888;
		}

		&.slash::after {
			margin: 0 0.2em;
			font-weight: bold;
			color: #b94a48;
			content: '/';
		}
	}

	nav {
		position: fixed;
		bottom: 1em;
		left: 50%;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5em;
		width: calc(100% - 2em);
		max-width: 1000px;
		padding: 1em;
		line-height: 1.2;
		background: #fff2;
		box-shadow: 0 0 1em rgba(0, 0, 0, 0.3);
		backdrop-filter: blur(1em);
		transform: translateX(-50%);

		label {
			display: flex;
			gap: 0.2em;
			align-items: baseline;
		}

		.subitems-wrapper {
			display: flex;
			gap: 0.75em;

			& > div {
				display: flex;
				flex-wrap: wrap;
				gap: 0.5em;
			}
		}

		.footer {
			width: 100%;
			text-align: right;
		}
	}

	:global {
		body {
			height: unset !important;
			text-wrap: pretty;
			print-color-adjust: exact;
			background: #fff;
		}
	}

	@media screen {
		main {
			margin-bottom: 6em;
		}
	}

	@media print {
		@page {
			size: A4 portrait;
			margin: 14mm 13mm 16mm;

			@bottom-center {
				font-family: serif;
				content: counter(page);
			}
		}

		@page :first {
			@bottom-center {
				content: normal;
			}
		}

		header {
			width: 100%;
			height: 267mm;
			min-height: 0;
			padding: 0 12mm;
			border-bottom: 1px solid #dfe5e8;
		}

		h1 {
			font-size: 34pt;
		}

		h2 {
			font-size: 12pt;
		}

		main {
			page-break-before: always;
		}

		table {
			font-size: 10.5pt;
		}

		nav {
			display: none;
		}
	}
</style>
