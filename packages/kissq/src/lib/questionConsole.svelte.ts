import { createContext } from 'svelte';
import { SvelteDate } from 'svelte/reactivity';

import { qZero, type Media } from '$lib/question';
import { getWasedashikiContext } from '$lib/wasedashiki.svelte';

import { getGameContext } from './gameContext';
import { AddStarHistoryEntry, ChangeGroupHistoryEntry, type HistoryEntry } from './historyEntry';
import { Rule, type RulePOJO } from './rule';
import { BrandedArray, type ButtonID, TeamID, type AttendantID, type DataOnly } from './types';

import type { Attendant } from './attendant';
import type { GameClassSerialized } from './game';
import type { RecoveryData } from './restore';
import type { WasedashikiMode } from './serial';
import type { GameState } from './state';
import type { Team } from './team';

const urlParams = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export class QuestionConsoleClass {
	Game = getGameContext();
	Wasedashiki = getWasedashikiContext();

	subWindow = $state<Window>();
	showQuestionWindow = $state(urlParams.has('qw'));
	showQRCode = $state(false);
	showWinner = $state(false);
	showTotalStats = $state(false);
	currentQuestion = $state(qZero);

	openSubWindow(openInNewTab: boolean) {
		this.subWindow =
			window.open('./question', 'questionWindow', openInNewTab ? undefined : 'popup') ?? undefined;
	}

	processWindowMessage(event: MessageEvent) {
		if (!this.subWindow) {
			try {
				this.subWindow = event.source as Window;
			} catch {
				/* ignore */
			}
		}

		const message = event.data as IncomingMessage;

		switch (message.command) {
			case 'toggleQuestionWindow':
				this.showQuestionWindow = !this.showQuestionWindow;
				break;

			case 'updateQuestion':
				this.currentQuestion = message;
				this.Game.firstQuestionShownID ??= message.id;
				break;

			case 'clickMaru':
				this.Game.clickMaru(message.attendantID);
				break;

			case 'clickEffect2':
				this.Game.clickEffect2(message.attendantID);
				break;

			case 'clickEffect3':
				this.Game.clickEffect3(message.attendantID);
				break;

			case 'clickStar':
				this.Game.history.push(new AddStarHistoryEntry(message.attendantID));
				this.Game.showBanner({ type: 'star', target: 'single', attendantID: message.attendantID });
				break;

			case 'clickBatsu':
				void this.Game.clickBatsu(message.attendantID);
				break;

			case 'clickThrough':
				this.Game.clickThrough();
				break;

			case 'clickUndo':
				this.Game.clickUndo();
				break;

			case 'clickReset':
				this.Game.clearHistory(this.Wasedashiki);
				break;

			case 'addAttendant':
				if (this.Game.battleMode === 'single') {
					this.postMessage({
						command: 'attendantAdded',
						attendant: this.Game.addAttendant({ name: message.name })
					});
				} else {
					if (this.Game.attendantsPerTeam.length > 0) {
						this.postMessage({
							command: 'attendantAdded',
							attendant: this.Game.addAttendant({
								teamID: TeamID(this.Game.attendantsPerTeam.length - 1),
								name: message.name
							})
						});
					}
				}
				break;

			case 'setAttendantList':
				/** 一瞬ルール数がグループ数を下回ってしまい、
				 *  currentStateの計算がエラーを吐くので、ダミーのルールを設定しておく */
				const maxGroup = message.attendants.reduce((max, att) => Math.max(max, att.group), 0);
				this.Game.rules = Array.from({ length: maxGroup + 1 }, () => this.Game.rules[0]);

				this.Game.attendants = message.attendants;
				break;

			case 'updateRules':
				this.Game.updateRules(
					message.rules.map((r: RulePOJO) => Rule.from(r)),
					this.Wasedashiki,
					message.doClear,
					message.resetGroups
				);
				break;

			case 'updateAttendant':
				if (message.diff.name != undefined) {
					this.Game.attendants[message.attendantID].name = message.diff.name;
				}

				if (message.diff.group != undefined) {
					if (this.Game.history.length === 0) {
						this.Game.attendants[message.attendantID].group = message.diff.group;
					} else {
						const prev = this.Game.history.at(-1);
						if (prev?.type === 'change-group' && prev.attendantID === message.attendantID) {
							this.Game.history.pop();
						}
						this.Game.history.push(
							new ChangeGroupHistoryEntry(message.attendantID, message.diff.group)
						);
					}
				}

				if (message.diff.nickname != undefined) {
					this.Game.attendants[message.attendantID].nickname = message.diff.nickname;
				}

				break;

			case 'reorderAttendants': // single-only
				this.Game.attendants[message.attendantID].manualOrder = message.newOrder;
				this.Game.orderedAttendants.forEach((a, i) => (this.Game.attendants[a].manualOrder = i));
				break;

			case 'setGameTitle':
				this.Game.gameTitle = message.title;
				break;

			case 'resetStartTime':
				this.Game.gameStartedAt = new SvelteDate();
				break;

			case 'activateConventionAssist':
				this.Game.isConventionAssistActive = true;
				break;

			case 'toggleQRCode':
				this.showQRCode = !this.showQRCode;
				break;

			case 'toggleWinner':
				this.showWinner = !this.showWinner;
				break;

			case 'toggleTotalStats':
				this.showTotalStats = !this.showTotalStats;
				break;

			case 'restoreState':
				this.Game.loadFromSerialized(message.state.Game, 'scores');
				this.Wasedashiki.buttonMapping = message.state.buttonMapping;
				break;

			case 'ping':
				this.syncState();
				break;

			default:
				message satisfies never;
		}
	}

	syncState() {
		if (this.subWindow) {
			this.subWindow.postMessage(
				JSON.parse(
					JSON.stringify({
						command: 'syncState',
						mode: this.Game.battleMode,
						latestAttendants: this.Game.latestAttendants,
						currentState: this.Game.currentState.serializable,
						history: this.Game.history,
						rules: this.Game.rules,
						orderedAttendants: this.Game.orderedAttendants,
						orderingMode: this.Game.orderingMode,
						previousTrophyGetters: this.Game.previousTrophyGetters,
						answerers: this.Wasedashiki.answerers,
						buttonMapping: this.Wasedashiki.buttonMapping,
						wasedashikiMode: this.Game.wasedashikiMode,
						effect2Name: this.Game.effect2Name,
						effect3Name: this.Game.effect3Name,
						starName: this.Game.starName,
						teams: this.Game.teams,
						gameStartedAt: this.Game.gameStartedAt.getTime(),
						gameSerialized: this.Game.toJSON()
					} satisfies OutgoingMessage)
				)
			);
		}
	}

	postMessage(message: OutgoingMessage) {
		if (this.subWindow) {
			this.subWindow.postMessage(message);
		}
	}
}

export const [getQuestionConsoleContext, setQuestionConsoleContext] =
	createContext<QuestionConsoleClass>();

export type IncomingMessage =
	| { command: 'toggleQuestionWindow' }
	| {
			command: 'updateQuestion';
			id: number;
			question: string;
			answer: string;
			comment: string;
			slashOffset: number | undefined;
			media: Media | undefined;
	  }
	| { command: 'clickMaru'; attendantID: AttendantID }
	| { command: 'clickEffect2'; attendantID: AttendantID }
	| { command: 'clickEffect3'; attendantID: AttendantID }
	| { command: 'clickStar'; attendantID: AttendantID }
	| { command: 'clickBatsu'; attendantID: AttendantID }
	| { command: 'clickThrough' }
	| { command: 'clickUndo' }
	| { command: 'clickReset' }
	| { command: 'addAttendant'; name: string }
	| { command: 'setAttendantList'; attendants: BrandedArray<Attendant, AttendantID> }
	| { command: 'updateRules'; rules: RulePOJO[]; doClear: boolean; resetGroups: 'reset' | 'keep' }
	| {
			command: 'updateAttendant';
			attendantID: AttendantID;
			diff: { group?: number; name?: string; nickname?: string };
	  }
	| { command: 'reorderAttendants'; attendantID: AttendantID; newOrder: number }
	| { command: 'setGameTitle'; title: string }
	| { command: 'resetStartTime' }
	| { command: 'activateConventionAssist' }
	| { command: 'toggleQRCode' }
	| { command: 'toggleWinner' }
	| { command: 'toggleTotalStats' }
	| { command: 'restoreState'; state: RecoveryData }
	| { command: 'ping' };

export type OutgoingMessage =
	| {
			command: 'syncState';
			mode: 'single' | 'team';
			latestAttendants: BrandedArray<Attendant, AttendantID>;
			currentState: DataOnly<GameState>;
			history: DataOnly<HistoryEntry>[];
			rules: DataOnly<Rule>[];
			orderedAttendants: AttendantID[];
			orderingMode: 'ranking' | 'manual';
			previousTrophyGetters: AttendantID[];
			answerers: ({ currentRank: 1 | 2 | 'late'; totalRank: number; delay: number } | null)[];
			buttonMapping: Record<AttendantID, ButtonID>;
			wasedashikiMode: WasedashikiMode | undefined;
			effect2Name: string | undefined;
			effect3Name: string | undefined;
			starName: string | undefined;
			teams: BrandedArray<Team, TeamID>;
			gameStartedAt: number;
			gameSerialized: GameClassSerialized;
	  }
	| {
			command: 'attendantAdded';
			attendant: Attendant;
	  };
