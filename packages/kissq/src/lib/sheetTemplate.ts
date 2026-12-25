import { Rule } from './rule';
import { FullAttendantID } from './types';

import type { CellValue } from './googleSheets';
import type { GameState } from './state';
import type { AttendantID, BrandedArray, DataOnly } from './types';

/** 1ゲーム分の列。並びを変えるときはbuildResultCellsも合わせること */
const perGame = [
	'勝ち抜け・失格',
	'順位',
	'得点',
	'正答数',
	'誤答数',
	'ボーナス',
	'（数式などを書く欄）'
];

const ATTENDANT_NAME_HEADER = 'プレイヤー名';

/**
 * 「テンプレ設定」で、連携中のシートの左上（A1）から書き込む内容。1行が1つの配列に対応する。
 *
 * - 手入力したときと同じ扱いになるので、「=SUM(E2:E100)」のような数式も書ける
 * - 空文字列 '' のセルは空になる。行ごとに列数が違っていてもよい（足りない分のセルには触らない）
 */
export const sheetTemplate: string[][] = [
	['', '（ゲーム1）', '', '', '', '', '', '', '（ゲーム2）'],
	[ATTENDANT_NAME_HEADER, ...perGame, ...perGame],
	['（プレイヤー1）'],
	['（プレイヤー2）']
];

/** 見出しの行（0-indexed） */
const HEADER_ROW = 1;

/** 最初の参加者の行（0-indexed） */
export const FIRST_ATTENDANT_ROW = 2;

/** シートの内容（A1から始まる）から、参加者の名前と各ゲームの名前を読み取る */
export function parseSheet(values: string[][]): { attendantNames: string[]; gameTitles: string[] } {
	// A3, A4, ...（行番号と参加者の対応を保つため、途中の空欄は残す）
	const attendantNames = values.slice(FIRST_ATTENDANT_ROW).map((row) => row.at(0)?.trim() ?? '');
	while (attendantNames.at(-1) === '') {
		attendantNames.pop();
	}

	// B1, I1, ...（1ゲームあたりperGameの列数ずつ離れている）
	const gameTitles = (values.at(0) ?? [])
		.slice(1)
		.filter((_, i) => i % perGame.length === 0)
		.map((title) => title.trim());

	// 途中の空欄は「名前のないゲーム」として残し、末尾の空欄だけ取り除く
	while (gameTitles.at(-1) === '') {
		gameTitles.pop();
	}

	return { attendantNames, gameTitles };
}

export interface FinishedGame {
	/** 何番目のゲームか（0-indexed） */
	index: number;
	title: string;
	attendantIDs: BrandedArray<FullAttendantID, AttendantID>;
	state: DataOnly<GameState>;
	bonus: BrandedArray<number, FullAttendantID>;
}

/** 結果がないときの内容。以前の書き込みが残らないように空にする（nullの列には触らない） */
const EMPTY_RESULT_CELLS: CellValue[] = ['---', '', '', '', '', '', null];

/** 1ゲーム・1人分の結果（perGameの各列に対応） */
function buildResultCells(
	{ attendantIDs, state, bonus }: FinishedGame,
	fai: FullAttendantID,
	battleMode: 'single' | 'team'
): CellValue[] {
	const cai = attendantIDs.indexOf(fai);
	const att = cai === -1 ? undefined : state.attendants.at(cai);

	if (!att) {
		// 不参加
		return EMPTY_RESULT_CELLS;
	}

	let life: string = att.life;
	let rank: number | undefined = state.ranks[cai];
	let score: number | undefined = att.score;

	if (battleMode === 'team') {
		const ti = state.teams.findIndex(({ attendantIDsPerSeat }) =>
			attendantIDsPerSeat.some((seat) => seat?.includes(cai))
		);
		const team = ti === -1 ? undefined : state.teams.at(ti);
		life = team?.teamLife ?? '';
		rank = ti === -1 ? undefined : state.teamRanks.at(ti);
		score = team?.teamScore;
	}

	return [
		['won', 'lost', 'draw'].includes(life) ? life : '',
		rank ?? '',
		att.rule.mode === 'marubatsu' ? '' : (score ?? ''),
		att.trueMaruCount,
		att.trueBatsuCount,
		bonus.at(fai) ?? '',
		// 操作者が使う列なので触らない
		null
	];
}

/**
 * 終了した全ゲームの結果を、シートに書き込む形（A1から始まる）にする。
 * 途中で参加者が増えたり名前が変わったりしても整合するように、毎回全体を作り直す。
 * @param gameCount 終了していないものも含めたゲームの数
 * @param current 現在のシートの内容
 * @returns conflictsは、シートにすでにある参加者名を別の名前で上書き、または削除することになる箇所
 */
export function buildResults(
	attendantNames: string[],
	games: FinishedGame[],
	gameCount: number,
	current: string[][]
): { values: CellValue[][]; conflicts: string[] } {
	const conflicts: string[] = [];

	/** 名前のセル。同じ内容なら（数式などを壊さないように）触らない */
	const nameCell = (existing: string, name: string): CellValue =>
		name.trim() === '' || name.trim() === existing ? null : name;

	const width = 1 + gameCount * perGame.length;
	const values = Array.from({ length: FIRST_ATTENDANT_ROW + attendantNames.length }, () =>
		Array<CellValue>(width).fill(null)
	);

	values[HEADER_ROW][0] = ATTENDANT_NAME_HEADER;

	attendantNames.forEach((name, i) => {
		const row = FIRST_ATTENDANT_ROW + i;
		const existing = current.at(row)?.at(0)?.trim() ?? '';
		const cell = nameCell(existing, name);
		values[row][0] = cell;

		if (cell !== null && existing !== '') {
			conflicts.push(`A${row + 1}：「${existing}」→「${name.trim()}」`);
		}
	});

	for (const game of games) {
		const { index, title, state } = game;
		const column = 1 + index * perGame.length;
		const existingTitle = current.at(0)?.at(column)?.trim() ?? '';
		const isUntitled = title.trim() === '' && existingTitle === '';
		const { battleMode } = Rule.from(state.rules[0]);

		values[0][column] = nameCell(existingTitle, isUntitled ? `ゲーム${index + 1}` : title);
		values[0][column + 1] = Rule.getActiveRulesText(
			state.rules.flatMap((rule, i) => (rule.isRemoved ? [] : { rule, i })),
			battleMode
		);

		// 最後の列は操作者が使うので、見出しにも触らない
		values[HEADER_ROW].splice(column, perGame.length - 1, ...perGame.slice(0, -1));

		attendantNames.forEach((_, i) => {
			values[FIRST_ATTENDANT_ROW + i].splice(
				column,
				perGame.length,
				...buildResultCells(game, FullAttendantID(i), battleMode)
			);
		});
	}

	// 以前の参加者リストの方が長かった場合、余った行を空にする。
	// リストより下に書かれたメモや集計を消さないように、A列の空欄に当たったら止める
	for (let row = values.length; ; row++) {
		const existing = current.at(row)?.at(0)?.trim() ?? '';

		if (existing === '') {
			break;
		}

		values.push(['', ...Array.from({ length: gameCount }, () => EMPTY_RESULT_CELLS).flat()]);
		conflicts.push(`A${row + 1}：「${existing}」→（削除）`);
	}

	return { values, conflicts };
}
