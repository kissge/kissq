const perGame = [
	'勝ち抜け・失格',
	'順位',
	'得点',
	'正答数',
	'誤答数',
	'ボーナス',
	'（数式などを書く欄）'
];

/**
 * 「テンプレ設定」で、連携中のシートの左上（A1）から書き込む内容。1行が1つの配列に対応する。
 *
 * - 手入力したときと同じ扱いになるので、「=SUM(E2:E100)」のような数式も書ける
 * - 空文字列 '' のセルは空になる。行ごとに列数が違っていてもよい（足りない分のセルには触らない）
 */
export const sheetTemplate: string[][] = [
	['', '（ゲーム1）', '', '', '', '', '', '', '（ゲーム2）'],
	['プレイヤー名', ...perGame, ...perGame],
	['（プレイヤー1）'],
	['（プレイヤー2）']
];

/** シートの内容（A1から始まる）から、参加者の名前と各ゲームの名前を読み取る */
export function parseSheet(values: string[][]): { attendantNames: string[]; gameTitles: string[] } {
	// A3, A4, ...（空欄の行は飛ばす）
	const attendantNames = values
		.slice(2)
		.map((row) => row.at(0)?.trim() ?? '')
		.filter((name) => name !== '');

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
