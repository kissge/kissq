import { GameState, type AttendantStateValue } from './state';
import { AttendantID, type BrandedArray, type DataOnly } from './types';
import { NotAvailable } from './utils';

import type { Penalty } from './rule';

abstract class HistoryEntry {
	abstract type: string;
	abstract toString(state: SuccinctGameState): string;
	abstract reducer(state: GameState): GameState;
	abstract reducerTeam(state: GameState): GameState;

	uid: string;

	constructor() {
		this.uid = Math.random().toString(36).slice(2);
	}
}

interface SuccinctGameState {
	attendants: BrandedArray<{ name: string }, AttendantID>;
}

type HistoryEntryType =
	| MaruHistoryEntry
	| BatsuHistoryEntry
	| ThroughHistoryEntry
	| RemoveHistoryEntry
	| WinHistoryEntry
	| LoseHistoryEntry
	| EditHistoryEntry
	| BulkAdjustHistoryEntry
	| ChangeGroupHistoryEntry
	| AddStarHistoryEntry;

export type { HistoryEntryType as HistoryEntry };

export class MaruHistoryEntry extends HistoryEntry {
	type = 'maru' as const;

	constructor(
		public attendantID: AttendantID,
		public multiplier: number = 1
	) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 正解`;
	}

	reducer(state: GameState): GameState {
		const att = state.attendants[this.attendantID];

		state.increaseQuestionCount();
		const { maruCount, score, life, trophyCount, yasuCount, otherScoreDiff } = att.processMaru(
			this.multiplier,
			false
		);

		if (att.life === 'alive' && life === 'won') {
			state.latestEvent = { type: 'won', target: 'single', attendantID: this.attendantID };
		}

		if (att.life !== 'won' && life === 'won') {
			att.lifeChangedAt = state.questionCount;
		}

		att.maruCount = maruCount;
		att.score = score;
		att.life = life;
		att.trophyCount = trophyCount;
		att.yasuCount = yasuCount;
		++att.trueMaruCount;

		if (otherScoreDiff === 'transit') {
			state.attendants.forEach((a, ai) => {
				if (ai !== this.attendantID && a.isLizhi) {
					a.score = 0;
				}
			});
		} else if (otherScoreDiff !== 0) {
			state.attendants.forEach((a, ai) => {
				if (ai !== this.attendantID && a.life === 'alive') {
					a.score += otherScoreDiff;
					if (a.score <= 0) {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				}
			});
		}

		state.updateRanking();

		if (life === 'alive' && att.processMaru(1, true).life === 'won') {
			if (att.rule.transit) {
				state.latestEvent = { type: 'transit', target: 'single', attendantID: this.attendantID };
			} else if (att.processBatsu().life === 'lost') {
				state.latestEvent = {
					type: 'double-lizhi',
					target: 'single',
					attendantID: this.attendantID
				};
			} else {
				state.latestEvent = { type: 'lizhi', target: 'single', attendantID: this.attendantID };
			}
		}

		if (att.rule.attendantLimitOverall != null) {
			if (
				state.attendants.filter((a) => a.life === 'won').length >= att.rule.attendantLimitOverall
			) {
				state.attendants.forEach((a) => {
					if (a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		if (att.rule.attendantLimit != null) {
			if (
				state.attendants.filter((a) => a.group === att.group && a.life === 'won').length >=
				att.rule.attendantLimit
			) {
				state.attendants.forEach((a) => {
					if (a.group === att.group && a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		return state;
	}

	reducerTeam(state: GameState): GameState {
		const { ti, team } = state.getTeamByAttendantID(this.attendantID);
		const att = state.attendants[this.attendantID];

		state.increaseQuestionCount();
		const { maruCount, score, life, trophyCount, yasuCount, teamScore, teamLife } =
			team.processMaru(this.attendantID, this.multiplier);

		if (team.teamLife === 'alive' && teamLife === 'won') {
			state.latestEvent = { type: 'won', target: 'team', teamID: ti };
		}

		if (team.teamLife !== 'won' && teamLife === 'won') {
			team.lifeChangedAt = state.questionCount;
		}

		att.maruCount = maruCount;
		att.score = score;
		att.life = life;
		att.trophyCount = trophyCount;
		att.yasuCount = yasuCount;
		++att.trueMaruCount;
		team.teamScore = teamScore;
		team.teamLife = teamLife;

		if (
			teamLife === 'alive' &&
			team.attendantIDsPerSeat
				.flat()
				.some((ai) => ai != null && team.processMaru(ai, this.multiplier).teamLife === 'won')
		) {
			if (att.rule.transit) {
				state.latestEvent = { type: 'transit', target: 'team', teamID: ti };
			} else {
				state.latestEvent = { type: 'lizhi', target: 'team', teamID: ti };
			}
		}
		return state;
	}
}

export class BatsuHistoryEntry extends HistoryEntry {
	type = 'batsu' as const;

	constructor(
		public attendantID: AttendantID,
		public increaseQuestionCount: boolean,
		public penalty: Penalty | null = null
	) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 誤答`;
	}

	reducer(state: GameState): GameState {
		const att = state.attendants[this.attendantID];

		if (this.increaseQuestionCount) {
			state.increaseQuestionCount();
		}

		const { maruCount, batsuCount, score, life, yasuCount } = att.processBatsu(this.penalty);

		if (att.life !== 'lost' && life === 'lost') {
			att.lifeChangedAt = -state.questionCount;
		}

		att.maruCount = maruCount;
		att.batsuCount = batsuCount;
		att.score = score;
		att.life = life;
		att.yasuCount = yasuCount;
		att.lastPenalty = this.penalty;
		++att.trueBatsuCount;

		return state;
	}

	reducerTeam(state: GameState): GameState {
		const { ti, team } = state.getTeamByAttendantID(this.attendantID);
		const att = state.attendants[this.attendantID];

		if (this.increaseQuestionCount) {
			state.increaseQuestionCount();
		}

		const { maruCount, batsuCount, score, life, yasuCount, teamScore, teamLife } =
			team.processBatsu(this.attendantID, this.penalty);
		att.maruCount = maruCount;
		att.batsuCount = batsuCount;
		att.score = score;
		att.life = life;
		att.yasuCount = yasuCount;
		att.lastPenalty = this.penalty;
		++att.trueBatsuCount;
		team.teamScore = teamScore;
		team.teamLife = teamLife;

		if (att.rule.mode === 'aql') {
			// 同じ枠も巻き添えでリセット
			team.attendantIDsPerSeat
				.find((seat) => seat?.includes(this.attendantID))
				?.forEach((ai2) => {
					state.attendants[ai2].score = 0;
				});

			// 巻き添えを踏まえないとteamScoreは確定しないので再計算
			team.teamScore = state.teams[ti].calculateTeamScore(this.attendantID, score);

			// 相手の封鎖解除
			for (const [ti2, team2] of state.teams.entries()) {
				if (ti === ti2) {
					continue;
				}

				for (const seat of team2.attendantIDsPerSeat) {
					for (const ai of seat ?? []) {
						const att = state.attendants[ai];
						if (att.life === 'lost') {
							att.life = 'alive';
							--att.batsuCount;
							break;
						}
					}
				}
			}
		}

		return state;
	}
}

export class ThroughHistoryEntry extends HistoryEntry {
	type = 'through' as const;

	toString(): string {
		return 'スルー';
	}

	reducer(state: GameState): GameState {
		state.increaseQuestionCount();
		return state;
	}

	reducerTeam(state: GameState): GameState {
		state.increaseQuestionCount();
		return state;
	}
}

export class RemoveHistoryEntry extends HistoryEntry {
	type = 'remove' as const;

	constructor(public attendantID: AttendantID) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 削除`;
	}

	reducer(state: GameState): GameState {
		state.attendants[this.attendantID].life = 'removed';
		state.ranking = state.ranking.filter((i) => i !== this.attendantID);
		return state;
	}

	reducerTeam(state: GameState): GameState {
		state.attendants[this.attendantID].life = 'removed';
		state.ranking = state.ranking.filter((i) => i !== this.attendantID);
		const team = state.getTeamByAttendantID(this.attendantID).team;
		team.teamScore = team.calculateTeamScore();
		return state;
	}
}

export class WinHistoryEntry extends HistoryEntry {
	type = 'win' as const;

	constructor(public attendantID: AttendantID) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 勝利`;
	}

	reducer(state: GameState): GameState {
		const att = state.attendants[this.attendantID];
		att.life = 'won';
		att.trophyCount++;

		if (att.rule.attendantLimitOverall != null) {
			if (
				state.attendants.filter((a) => a.life === 'won').length >= att.rule.attendantLimitOverall
			) {
				state.attendants.forEach((a) => {
					if (a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		if (att.rule.attendantLimit != null) {
			if (
				state.attendants.filter((a) => a.group === att.group && a.life === 'won').length >=
				att.rule.attendantLimit
			) {
				state.attendants.forEach((a) => {
					if (a.group === att.group && a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		return state;
	}

	reducerTeam(state: GameState): GameState {
		const { team } = state.getTeamByAttendantID(this.attendantID);
		team.teamLife = 'won';
		return state;
	}
}

export class LoseHistoryEntry extends HistoryEntry {
	type = 'lose' as const;

	constructor(public attendantID: AttendantID) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 失格`;
	}

	reducer(state: GameState): GameState {
		state.attendants[this.attendantID].life = 'lost';
		return state;
	}

	reducerTeam(state: GameState): GameState {
		const { team } = state.getTeamByAttendantID(this.attendantID);
		team.teamLife = 'lost';
		return state;
	}
}

export class EditHistoryEntry extends HistoryEntry {
	type = 'edit' as const;

	constructor(
		public attendantID: AttendantID,
		public newState: AttendantStateValue
	) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} 手編集`;
	}

	reducer(state: GameState): GameState {
		const att = state.attendants[this.attendantID];

		att.trophyCount = this.newState.trophyCount;
		att.life = this.newState.life;
		att.maruCount = this.newState.maruCount;
		att.batsuCount = this.newState.batsuCount;
		att.trueMaruCount = this.newState.maruCount;
		att.trueBatsuCount = this.newState.batsuCount;
		att.yasuCount = this.newState.yasuCount;
		att.score = this.newState.score;

		if (att.rule.attendantLimitOverall != null) {
			if (
				state.attendants.filter((a) => a.life === 'won').length >= att.rule.attendantLimitOverall
			) {
				state.attendants.forEach((a) => {
					if (a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		if (att.rule.attendantLimit != null) {
			if (
				state.attendants.filter((a) => a.group === att.group && a.life === 'won').length >=
				att.rule.attendantLimit
			) {
				state.attendants.forEach((a) => {
					if (a.group === att.group && a.life === 'alive') {
						a.life = 'lost';
						a.lifeChangedAt = -state.questionCount;
					}
				});
			}
		}

		return state;
	}

	reducerTeam(): GameState {
		throw new Error('Not implemented');
	}
}

export class BulkAdjustHistoryEntry extends HistoryEntry {
	type = 'bulk-adjust' as const;

	constructor(
		public attendantIDs: AttendantID[],
		public scoreDiff: number
	) {
		super();
	}

	toString(): string {
		return `${this.attendantIDs.length}人まとめて ${this.scoreDiff > 0 ? '+' : ''}${this.scoreDiff}`;
	}

	reducer(state: GameState): GameState {
		for (const attendantID of this.attendantIDs) {
			const att = state.attendants[attendantID];
			att.score += this.scoreDiff;
		}
		return state;
	}

	reducerTeam(): GameState {
		throw new Error('Not implemented');
	}
}

export class ChangeGroupHistoryEntry extends HistoryEntry {
	type = 'change-group' as const;

	constructor(
		public attendantID: AttendantID,
		public newGroup: number
	) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} グループ変更`;
	}

	reducer(state: GameState): GameState {
		state.attendants[this.attendantID].group = this.newGroup;
		state.attendants[this.attendantID].rule = state.rules[this.newGroup];
		return state;
	}

	reducerTeam(state: GameState): GameState {
		state.attendants[this.attendantID].group = this.newGroup;
		state.attendants[this.attendantID].rule = state.rules[this.newGroup];
		return state;
	}
}

export class AddStarHistoryEntry extends HistoryEntry {
	type = 'add-star' as const;

	constructor(public attendantID: AttendantID) {
		super();
	}

	toString(state: SuccinctGameState): string {
		return `${state.attendants[this.attendantID].name || 'プレイヤー ' + (this.attendantID + 1)} ★付与`;
	}

	reducer(state: GameState): GameState {
		const att = state.attendants[this.attendantID];
		att.starCount++;

		return state;
	}

	reducerTeam(state: GameState): GameState {
		const att = state.attendants[this.attendantID];
		att.starCount++;

		return state;
	}
}

export function rebuildHistoryEntry(pojo: HistoryEntryType): HistoryEntryType {
	{
		switch (pojo.type) {
			case 'maru':
				return new MaruHistoryEntry(pojo.attendantID, pojo.multiplier);
			case 'batsu':
				return new BatsuHistoryEntry(pojo.attendantID, pojo.increaseQuestionCount, pojo.penalty);
			case 'through':
				return new ThroughHistoryEntry();
			case 'remove':
				return new RemoveHistoryEntry(pojo.attendantID);
			case 'win':
				return new WinHistoryEntry(pojo.attendantID);
			case 'lose':
				return new LoseHistoryEntry(pojo.attendantID);
			case 'edit':
				return new EditHistoryEntry(pojo.attendantID, pojo.newState);
			case 'bulk-adjust':
				return new BulkAdjustHistoryEntry(pojo.attendantIDs, pojo.scoreDiff);
			case 'change-group':
				return new ChangeGroupHistoryEntry(pojo.attendantID, pojo.newGroup);
			case 'add-star':
				return new AddStarHistoryEntry(pojo.attendantID);
			default:
				throw new Error(
					`Unknown history entry type: ${(pojo satisfies never as { type: any }).type}`
				);
		}
	}
}

export function getDisplayText(
	entry: DataOnly<HistoryEntryType>,
	state: SuccinctGameState | undefined
): string {
	const attendantID =
		'attendantID' in entry && typeof entry.attendantID === 'number'
			? AttendantID(entry.attendantID)
			: null;
	const name =
		attendantID != null
			? // oxlint-disable-next-line typescript/prefer-nullish-coalescing
				state?.attendants[attendantID]?.name || `プレイヤー${attendantID + 1}`
			: null;

	switch (entry.type) {
		case 'maru':
			return `${entry.multiplier !== 1 ? entry.multiplier : ''}○ ${name}`;
		case 'batsu':
			return `× ${name}`;
		case 'through':
			return `スルー`;
		case 'remove':
			return `削除 ${name}`;
		case 'win':
			return `勝利 ${name}`;
		case 'lose':
			return `失格 ${name}`;
		case 'edit':
			return `手編集 ${name}`;
		case 'bulk-adjust':
			return `まとめて ${name}`;
		case 'change-group':
			return `グループ変更 ${name}`;
		case 'add-star':
			return `★ ${name}`;
		default:
			NotAvailable(entry satisfies never);
	}
}
