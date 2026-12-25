/**
 * Google Sheets連携（サーバーを介さず、ブラウザだけで完結する）
 *
 * - ログイン・認可: Google Identity Services のトークンモデル
 * - シートの選択: Google Picker（元の画面が小さくても使えるよう、別ウィンドウの /question/google-picker で開く）
 *
 * スコープは drive.file なので、アクセスできるのはユーザーがPickerで選んだファイルだけ。
 */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
/** ブラウザに公開される前提のキー。Google Cloud側でリファラーとAPIを制限しておくこと */
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined;

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SPREADSHEET_MIME_TYPE = 'application/vnd.google-apps.spreadsheet';

declare const gapi: {
	load(
		library: string,
		options: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void }
	): void;
};

export interface SpreadsheetFile {
	id: string;
	name: string;
}

/** スプレッドシートの中の1枚のシート（タブ） */
export interface Sheet {
	/** シート名が変わっても変わらないID（URLのgidと同じ） */
	id: number;
	title: string;
}

export interface LinkedSpreadsheet {
	file: SpreadsheetFile;
	sheet: Sheet;
	/** 連携に使ったGoogleアカウントのメールアドレス。再ログイン時のアカウント選択を省略するために使う */
	account?: string;
}

export function getSpreadsheetURL({ file, sheet }: LinkedSpreadsheet): string {
	return `https://docs.google.com/spreadsheets/d/${file.id}/edit#gid=${sheet.id}`;
}

const STORAGE_KEY = 'kissQ.linkedSpreadsheet';

/** 前回の連携先を復元する */
export function loadLinkedSpreadsheet(): LinkedSpreadsheet | undefined {
	try {
		const stored = JSON.parse(
			window.localStorage.getItem(STORAGE_KEY) ?? 'null'
		) as LinkedSpreadsheet | null;

		return stored?.file.id && typeof stored.sheet.id === 'number' ? stored : undefined;
	} catch {
		return undefined;
	}
}

/** 連携先を保存する */
export function saveLinkedSpreadsheet(linked: LinkedSpreadsheet | undefined): void {
	if (linked) {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(linked));
	} else {
		window.localStorage.removeItem(STORAGE_KEY);
		// 次に連携するときに別のアカウントを選べるようにする
		setToken(undefined);
	}
}

/** ユーザーにそのまま見せられるメッセージを持つエラー */
export class GoogleSheetsError extends Error {}
/** ブラウザにログイン画面のポップアップをブロックされた */
export class PopupBlockedError extends GoogleSheetsError {}

async function loadScript(src: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = src;
		script.async = true;
		script.onload = () => resolve();
		script.onerror = () => {
			script.remove();
			reject(new Error(`Failed to load ${src}`));
		};
		document.head.appendChild(script);
	});
}

async function loadPicker(): Promise<void> {
	await loadScript('https://apis.google.com/js/api.js');
	await new Promise<void>((resolve, reject) => {
		const fail = () => reject(new Error('Failed to load Google Picker'));
		gapi.load('picker', { callback: resolve, onerror: fail, timeout: 10_000, ontimeout: fail });
	});
}

function assertConfigured(): void {
	if (!CLIENT_ID || !API_KEY) {
		throw new GoogleSheetsError('Google Sheets連携の設定がされていません。');
	}
}

/** 1度だけ読み込む。失敗した場合は次回の呼び出しで再試行する */
function lazyLibrary(load: () => Promise<void>): () => Promise<void> {
	let promise: Promise<void> | undefined;

	return async () => {
		assertConfigured();
		promise ??= load();

		try {
			await promise;
		} catch (e) {
			promise = undefined;
			console.error(e);
			throw new GoogleSheetsError(
				'Googleのライブラリを読み込めませんでした。通信環境を確認してください。'
			);
		}
	};
}

/**
 * ログイン用のライブラリを読み込む。
 * クリック後に読み込むとログイン画面がポップアップブロックされうるので、事前に呼んでおくとよい。
 */
export const preloadLoginLibrary = lazyLibrary(async () =>
	loadScript('https://accounts.google.com/gsi/client')
);
export const preloadPickerLibrary = lazyLibrary(loadPicker);

interface Token {
	value: string;
	expiresAt: number;
}

const TOKEN_STORAGE_KEY = 'kissQ.googleToken';

let token = loadToken();

/**
 * 再読み込みのたびにログイン画面が開かないように、トークンを引き継ぐ。
 * 流出の影響を抑えるため、ウィンドウを閉じると消えるsessionStorageを使い、localStorageには保存しない
 */
function loadToken(): Token | undefined {
	try {
		const stored = JSON.parse(
			window.sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? 'null'
		) as Token | null;

		return stored?.value && typeof stored.expiresAt === 'number' ? stored : undefined;
	} catch {
		// プリレンダリング中（windowがない）や、保存内容が壊れている場合
		return undefined;
	}
}

function setToken(newToken: Token | undefined): void {
	token = newToken;

	try {
		if (newToken) {
			window.sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(newToken));
		} else {
			window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
		}
	} catch (e) {
		// 保存できなくても、再読み込みするまでは使える
		console.warn('Failed to store token:', e);
	}
}

export function hasValidToken(): boolean {
	return token !== undefined && Date.now() < token.expiresAt;
}

/**
 * アクセストークンを取得する。必要ならログイン・認可のポップアップを開く。
 * ポップアップを開くため、クリックなどのユーザー操作の直後に呼ぶこと。
 * @returns ユーザーがキャンセルした場合は `undefined`
 */
export async function getAccessToken(): Promise<string | undefined> {
	if (token && hasValidToken()) {
		return token.value;
	}

	await preloadLoginLibrary();

	return new Promise((resolve, reject) => {
		google.accounts.oauth2
			.initTokenClient({
				client_id: CLIENT_ID!,
				scope: SCOPE,
				callback: (response) => {
					if (response.error === 'access_denied') {
						resolve(undefined);
					} else if (response.error) {
						reject(new GoogleSheetsError(`Googleの認可に失敗しました（${response.error}）。`));
					} else {
						setToken({
							value: response.access_token,
							// 使用中に切れないよう、1分早く期限切れとみなす
							expiresAt: Date.now() + (Number(response.expires_in) - 60) * 1000
						});
						resolve(response.access_token);
					}
				},
				error_callback: ({ type }) => {
					if (type === 'popup_closed') {
						resolve(undefined);
					} else if (type === 'popup_failed_to_open') {
						reject(
							new PopupBlockedError(
								'ログイン画面を開けませんでした。ポップアップを許可してからやり直してください。'
							)
						);
					} else {
						reject(new GoogleSheetsError('Googleへのログインに失敗しました。'));
					}
				}
			})
			.requestAccessToken({ prompt: '', login_hint: loadLinkedSpreadsheet()?.account });
	});
}

/** Pickerの最大サイズ */
const PICKER_WIDTH = 1051;
const PICKER_HEIGHT = 650;

/**
 * 現在のウィンドウいっぱいに、スプレッドシートの選択画面を表示する。
 * @returns ユーザーがキャンセルした場合は `undefined`
 */
export async function showPicker(accessToken: string): Promise<SpreadsheetFile | undefined> {
	await preloadPickerLibrary();

	return new Promise((resolve, reject) => {
		const { Action, DocsView, DocsViewMode, PickerBuilder, ViewId } = google.picker;

		const picker = new PickerBuilder()
			.addView(
				new DocsView(ViewId.SPREADSHEETS)
					.setMimeTypes(SPREADSHEET_MIME_TYPE)
					.setMode(DocsViewMode.LIST)
			)
			.setOAuthToken(accessToken)
			.setDeveloperKey(API_KEY!)
			// drive.fileスコープで選択ファイルへのアクセス権を得るために必要。
			// App ID（プロジェクト番号）はクライアントIDの先頭部分と同じ
			.setAppId(CLIENT_ID!.split('-')[0])
			.setLocale('ja')
			.setSize(
				Math.min(window.innerWidth, PICKER_WIDTH),
				Math.min(window.innerHeight, PICKER_HEIGHT)
			)
			.setTitle('連携するファイルを選択')
			.setCallback(({ action: _action, docs }) => {
				const action = _action as google.picker.Action;

				if (action === Action.PICKED) {
					const doc = docs?.[0];
					picker.dispose();
					resolve(doc && { id: doc.id, name: doc.name ?? '（無題）' });
				} else if (action === Action.CANCEL) {
					picker.dispose();
					resolve(undefined);
					// 型定義にないアクション（loadedなど）も実際には来るので、elseにはできない
					// oxlint-disable-next-line typescript/no-unnecessary-condition
				} else if (action === Action.ERROR) {
					picker.dispose();
					reject(new GoogleSheetsError('シートの選択画面でエラーが発生しました。'));
				}
			})
			.build();

		picker.setVisible(true);
	});
}

/** ログイン中のアカウントのメールアドレスを取得する。なくても連携はできるので、失敗しても無視する */
export async function fetchAccount(accessToken: string): Promise<string | undefined> {
	try {
		const response = await fetch(
			'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
			{ headers: { Authorization: `Bearer ${accessToken}` } }
		);

		if (!response.ok) {
			console.warn('Failed to fetch account:', response.status, await response.text());
			return undefined;
		}

		const { user }: { user?: { emailAddress?: string } } = await response.json();

		if (!user?.emailAddress) {
			console.warn('Failed to fetch account: emailAddress is not provided');
		}

		return user?.emailAddress;
	} catch (e) {
		console.warn('Failed to fetch account:', e);
		return undefined;
	}
}

interface SpreadsheetResponse {
	sheets?: {
		properties: { sheetId: number; title: string; sheetType: string; hidden?: boolean };
	}[];
}

/**
 * Sheets APIを呼び出す
 * @param path スプレッドシートIDより後ろの部分
 * @param failureMessage 失敗したときにユーザーに見せる文
 * @param body 指定するとPOSTになる
 */
async function callSheetsAPI<T>(
	accessToken: string,
	fileID: string,
	path: string,
	failureMessage: string,
	body?: object
): Promise<T> {
	let response: Response;

	try {
		response = await fetch(
			`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(fileID)}${path}`,
			{
				method: body ? 'POST' : 'GET',
				headers: {
					Authorization: `Bearer ${accessToken}`,
					...(body && { 'Content-Type': 'application/json' })
				},
				body: body && JSON.stringify(body)
			}
		);
	} catch (e) {
		console.error(e);
		throw new GoogleSheetsError(`${failureMessage}通信環境を確認してください。`);
	}

	if (!response.ok) {
		if (response.status === 401) {
			// 次回はログインからやり直す
			setToken(undefined);
		}

		console.error(await response.text());
		throw new GoogleSheetsError(`${failureMessage}（エラー${response.status}）`);
	}

	return (await response.json()) as T;
}

/** ファイルに含まれるシートの一覧を取得する（非表示のシートと、グラフだけのシートなどは除く） */
export async function fetchSheets(accessToken: string, fileID: string): Promise<Sheet[]> {
	const { sheets = [] } = await callSheetsAPI<SpreadsheetResponse>(
		accessToken,
		fileID,
		'?fields=sheets.properties(sheetId,title,sheetType,hidden)',
		'シートの一覧を取得できませんでした。'
	);

	return sheets
		.filter(({ properties }) => properties.sheetType === 'GRID' && !properties.hidden)
		.map(({ properties }) => ({ id: properties.sheetId, title: properties.title }));
}

/** 書き込むセルの値。nullのセルには触らない。空文字列のセルは空になる */
export type CellValue = string | number | null;

/** 左上（A1）から、valuesと同じ大きさの範囲。シート名ではなくIDで指定するので、改名されても動く */
function getTopLeftRange(sheet: Sheet, values: CellValue[][]) {
	return {
		gridRange: {
			sheetId: sheet.id,
			startRowIndex: 0,
			endRowIndex: values.length,
			startColumnIndex: 0,
			endColumnIndex: Math.max(...values.map((row) => row.length))
		}
	};
}

/** valuesを左上（A1）から書き込むと上書きされる範囲に、すでに何か入力されているか */
export async function hasExistingValues(
	accessToken: string,
	{ file, sheet }: LinkedSpreadsheet,
	values: string[][]
): Promise<boolean> {
	const { valueRanges = [] } = await callSheetsAPI<{
		valueRanges?: { valueRange: { values?: unknown[][] } }[];
	}>(
		accessToken,
		file.id,
		'/values:batchGetByDataFilter',
		'シートの内容を確認できませんでした。',
		// 空文字列を返す数式も「入力あり」とみなすため、数式のまま取得する
		{ dataFilters: [getTopLeftRange(sheet, values)], valueRenderOption: 'FORMULA' }
	);

	return valueRanges.some(({ valueRange }) =>
		valueRange.values?.some((row) => row.some((cell) => cell !== ''))
	);
}

/** シート全体の内容を、画面に表示されているとおりの文字列で取得する（A1から始まる。末尾の空欄は省略される） */
export async function readValues(
	accessToken: string,
	{ file, sheet }: LinkedSpreadsheet
): Promise<string[][]> {
	const { valueRanges = [] } = await callSheetsAPI<{
		valueRanges?: { valueRange: { values?: string[][] } }[];
	}>(accessToken, file.id, '/values:batchGetByDataFilter', 'シートの内容を取得できませんでした。', {
		dataFilters: [{ gridRange: { sheetId: sheet.id } }],
		majorDimension: 'ROWS',
		valueRenderOption: 'FORMATTED_VALUE'
	});

	return valueRanges.at(0)?.valueRange.values ?? [];
}

/** valuesが左上（A1）から収まるように、足りない行・列をシートの末尾に追加する */
async function ensureGridSize(
	accessToken: string,
	{ file, sheet }: LinkedSpreadsheet,
	values: CellValue[][]
): Promise<void> {
	const failureMessage = 'シートの大きさを調整できませんでした。';
	const { sheets = [] } = await callSheetsAPI<{
		sheets?: {
			properties: {
				sheetId: number;
				gridProperties?: { rowCount?: number; columnCount?: number };
			};
		}[];
	}>(
		accessToken,
		file.id,
		'?fields=sheets.properties(sheetId,gridProperties(rowCount,columnCount))',
		failureMessage
	);
	const grid = sheets.find(({ properties }) => properties.sheetId === sheet.id)?.properties
		.gridProperties;

	if (!grid) {
		throw new GoogleSheetsError(
			`連携中のシート「${sheet.title}」が見つかりません。連携し直してください。`
		);
	}

	const { endRowIndex, endColumnIndex } = getTopLeftRange(sheet, values).gridRange;
	const requests = [
		{ dimension: 'ROWS', length: endRowIndex - (grid.rowCount ?? 0) },
		{ dimension: 'COLUMNS', length: endColumnIndex - (grid.columnCount ?? 0) }
	]
		.filter(({ length }) => length > 0)
		.map((dimension) => ({ appendDimension: { sheetId: sheet.id, ...dimension } }));

	if (requests.length > 0) {
		await callSheetsAPI(accessToken, file.id, ':batchUpdate', failureMessage, { requests });
	}
}

/**
 * valuesを左上（A1）から書き込む
 * @param mode `USER_ENTERED`は手入力したときと同じ扱い（数式や日付が解釈される）。`RAW`はそのまま書き込む
 */
export async function writeValues(
	accessToken: string,
	linked: LinkedSpreadsheet,
	values: CellValue[][],
	mode: 'USER_ENTERED' | 'RAW'
): Promise<void> {
	const { file, sheet } = linked;
	await ensureGridSize(accessToken, linked, values);
	await callSheetsAPI(
		accessToken,
		file.id,
		'/values:batchUpdateByDataFilter',
		'シートに書き込めませんでした。',
		{
			valueInputOption: mode,
			data: [{ dataFilter: getTopLeftRange(sheet, values), majorDimension: 'ROWS', values }]
		}
	);
}

// ---- 元の画面と、選択画面のウィンドウ（/question/google-picker）とのやりとり ----

type PickerWindowMessage =
	/** 選択画面 → 元の画面: 準備完了 */
	| { command: 'googlePickerReady' }
	/** 元の画面 → 選択画面: 取得済みのトークンがあれば渡す */
	| { command: 'googlePickerStart'; token: Token | undefined }
	/** 選択画面 → 元の画面: 選択結果。以後の書き込みに使えるようトークンも渡す */
	| { command: 'googlePickerPicked'; token: Token | undefined; spreadsheet: LinkedSpreadsheet };

function send(target: Window, message: PickerWindowMessage): void {
	target.postMessage(message, location.origin);
}

let pickerWindow: Window | undefined;

/**
 * 【元の画面で使う】連携するスプレッドシートの選択画面を新しいウィンドウで開く。
 * クリックなどのユーザー操作の直後に呼ぶこと。
 * @returns 選択せずに閉じられた場合や、すでに開いている場合は `undefined`
 */
export async function pickSpreadsheet(): Promise<LinkedSpreadsheet | undefined> {
	assertConfigured();

	if (pickerWindow && !pickerWindow.closed) {
		pickerWindow.focus();
		return undefined;
	}

	const popup = window.open(
		'./question/google-picker',
		'googlePicker',
		`popup,width=${PICKER_WIDTH},height=${PICKER_HEIGHT}`
	);

	if (!popup) {
		throw new GoogleSheetsError(
			'シートの選択画面を開けませんでした。ポップアップを許可してからやり直してください。'
		);
	}

	pickerWindow = popup;

	return new Promise((resolve) => {
		const finish = (spreadsheet?: LinkedSpreadsheet) => {
			clearInterval(timer);
			window.removeEventListener('message', onMessage);
			resolve(spreadsheet);
		};

		const onMessage = (event: MessageEvent<PickerWindowMessage>) => {
			if (event.source !== popup || event.origin !== location.origin) {
				return;
			}

			if (event.data.command === 'googlePickerReady') {
				send(popup, { command: 'googlePickerStart', token });
			} else if (event.data.command === 'googlePickerPicked') {
				setToken(event.data.token);
				finish(event.data.spreadsheet);
			}
		};

		const timer = setInterval(() => {
			if (popup.closed) {
				clearInterval(timer);
				// 閉じる直前に送られた選択結果が届くのを待つ
				setTimeout(finish, 300);
			}
		}, 500);

		window.addEventListener('message', onMessage);
	});
}

/** 【選択画面で使う】元の画面に準備完了を伝え、取得済みのトークンがあれば引き継ぐ */
export async function connectToOpener(): Promise<void> {
	const opener = window.opener as Window | null;

	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => {
				window.removeEventListener('message', onMessage);
				reject(
					new GoogleSheetsError(
						'元の画面と通信できませんでした。このウィンドウを閉じて、連携ボタンからやり直してください。'
					)
				);
			},
			opener ? 5000 : 0
		);

		const onMessage = (event: MessageEvent<PickerWindowMessage>) => {
			if (
				event.source === opener &&
				event.origin === location.origin &&
				event.data.command === 'googlePickerStart'
			) {
				clearTimeout(timer);
				window.removeEventListener('message', onMessage);
				setToken(event.data.token);
				resolve();
			}
		};

		window.addEventListener('message', onMessage);

		if (opener) {
			send(opener, { command: 'googlePickerReady' });
		}
	});
}

/** 【選択画面で使う】選択結果を元の画面に送る */
export function sendPickedToOpener(spreadsheet: LinkedSpreadsheet): void {
	send(window.opener as Window, { command: 'googlePickerPicked', token, spreadsheet });
}
