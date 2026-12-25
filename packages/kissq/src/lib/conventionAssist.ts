import { Rule, type RulePOJO } from './rule';

import type { Attendant } from './attendant';
import type { GameState } from './state';
import type { Team } from './team';
import type { AttendantID, BrandedArray, DataOnly, FullAttendantID, TeamID } from './types';

type BattleMode = 'single' | 'team';

export interface ConventionGame {
	status: 'not-started' | 'in-progress' | 'finished';
	title: string;
	attendantIDs: BrandedArray<FullAttendantID, AttendantID>;
	rules: Rule[];
	state: DataOnly<GameState> | undefined;
	teams: BrandedArray<Team, TeamID> | undefined;
	bonus: BrandedArray<number, FullAttendantID>;
}

export interface ConventionData {
	fullAttendants: BrandedArray<Attendant, FullAttendantID>;
	games: ConventionGame[];
}

/** 個人戦とチーム戦では結果の形が違い、混ざると表示できないので、別々に保存する */
function getStorageKey(battleMode: BattleMode): string {
	return `kissQ.conventionAssist.${battleMode}`;
}

export function loadConvention(battleMode: BattleMode): ConventionData | undefined {
	try {
		const stored = JSON.parse(
			window.localStorage.getItem(getStorageKey(battleMode)) ?? 'null'
		) as ConventionData | null;

		if (!stored || stored.fullAttendants.length === 0) {
			return undefined;
		}

		return {
			fullAttendants: stored.fullAttendants,
			games: stored.games.map((game) => ({
				...game,
				rules: game.rules.map((rule: RulePOJO) => Rule.from(rule))
			}))
		};
	} catch (e) {
		console.error('Failed to load convention data', e);
		return undefined;
	}
}

/** 参加者がいなければ（＝まだ始めていなければ）、保存されているものを消す */
export function saveConvention(battleMode: BattleMode, data: ConventionData): void {
	// 正誤履歴は、全員分のstateに同じものが入っていて容量を圧迫するうえ、終了後は使わないので省く
	const json = JSON.stringify(data, (key, value: unknown) =>
		key === 'history' ? undefined : value
	);

	if (data.fullAttendants.length === 0) {
		window.localStorage.removeItem(getStorageKey(battleMode));
	} else {
		window.localStorage.setItem(getStorageKey(battleMode), json);
	}
}
