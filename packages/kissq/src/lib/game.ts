import { SvelteDate } from 'svelte/reactivity';

import se1 from '$lib/assets/se1.mp3';
import se3 from '$lib/assets/se3.mp3';

import {
	BatsuHistoryEntry,
	ChangeGroupHistoryEntry,
	MaruHistoryEntry,
	rebuildHistoryEntry,
	ThroughHistoryEntry,
	type HistoryEntry
} from './historyEntry';
import { LoggerClass } from './logs';
import { Rule, type RulePOJO } from './rule';
import { playSound } from './sound';
import { AttendantID, BrandedArray, type DataOnly, type TeamID } from './types';
import { lastResortStringify } from './utils';

import type { Attendant } from './attendant';
import type { WasedashikiMode } from './serial';
import type { GameEvent, GameState } from './state';
import type { Team } from './team';
import type { WasedashikiClass } from './wasedashiki.svelte';

export abstract class GameClassBase {
	abstract readonly battleMode: 'single' | 'team';

	abstract id: string;

	abstract attendants: BrandedArray<Attendant, AttendantID>;
	abstract teams: BrandedArray<Team, TeamID>;
	abstract rules: Rule[];
	abstract history: HistoryEntry[];
	abstract gameTitle: string;
	abstract totalQuestionCount: number;
	abstract previousTrophyGetters: AttendantID[];
	abstract currentState: GameState;
	abstract playSounds: boolean;
	abstract wasedashikiMode: WasedashikiMode | undefined;
	abstract activeRulesText: string;
	abstract orderingMode: 'ranking' | 'manual';
	abstract orderedAttendants: AttendantID[];
	abstract enableRating: boolean;
	abstract effect2Name: string | undefined;
	abstract effect3Name: string | undefined;
	abstract starName: string | undefined;
	abstract isConventionAssistActive: boolean;
	abstract showBanner: (event: GameEvent, duration?: number) => void;
	abstract bulkAdjustmentScore: number | null;
	abstract bulkAdjust(): void;
	abstract addBulkAdjustmentTarget(attendantID: AttendantID): void;
	abstract gameStartedAt: SvelteDate;
	abstract companionSessionID: string | null;
	abstract firstQuestionShownID: number | null;

	abstract Logger: LoggerClass;
	abstract onGroupUpgrade?: (
		targets: { attendantID: AttendantID; beforeGroupID: number; afterGroupID: number }[]
	) => void;

	abstract addAttendant(options: { name?: string; teamID?: number }): Attendant;
	abstract clickBatsu(attendantID: AttendantID, playSounds_?: boolean): Promise<void>;

	get _windowTitle() {
		return `kissQ -
		${this.gameTitle ? this.gameTitle + ' - ' : ''}
		${this.currentState.attendants
			.flatMap(({ name, life }) => (life !== 'removed' ? [name.slice(0, 3) || '👤'] : []))
			.join('・')}
		- クイズ得点板のkissQ`;
	}

	get latestAttendants(): BrandedArray<Attendant, AttendantID> {
		return this.attendants.map((att, ai) => ({
			...att,
			trophyCount: this.currentState.attendants[ai].trophyCount,
			starCount: this.currentState.attendants[ai].starCount,
			totalScore: {
				maru: att.totalScore.maru + this.currentState.attendants[ai].trueMaruCount,
				batsu: att.totalScore.batsu + this.currentState.attendants[ai].trueBatsuCount
			},
			group: this.currentState.attendants[ai].group
		}));
	}

	toJSON() {
		return Object.fromEntries([
			...Keys.map((key) => [key, this[key]]),
			['serializedAt', new Date()]
		]) as GameClassSerialized;
	}

	inject({
		Logger,
		onGroupUpgrade
	}: {
		Logger: LoggerClass;
		onGroupUpgrade?: (
			targets: { attendantID: AttendantID; beforeGroupID: number; afterGroupID: number }[]
		) => void;
	}) {
		this.Logger = Logger;
		this.onGroupUpgrade = onGroupUpgrade;
	}

	clearHistory(Wasedashiki: WasedashikiClass) {
		this.previousTrophyGetters = [];
		this.currentState.attendants.forEach((att, ai) => {
			if (att.life === 'won') {
				this.previousTrophyGetters.push(ai);
			}

			this.attendants[ai].trophyCount = att.trophyCount;
			this.attendants[ai].totalScore = {
				maru: att.totalScore.maru + att.trueMaruCount,
				batsu: att.totalScore.batsu + att.trueBatsuCount
			};
			this.attendants[ai].group = att.group;
		});
		this.totalQuestionCount += this.currentState.questionCount - 1;
		this.id = `${Date.now()}${Math.random()}`;
		this.firstQuestionShownID = null;

		if (this.battleMode === 'team') {
			this.currentState.teams.forEach(({ teamLife }, ti) => {
				this.teams[ti].totalStats = {
					won: this.teams[ti].totalStats.won + (teamLife === 'won' ? 1 : 0),
					lost: this.teams[ti].totalStats.lost + (teamLife === 'lost' ? 1 : 0),
					draw: this.teams[ti].totalStats.draw + (teamLife === 'draw' ? 1 : 0)
				};
			});
		}

		this.Logger.push();

		const newAttendants = BrandedArray<Attendant, AttendantID>([...this.attendants]);
		const removedIndex: number[] = [];
		for (let i = AttendantID(0), j = 0; i < newAttendants.length; i++) {
			if (this.currentState.attendants[i].life === 'removed') {
				removedIndex.push(i);
				j--;
			} else {
				if (j < 0) {
					Wasedashiki.buttonMapping[AttendantID(i + j)] = Wasedashiki.buttonMapping[i];
					delete Wasedashiki.buttonMapping[i];
				}
			}
		}
		removedIndex.toReversed().forEach((i) => {
			newAttendants.splice(i, 1);
		});
		this.attendants = newAttendants;

		this.previousTrophyGetters = this.previousTrophyGetters.flatMap((ai) => {
			if (removedIndex.includes(ai)) {
				return [];
			} else {
				const newIndex = ai - removedIndex.filter((i) => i < ai).length;
				return [AttendantID(newIndex)];
			}
		});

		if (this.onGroupUpgrade && this.rules[0].autoUpgrade) {
			const targets = [];
			for (const attendantID of this.previousTrophyGetters) {
				const beforeGroupID = this.attendants[attendantID].group;
				const afterGroupID = beforeGroupID + 1;

				if (afterGroupID < this.rules.length) {
					this.attendants[attendantID].group = afterGroupID;
					targets.push({ attendantID, beforeGroupID, afterGroupID });
				}
			}

			if (targets.length > 0) {
				this.onGroupUpgrade(targets);
			}
		}

		this.history = [];
		this.gameStartedAt = new SvelteDate();
	}

	updateRules(
		rules: Rule[],
		Wasedashiki: WasedashikiClass,
		doClear: boolean,
		resetGroups: 'reset' | 'keep'
	) {
		if (doClear) {
			this.clearHistory(Wasedashiki);
		}

		rules.forEach((rule) => rule.sanitize(this.wasedashikiMode));

		const removedIndices = rules.flatMap(({ isRemoved }, i) => (isRemoved ? [i] : []));
		const remapGroup = (group: number) =>
			resetGroups === 'reset'
				? 0
				: Math.max(0, group - removedIndices.filter((i) => i <= group).length);

		this.attendants.forEach((att) => (att.group = remapGroup(att.group)));
		const filteredRules = rules.filter(({ isRemoved }) => !isRemoved);
		// スコアを維持する場合、履歴に残っているグループ変更も新しいグループ番号に合わせる
		// また、シングル・エンドレスが切り替わっている場合、問題カウントが狂うので書き換える
		const single = Rule.determineChance(this.wasedashikiMode, filteredRules[0].chance) === 'single';

		this.history = this.history.map((entry) =>
			entry.type === 'change-group'
				? new ChangeGroupHistoryEntry(entry.attendantID, remapGroup(entry.newGroup))
				: !doClear && entry.type === 'batsu'
					? new BatsuHistoryEntry(entry.attendantID, single, entry.penalty)
					: entry
		);
		this.rules = filteredRules;
	}

	clickMaru(attendantID: AttendantID, playSounds_: boolean = true) {
		this.history.push(new MaruHistoryEntry(attendantID));
		if (this.playSounds && playSounds_) {
			playSound(se1);
		}
	}

	clickEffect2(attendantID: AttendantID) {
		this.history.push(new MaruHistoryEntry(attendantID, 2));
		if (this.playSounds) {
			playSound(se1);
			setTimeout(() => playSound(se1), 150);
		}
		this.showBanner({ type: 'effect2', target: 'single', attendantID });
	}

	clickEffect3(attendantID: AttendantID) {
		this.history.push(new MaruHistoryEntry(attendantID, 3));
		if (this.playSounds) {
			playSound(se1);
			setTimeout(() => playSound(se1), 150);
			setTimeout(() => playSound(se1), 300);
		}
		this.showBanner({ type: 'effect3', target: 'single', attendantID });
	}

	clickThrough() {
		this.history.push(new ThroughHistoryEntry());
		if (this.playSounds) {
			playSound(se3);
		}
	}

	clickUndo() {
		this.history.pop();
	}

	setChance(chance: WasedashikiMode) {
		this.wasedashikiMode = chance;
		this.rules.forEach((rule) => rule.sanitize(chance));
	}

	getGroupColor(groupID: number): string {
		return `hsl(${(360 / this.rules.length) * groupID}, 70%, 40%)`;
	}

	loadFromSerialized(
		serialized: GameClassSerialized,
		target: 'attendants' | 'rules' | 'scores'
	): void {
		Object.entries(serialized).forEach(([key, value]) => {
			if (key === 'rules') {
				if (target === 'attendants') {
					// ルールは復元しないので、グループ数と矛盾がないようにだけする
					const groups = Math.max(...serialized.attendants.map(({ group }) => group)) + 1;
					if (groups > serialized.rules.length) {
						this.rules.push(
							...Array.from({ length: groups - this.rules.length }, () => this.rules[0])
						);
					}
				} else {
					this.rules = (value as RulePOJO[]).map((rule) => Rule.from(rule));
				}
			} else if (key === 'history') {
				if (target === 'scores') {
					this.history = (value as HistoryEntry[]).map((entry) => rebuildHistoryEntry(entry));
				}
			} else if (key === 'gameStartedAt') {
				if (target === 'scores') {
					this.gameStartedAt = new SvelteDate(value);
				}
			} else if (key !== 'serializedAt') {
				if (!(key in this)) {
					throw new Error(`Unknown key: ${key}: ${lastResortStringify(value)}`);
				}

				this[key as keyof this] = value as this[any];
			}
		});
	}

	get ratingList(): BrandedArray<number, AttendantID> {
		const ratings = this.currentState.attendants.map((att) => att.rate);
		const mean = ratings.reduce((acc, val) => acc + val, 0) / ratings.length;
		const variance = ratings.reduce((acc, val) => acc + (val - mean) ** 2, 0) / ratings.length;
		const stddev = Math.sqrt(variance);
		const tScore = ratings.map((rating) => (stddev ? 50 + ((rating - mean) / stddev) * 10 : 50));

		return tScore;
	}
}

class _GameClassSerialized {
	battleMode: 'single' | 'team' = 'single';
	id: string = '';
	attendants = BrandedArray<Attendant, AttendantID>([]);
	teams = BrandedArray<Team, TeamID>([]);
	rules: RulePOJO[] = []; // <------------ !!!!!
	history: HistoryEntry[] = [];
	gameTitle: string = '';
	totalQuestionCount: number = 0;
	previousTrophyGetters: string[] = [];
	// currentState (derived)
	playSounds: boolean = true;
	wasedashikiMode: WasedashikiMode | undefined;
	// activeRulesText (derived)
	orderingMode: 'ranking' | 'manual' = 'ranking';
	// orderedAttendants (derived)
	// attendantsPerTeam (derived)
	enableRating: boolean = false;
	effect2Name: string | undefined;
	effect3Name: string | undefined;
	starName: string | undefined;
	isConventionAssistActive: boolean = false;
	// showBanner (injected)
	bulkAdjustmentScore: number | null = null;
	// bulkAdjustmentTarget (ephemeral)
	gameStartedAt: string = ''; // <------------ !!!!!
	companionSessionID: string | null = null;
	firstQuestionShownID: number | null = null;

	serializedAt: Date = new Date();
}

const Keys = Object.keys(new _GameClassSerialized()).filter(
	(key) => key !== 'serializedAt'
) as (keyof Omit<_GameClassSerialized, 'serializedAt'>)[];

type _keys = Exclude<
	Exclude<
		keyof GameClassBase,
		| 'currentState'
		| 'activeRulesText'
		| 'orderedAttendants'
		| 'showBanner'
		| 'bulkAdjust'
		| 'addBulkAdjustmentTarget'
		| 'Logger'
		| 'inject'
		| 'onGroupUpgrade'
		| 'addAttendant'
		| 'clickBatsu'
		| '_windowTitle'
		| 'latestAttendants'
		| 'toJSON'
		| 'clearHistory'
		| 'updateRules'
		| 'clickMaru'
		| 'clickEffect2'
		| 'clickEffect3'
		| 'clickThrough'
		| 'clickUndo'
		| 'setChance'
		| 'getGroupColor'
		| 'loadFromSerialized'
		| 'ratingList'
	>,
	Exclude<keyof _GameClassSerialized, 'serializedAt'>
>;
type _check = _keys extends never ? (never extends _keys ? 'OK' : 'Error') : 'Error';
const _OK = 'OK' satisfies _check;

export type GameClassSerialized = DataOnly<_GameClassSerialized>;
