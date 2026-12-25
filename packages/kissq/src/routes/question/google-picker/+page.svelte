<!-- conventionAssistから新しいウィンドウとして開かれる、連携するスプレッドシートの選択画面 -->
<script lang="ts">
	import { onMount } from 'svelte';

	import {
		connectToOpener,
		fetchAccount,
		fetchSheets,
		getAccessToken,
		GoogleSheetsError,
		hasValidToken,
		PopupBlockedError,
		preloadLoginLibrary,
		preloadPickerLibrary,
		sendPickedToOpener,
		showPicker,
		type Sheet,
		type SpreadsheetFile
	} from '$lib/googleSheets';

	let status = $state<'loading' | 'logging-in' | 'ready' | 'picking' | 'choosing-sheet' | 'fatal'>(
		'loading'
	);
	let errorMessage = $state('');
	let isPopupBlocked = $state(false);
	let file = $state<SpreadsheetFile>();
	let sheets = $state<Sheet[]>([]);
	let account = $state<string>();
	/** 打ち消す対象のブラウザのズーム倍率 */
	let baseZoomLevel = $state(1);
	/** このウィンドウ内でのキー操作によるズーム（%） */
	let userZoomPercent = $state(100);

	// 開いた時点のブラウザのズームを打ち消す（global.cssを参照）。
	// Pickerのiframeにフォーカスがある間はキー入力を拾えず、ブラウザ標準のズームが動く。
	// それも効くように、/questionとは違ってresizeのたびに打ち消すことはしない。
	$effect(() => {
		document.documentElement.style.setProperty(
			'--base-zoom-level',
			(baseZoomLevel / (userZoomPercent / 100)).toString()
		);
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
				userZoomPercent = Math.min(userZoomPercent + 10, 300);
				break;
			case '0':
				updateBrowserZoom();
				userZoomPercent = 100;
				break;
			case '-':
				userZoomPercent = Math.max(userZoomPercent - 10, 50);
				break;
			default:
				return;
		}

		event.preventDefault();
	}

	function setError(e: unknown) {
		console.error(e);
		errorMessage = e instanceof GoogleSheetsError ? e.message : '予期しないエラーが発生しました。';
	}

	async function start() {
		errorMessage = '';
		status = hasValidToken() ? 'loading' : 'logging-in';

		try {
			const accessToken = await getAccessToken();

			if (!accessToken) {
				// ログインがキャンセルされた
				status = 'ready';
				return;
			}

			status = 'picking';
			file = await showPicker(accessToken);

			if (!file) {
				window.close();
				return;
			}

			status = 'loading';
			[sheets, account] = await Promise.all([
				fetchSheets(accessToken, file.id),
				fetchAccount(accessToken)
			]);

			if (sheets.length === 0) {
				throw new GoogleSheetsError('このファイルには連携できるシートがありません。');
			}

			if (sheets.length === 1) {
				// 選ぶ余地がないので、そのまま決定する
				chooseSheet(file, sheets[0]);
				return;
			}

			status = 'choosing-sheet';
		} catch (e) {
			isPopupBlocked = e instanceof PopupBlockedError;
			setError(e);
			status = 'ready';
		}
	}

	function chooseSheet(file: SpreadsheetFile, sheet: Sheet) {
		// $stateのプロキシはpostMessageで送れないので、中身だけを取り出す
		sendPickedToOpener($state.snapshot({ file, sheet, account }));
		window.close();
	}

	onMount(async () => {
		updateBrowserZoom();

		try {
			await Promise.all([connectToOpener(), preloadLoginLibrary(), preloadPickerLibrary()]);
		} catch (e) {
			setError(e);
			status = 'fatal';
			return;
		}

		await start();

		// クリックなしで開こうとしたログイン画面は、ポップアップが許可されていなければブロックされる。
		// その場合はエラー扱いせず、ボタンを押してもらう
		if (isPopupBlocked) {
			errorMessage = '';
		}
	});
</script>

<svelte:window onkeydown={hookZoomKeyboardShortcut} />

<svelte:head>
	<title>kissQ - 連携するシートを選択</title>
</svelte:head>

<main>
	{#if errorMessage}
		<p class="error" role="alert">{errorMessage}</p>
	{/if}

	{#if status === 'loading'}
		<p>読み込み中……</p>
	{:else if status === 'logging-in'}
		<p>Googleにログインしています……</p>
		<button onclick={start}>ログイン画面が開かない場合はこちら</button>
	{:else if status === 'ready'}
		{#if errorMessage}
			<button onclick={start}>ファイルの選択からやり直す</button>
		{:else}
			<p>連携するシートを選ぶには、Googleアカウントへのログインが必要です。</p>
			<button onclick={start}>Googleにログインしてシートを選択</button>
			{#if isPopupBlocked}
				<p class="hint">
					ブラウザの設定でこのサイトのポップアップを常に許可すると、次回からこの画面は省略されます。
				</p>
			{/if}
		{/if}
	{:else if status === 'choosing-sheet' && file}
		{@const _file = file}
		<p>「{file.name}」のどのシートと連携しますか？</p>
		<ul>
			{#each sheets as sheet (sheet.id)}
				<li><button onclick={() => chooseSheet(_file, sheet)}>{sheet.title}</button></li>
			{/each}
		</ul>
		<button onclick={start}>別のファイルを選ぶ</button>
	{:else if status === 'fatal'}
		<button onclick={() => window.close()}>閉じる</button>
	{/if}
</main>

<style>
	main {
		box-sizing: border-box;
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 1em;
		align-items: center;
		justify-content: center;
		padding: 1em;
		text-align: center;
	}

	p {
		margin: 0;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 0.5em;
		width: min(100%, 25em);
		padding: 0;
		margin: 0;
		list-style: none;

		button {
			width: 100%;
			padding: 0.5em;
			font-size: 1em;
			overflow-wrap: anywhere;
		}
	}

	/*
	 * Pickerは枠の位置と大きさをwindow.innerWidthなどから計算するため、ズームを打ち消しているとずれる。
	 * 計算結果を上書きして、常にウィンドウいっぱいに表示する。
	 */
	:global {
		.picker-dialog {
			position: fixed !important;
			inset: 0 !important;
			width: auto !important;
			height: auto !important;
			border: 0 !important;
		}

		.picker-dialog-content,
		.picker-dialog-content iframe {
			width: 100% !important;
			height: 100% !important;
		}

		.picker-dialog-bg {
			display: none !important;
		}
	}

	.hint {
		font-size: 0.8em;
	}

	.error {
		color: red;
	}
</style>
