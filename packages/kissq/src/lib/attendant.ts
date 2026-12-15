import { untrack } from 'svelte';

import { BrandedArray, TeamID, type AttendantID, type ButtonID } from './types';

import type { Team } from './team';

export interface Attendant {
	name: string;
	group: number;
	team: TeamID;
	seat: number;
	trophyCount: number;
	starCount: number;
	totalScore: { maru: number; batsu: number };
	manualOrder: number;
	nickname?: string;
}

export function loadFromHash(team?: boolean): StoredState | null {
	try {
		const url = new URL(document.URL);
		if (url.hash.length <= 1) {
			return null;
		}

		const names = JSON.parse(decodeURIComponent(url.hash.slice(1))) as object;

		if (!('attendants' in names) || !('buttonMapping' in names)) {
			return null;
		}

		const attendants = names.attendants as BrandedArray<Attendant, AttendantID>;
		const buttonMapping = names.buttonMapping as Record<AttendantID, ButtonID> | undefined;
		const totalQuestionCount =
			'totalQuestionCount' in names ? (names.totalQuestionCount as number | undefined) : undefined;
		let teams = 'teams' in names ? (names.teams as BrandedArray<Team, TeamID>) : undefined;

		if (
			team &&
			(!teams || teams.length === 0) &&
			attendants.every(({ team, seat }) => team === 0 && seat === 0)
		) {
			teams = BrandedArray<Team, TeamID>([
				{ name: '', manualOrder: 0, hidden: false, totalStats: { won: 0, lost: 0, draw: 0 } },
				{ name: '', manualOrder: 1, hidden: false, totalStats: { won: 0, lost: 0, draw: 0 } }
			]);
			const half = Math.ceil(attendants.length / 2);
			attendants.forEach((attendant, index) => {
				attendant.team = TeamID(Math.floor(index / half));
				attendant.seat = index % half;
			});
		}

		return { attendants, buttonMapping, totalQuestionCount, teams };
	} catch {
		return null;
	}
}

export function saveToHash(
	attendants: BrandedArray<Attendant, AttendantID>,
	buttonMapping: Record<AttendantID, ButtonID>,
	teams: BrandedArray<Team, TeamID>
): void {
	const data = {
		attendants: attendants.map((att) => ({
			...att,
			totalScore: { maru: 0, batsu: 0 },
			trophyCount: 0
		})),
		buttonMapping,
		teams: teams.map((team) => ({
			...team,
			totalStats: { won: 0, lost: 0, draw: 0 }
		}))
	} satisfies Omit<Required<StoredState>, 'totalQuestionCount'>;

	const hash = encodeURIComponent(JSON.stringify(data));

	untrack(() => {
		if (
			data.attendants.every(({ name }) => name === '') &&
			data.teams.every(({ name }) => name === '')
		) {
			window.history.replaceState(null, '', ' ');
		} else {
			const url = new URL(document.URL);
			url.hash = hash;
			location.replace(url);
		}
	});
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function han2zen(str: string) {
	// 全ASCII（4文字以上連続をどこかに含む場合は無視）
	return /[!-~]{4}/gi.test(str)
		? str
		: str.replace(/[!-~]+/gi, (s) =>
				[...segmenter.segment(s)]
					.map(({ segment: c }) => String.fromCodePoint(c.codePointAt(0)! + 0xfee0))
					.join('')
			);
}

export interface StoredState {
	attendants: BrandedArray<Attendant, AttendantID>;
	buttonMapping: Record<AttendantID, ButtonID> | undefined;
	totalQuestionCount?: number;
	teams?: BrandedArray<Team, TeamID>;
}
