import type { Attendant } from './attendant';
import type { AttendantID, TeamID } from './types';

export interface Team {
	name: string;
	manualOrder: number;
	hidden: boolean;
}

export interface TeamDetails extends Team {
	ti: TeamID;
	seats: (AttendantDetails[] | undefined)[];
}

export interface AttendantDetails {
	att: Attendant;
	ai: AttendantID;
}
