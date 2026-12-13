import { createContext } from 'svelte';

import { getGameContext } from './gameContext';
import { AttendantID, type BrandedArray, type TeamID } from './types';

import type { WasedashikiMode } from './serial';
import type { Life, TeamLife } from './state';

export type LogStateEntry = LogStateSingleEntry | LogStateTeamEntry;

export type LogStateSingleEntry =
	| {
			mode: 'marubatsu';
			name: string;
			group: number;
			maruCount: number;
			batsuCount: number;
			life: Life;
			i: AttendantID;
	  }
	| {
			mode: 'score' | 'MbyN' | 'survival';
			name: string;
			group: number;
			score: number;
			life: Life;
			i: AttendantID;
	  };
export type LogStateTeamEntry = {
	mode: 'aql' | 'product' | 'sum';
	name: string;
	group: number;
	team: TeamID;
	seat: number | null;
	score: number;
	life: Life;
	teamScore: number;
	teamLife: TeamLife;
	i: AttendantID;
};

export interface LogEntry {
	startAt: string;
	mode?: 'single' | 'team';
	questionLimit?: number;
	attendantLimitOverall?: number;
	chance?: WasedashikiMode;
	gameTitle: string;
	questionCount: number;
	rules: string;
	teams?: BrandedArray<string, TeamID>;
	state: LogStateEntry[];
}

export interface LogFilters {
	row: 'all' | 'won';
	column: ('team' | 'seat' | 'name' | 'score' | 'seatScore' | 'status')[];
	sort: 'newest' | 'oldest';
}

export class LoggerClass {
	Game = getGameContext();

	startAt: string | null = null;

	constructor(public battleMode: 'single' | 'team') {}

	push(): void {
		const logs = this.load();

		this.startAt = new Date().toLocaleString('ja', {
			timeZone: 'Asia/Tokyo',
			dateStyle: 'short',
			timeStyle: 'long'
		});

		logs.push({
			startAt: this.startAt,
			mode: this.battleMode,
			questionLimit: this.Game.rules[0].questionLimit ?? undefined,
			attendantLimitOverall: this.Game.rules[0].attendantLimitOverall ?? undefined,
			chance: this.Game.rules[0].chance,
			gameTitle: this.Game.gameTitle,
			questionCount: this.Game.currentState.questionCount - 1,
			rules: this.Game.activeRulesText,
			teams: this.battleMode === 'team' ? this.Game.teams.map(({ name }) => name) : undefined,
			state: this._stateToLog()
		});

		window.localStorage.setItem('logs', JSON.stringify(logs.slice(-100)));
	}

	_stateToLog(): LogStateEntry[] {
		const entries = this.Game.currentState.attendants.flatMap<LogStateEntry>((att, ai) => {
			if (att.life === 'removed') {
				return [];
			}

			switch (att.rule.mode) {
				case 'marubatsu':
					return {
						mode: 'marubatsu',
						name: att.name,
						group: this.Game.currentState.attendants[ai].group,
						maruCount: att.maruCount,
						batsuCount: att.batsuCount,
						life: att.life,
						i: ai
					};
				case 'score':
				case 'MbyN':
				case 'survival':
					return {
						mode: att.rule.mode,
						name: att.name,
						group: this.Game.currentState.attendants[ai].group,
						score: att.score,
						life: att.life,
						i: ai
					};
				case 'aql':
				case 'product':
				case 'sum':
					return {
						mode: att.rule.mode,
						name: att.name,
						group: this.Game.currentState.attendants[ai].group,
						score: att.score,
						life: att.life,
						team: this.Game.attendants[ai].team,
						seat: att.rule.mode === 'sum' ? null : this.Game.attendants[ai].seat,
						teamScore: this.Game.currentState.teams[this.Game.attendants[ai].team].teamScore,
						teamLife: this.Game.currentState.teams[this.Game.attendants[ai].team].teamLife,
						i: ai
					};
			}
		});

		if (this.battleMode === 'single') {
			return entries.toSorted(
				(a, b) =>
					this.Game.currentState.ranking.indexOf(a.i) - this.Game.currentState.ranking.indexOf(b.i)
			);
		} else {
			return (entries as LogStateTeamEntry[]).toSorted(
				(a, b) =>
					this.Game.currentState.teams[b.team].teamScore -
						this.Game.currentState.teams[a.team].teamScore ||
					(a.seat ?? Infinity) - (b.seat ?? Infinity) ||
					b.score - a.score
			);
		}
	}

	update(): void {
		const logs = this.load();

		if (logs.length === 0) {
			return;
		}

		const index = logs.findIndex((log) => log.startAt === this.startAt);

		if (index === -1) {
			throw new Error('LoggerClass.update: log entry not found');
		}

		logs[index] = {
			...logs[index],
			questionLimit: this.Game.rules[0].questionLimit ?? undefined,
			attendantLimitOverall: this.Game.rules[0].attendantLimitOverall ?? undefined,
			chance: this.Game.rules[0].chance,
			gameTitle: this.Game.gameTitle,
			questionCount: this.Game.currentState.questionCount - 1,
			rules: this.Game.activeRulesText,
			state: this._stateToLog(),
			teams: this.battleMode === 'team' ? this.Game.teams.map(({ name }) => name) : undefined
		};

		window.localStorage.setItem('logs', JSON.stringify(logs));
	}

	load() {
		return JSON.parse(window.localStorage.getItem('logs') ?? '[]') as LogEntry[];
	}
}

export const [getLoggerContext, setLoggerContext] = createContext<LoggerClass>();
