export type AttendantID = number & { __attendantIDBrand: never };
export function AttendantID(value: number) {
	return value as AttendantID;
}

export type FullAttendantID = number & { __fullAttendantIDBrand: never };
export function FullAttendantID(value: number) {
	return value as FullAttendantID;
}

export type TeamID = number & { __teamIDBrand: never };
export function TeamID(value: number) {
	return value as TeamID;
}

/** 1-indexed */
export type ButtonID = number & { __buttonIDBrand: never };
export function ButtonID(value: number) {
	return value as ButtonID;
}

export const THROUGH = '[[through]]';
export type THROUGH = typeof THROUGH;

type StripArrayMember<T> = {
	[
		K in keyof T as number extends K
			? never
			: K extends
						| 'at'
						| 'filter'
						| 'findIndex'
						| 'flat'
						| 'flatMap'
						| 'forEach'
						| 'indexOf'
						| 'map'
						| 'reduce'
						| 'some'
				? never
				: K
	]: T[K];
};

export type BrandedArray<T, Index extends number> = StripArrayMember<Array<T>> & {
	[K in Index]: T;
} & {
	at(index: Index): T | undefined;
	filter<S extends T>(
		predicate: (value: T, index: Index, array: T[]) => value is S,
		thisArg?: any
	): S[];
	filter(callbackfn: (value: T, index: Index, array: BrandedArray<T, Index>) => unknown): T[];
	findIndex(callbackfn: (value: T, index: Index, array: BrandedArray<T, Index>) => unknown): Index;
	flat(): (T extends Array<infer U> ? U : T)[];
	flatMap<U>(
		callbackfn: (value: T, index: Index, array: BrandedArray<T, Index>) => U | ReadonlyArray<U>
	): U[];
	forEach(
		callbackfn: (value: T, index: Index, array: BrandedArray<T, Index>) => void,
		thisArg?: any
	): void;
	indexOf(searchElement: T, fromIndex?: number): Index;
	map<U, SimpleArray extends boolean = false>(
		callbackfn: (value: T, index: Index, array: BrandedArray<T, Index>) => U,
		thisArg?: any
	): SimpleArray extends true ? U[] : BrandedArray<U, Index>;
	reduce(
		callbackfn: (
			previousValue: T,
			currentValue: T,
			currentIndex: Index,
			array: BrandedArray<T, Index>
		) => T
	): T;
	reduce<U>(
		callbackfn: (
			previousValue: U,
			currentValue: T,
			currentIndex: Index,
			array: BrandedArray<T, Index>
		) => U,
		initialValue: U
	): U;
	some(
		predicate: (value: T, index: Index, array: BrandedArray<T, Index>) => unknown,
		thisArg?: any
	): boolean;
};
export function BrandedArray<T, Index extends number>(arr: T[]): BrandedArray<T, Index> {
	return arr as BrandedArray<T, Index>;
}

/** 2つの型が完全一致（readonly修飾子の有無も含む）するかを判定するヘルパー型 */
type Equal<X, Y> =
	(<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

/** メソッドとgetterを除外するUtility Type */
export type DataOnly<T> = {
	[
		K in keyof T as T[K] extends (...args: any[]) => any // 1. メソッド（関数型）を除外
			? never
			: // 2. getter（暗黙的にreadonlyになるプロパティ）を除外
				Equal<Pick<T, K>, Readonly<Pick<T, K>>> extends true
				? never
				: K
	]: T[K];
};
