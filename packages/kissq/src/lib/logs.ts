import { createContext } from 'svelte';

import { getGameContext, type GameClass } from './gameContext';
import { AttendantID, type BrandedArray, type TeamID } from './types';
import { NotAvailable } from './utils';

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
			rank?: number;
			i: AttendantID;
	  }
	| {
			mode: 'score' | 'MbyN' | 'survival';
			name: string;
			group: number;
			score: number;
			life: Life;
			rank?: number;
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
	teamRank?: number;
	i: AttendantID;
};

interface _LogEntry {
	id?: string;
	startAt: string;
	questionLimit?: number;
	attendantLimitOverall?: number;
	chance?: WasedashikiMode;
	gameTitle: string;
	questionCount: number;
	rules: string;
	teams?: BrandedArray<string, TeamID>;
	firstQuestionShownID?: number | null;
}
interface LogSingleEntry extends _LogEntry {
	mode: 'single';
	state: LogStateSingleEntry[];
}
interface LogTeamEntry extends _LogEntry {
	mode: 'team';
	state: LogStateTeamEntry[];
}
export type LogEntry = LogSingleEntry | LogTeamEntry;

export interface LogFilters {
	row: 'all' | 'won';
	column: ('team' | 'seat' | 'name' | 'score' | 'seatScore' | 'status')[];
	sort: 'newest' | 'oldest';
}

export class LoggerClass {
	Game: GameClass | null = null;

	id: string | null = null;

	constructor(public battleMode: 'single' | 'team') {
		try {
			this.Game = getGameContext();
		} catch {}
	}

	push(): void {
		if (!this.Game) {
			NotAvailable();
		}

		this.id = this.Game.id;
		const logs = this.load();

		logs.push({
			id: this.Game.id,
			startAt: new Date().toLocaleString('ja', {
				timeZone: 'Asia/Tokyo',
				dateStyle: 'short',
				timeStyle: 'long'
			}),
			mode: this.battleMode,
			questionLimit: this.Game.rules[0].questionLimit ?? undefined,
			attendantLimitOverall: this.Game.rules[0].attendantLimitOverall ?? undefined,
			chance: this.Game.rules[0].chance,
			gameTitle: this.Game.gameTitle,
			questionCount: this.Game.currentState.questionCount - 1,
			rules: this.Game.activeRulesText,
			teams: this.battleMode === 'team' ? this.Game.teams.map(({ name }) => name) : undefined,
			firstQuestionShownID: this.Game.firstQuestionShownID,
			state: this._stateToLog() as any[]
		});

		window.localStorage.setItem('logs', JSON.stringify(logs.slice(-100)));
	}

	_stateToLog(): LogStateEntry[] {
		if (!this.Game) {
			NotAvailable();
		}

		const entries = this.Game.currentState.attendants.flatMap<LogStateEntry>((att, ai) => {
			if (!this.Game) {
				NotAvailable();
			}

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
						i: ai,
						rank: this.Game.currentState.ranks[ai]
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
						i: ai,
						rank: this.Game.currentState.ranks[ai]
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
						teamRank: this.Game.currentState.teamRanks[this.Game.attendants[ai].team],
						i: ai
					};
			}
		});

		if (this.battleMode === 'single') {
			return entries.toSorted(
				(a, b) =>
					this.Game!.currentState.ranking.indexOf(a.i) -
					this.Game!.currentState.ranking.indexOf(b.i)
			);
		} else {
			return (entries as LogStateTeamEntry[]).toSorted(
				(a, b) =>
					this.Game!.currentState.teams[b.team].teamScore -
						this.Game!.currentState.teams[a.team].teamScore ||
					(a.seat ?? Infinity) - (b.seat ?? Infinity) ||
					b.score - a.score
			);
		}
	}

	update(): void {
		if (!this.Game) {
			NotAvailable();
		}

		const logs = this.load();

		if (logs.length === 0) {
			return;
		}

		const index = logs.findIndex((log) => log.id === this.id);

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
			firstQuestionShownID: this.Game.firstQuestionShownID,
			state: this._stateToLog() as any[],
			teams: this.battleMode === 'team' ? this.Game.teams.map(({ name }) => name) : undefined
		};

		window.localStorage.setItem('logs', JSON.stringify(logs));
	}

	load() {
		return JSON.parse(window.localStorage.getItem('logs') ?? '[]') as LogEntry[];
	}
}

export const [getLoggerContext, setLoggerContext] = createContext<LoggerClass>();
