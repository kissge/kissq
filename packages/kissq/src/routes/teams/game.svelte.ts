import { createContext } from 'svelte';
import { SvelteDate } from 'svelte/reactivity';

import se2 from '$lib/assets/se2.mp3';
import { han2zen, type Attendant } from '$lib/attendant';
import { GameClassBase } from '$lib/game';
import { BatsuHistoryEntry, type HistoryEntry } from '$lib/historyEntry';
import { Rule } from '$lib/rule';
import { playSound } from '$lib/sound';
import { GameState, type GameEvent } from '$lib/state';
import { AttendantID, BrandedArray, TeamID } from '$lib/types';
import { getRankingOf } from '$lib/utils';

import type { LoggerClass } from '$lib/logs';
import type { WasedashikiMode } from '$lib/serial';
import type { Team, TeamDetails } from '$lib/team';

export class TeamGameClass extends GameClassBase {
	battleMode = 'team' as const;

	attendants = $state(BrandedArray<Attendant, AttendantID>([]));
	teams = $state(BrandedArray<Team, TeamID>([]));
	rules = $state([
		Rule.from({
			mode: 'aql',
			chance: 'single',
			win: 200,
			lose: null,
			questionLimit: 40,
			attendantLimit: null,
			maru: 1,
			batsu: 'updown',
			transit: false,
			yasuPerMaru: null,
			yasuMode: 'constant',
			yasuPerBatsu: 0,
			roulette: null,
			bulkAdjustment: null,
			multiplyMinimum: 0,
			attendantLimitOverall: null,
			combo: null,
			autoUpgrade: false
		})
	]);
	history = $state<HistoryEntry[]>([]);
	gameTitle = $state('');
	totalQuestionCount = $state(0);
	previousTrophyGetters = $state<AttendantID[]>([]);
	playSounds = $state(true);
	wasedashikiMode = $state<WasedashikiMode>();
	starName = $state<string>();
	isConventionAssistActive = $state(false);
	gameStartedAt = $state(new SvelteDate());
	companionSessionID = $state<string | null>(
		typeof location !== 'undefined' ? new URLSearchParams(location.search).get('session') : null
	);

	// dummy
	orderingMode = 'manual' as const;
	orderedAttendants = [];
	enableRating = false;
	effect2Name = undefined;
	effect3Name = undefined;
	showBanner: (event: GameEvent, duration?: number) => void = () => {};
	bulkAdjustmentScore = null;
	bulkAdjust = () => {};
	addBulkAdjustmentTarget = () => {};

	Logger!: LoggerClass;
	onGroupUpgrade?: (
		targets: { attendantID: AttendantID; beforeGroupID: number; afterGroupID: number }[]
	) => void;

	currentState = $derived(
		this.history.reduce(
			(state, entry, index) =>
				entry
					.reducerTeam(state.clearLatestEvent().setHistory(this.history.slice(0, index + 1)))
					.updateRanking()
					.checkIfFinished(),
			new GameState(this.attendants, this.rules, this.teams).updateRanking(this.enableRating)
		)
	);

	attendantsPerTeam = $derived.by(() => {
		const teams = this.teams.map<TeamDetails | undefined>((team, ti) => ({
			...team,
			ti,
			seats: []
		}));
		for (const att of this.attendants) {
			teams[att.team] ??= {
				name: '',
				manualOrder: att.team,
				hidden: false,
				totalStats: { won: 0, lost: 0, draw: 0 },
				ti: att.team,
				seats: []
			};
		}
		const atts = this.attendants.reduce(
			(acc, att, ai) => {
				acc[att.team].seats[att.seat] ??= [];
				acc[att.team].seats[att.seat]!.push({ att, ai });
				return acc;
			},
			teams as BrandedArray<TeamDetails, TeamID>
		);

		return atts;
	});

	activeRules = $derived(this.rules.flatMap((rule, i) => (rule.isRemoved ? [] : { rule, i })));
	activeRulesText = $derived(Rule.getActiveRulesText(this.activeRules, 'team'));

	windowTitle = $derived.by(() => this._windowTitle);

	/**
	 * 現在のスコアでのチームランキング（同率を考慮）
	 * 添字はteamID、値は順位（1位が1、2位が2、同率の場合は同じ順位）
	 */
	get scoreTeamRanks(): BrandedArray<number, TeamID> {
		return getRankingOf(this.currentState.teams, (t) => t.sortScore());
	}

	get latestTeamDetails(): BrandedArray<TeamDetails, TeamID> {
		return this.attendantsPerTeam.map(({ totalStats, ...team }) => ({
			...team,
			totalStats: {
				won: totalStats.won + (this.currentState.teams[team.ti].teamLife === 'won' ? 1 : 0),
				lost: totalStats.lost + (this.currentState.teams[team.ti].teamLife === 'lost' ? 1 : 0),
				draw: totalStats.draw + (this.currentState.teams[team.ti].teamLife === 'draw' ? 1 : 0)
			}
		}));
	}

	addAttendant({ name, teamID }: { name?: string; teamID?: TeamID }): Attendant {
		if (teamID === undefined) {
			throw new Error('teamID is required');
		}

		const attendant: Attendant = {
			name: han2zen(name ?? ''),
			group: 0,
			team: teamID,
			seat: Math.max(0, this.attendantsPerTeam[teamID].seats.length - 1),
			trophyCount: 0,
			starCount: 0,
			totalScore: { maru: 0, batsu: 0 },
			manualOrder: this.attendants.length
		};
		this.attendants.push(attendant);
		return attendant;
	}

	handlePasteEvent(event: ClipboardEvent, attendantID: AttendantID, teamID: TeamID): Attendant[] {
		const text = (event.clipboardData?.getData('text') ?? '').trim();
		const lines = text.split(/[\r\n]+/);
		const added: Attendant[] = [];
		if (lines.length >= 2) {
			event.preventDefault();
			const atts = this.attendantsPerTeam[teamID].seats.flat().filter((a) => a != null);
			const offset = atts.findIndex(({ ai }) => ai === attendantID);
			lines.forEach((line, i) => {
				if (offset + i < atts.length) {
					atts[offset + i].att.name = line;
					atts[offset + i].att.trophyCount = 0;
				} else {
					added.push(this.addAttendant({ teamID, name: line }));
				}
			});
		}

		return added;
	}

	// oxlint-disable-next-line typescript/require-await
	async clickBatsu(attendantID: AttendantID, playSounds_: boolean = true) {
		const single =
			this.currentState.attendants[attendantID].rule.chance === 'single' ||
			this.wasedashikiMode === 'single' ||
			this.wasedashikiMode === 'handicap';
		this.history.push(new BatsuHistoryEntry(attendantID, single));
		if (this.playSounds && playSounds_) {
			playSound(se2);
		}
	}
}

export const [getTeamGameContext, setTeamGameContext] = createContext<TeamGameClass>();
