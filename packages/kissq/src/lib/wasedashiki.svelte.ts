import { createContext } from 'svelte';
import Toastify from 'toastify-js';

import { connectToSerialPort, readFromSerialPort } from '$lib/serial';

import { getGameContext } from './gameContext';
import { AttendantID, ButtonID } from './types';

export class WasedashikiClass {
	Game = getGameContext();

	serialPort = $state<SerialPort | undefined>();
	answerers = $state<({ currentRank: 1 | 2 | 'late'; totalRank: number; delay: number } | null)[]>(
		[]
	);
	lastButtonID = $state<ButtonID | undefined>();
	/** attendant ID -> button ID */
	buttonMapping = $state<Record<AttendantID, ButtonID>>({});
	buttonMappingRestored = $state(false);
	connected = $state(false);
	pushers = $state<ButtonID[]>([]);
	cursor = $state(0);

	lastBatsuButtonTime = -Infinity;

	/** button ID -> attendant ID */
	buttonReverseMapping: Record<ButtonID, AttendantID | undefined> = $derived.by(() => {
		const reverse: Record<ButtonID, AttendantID> = {};
		for (const [attendantID, buttonID] of Object.entries(this.buttonMapping)) {
			reverse[buttonID] = AttendantID(Number(attendantID));
		}
		return reverse;
	});

	answererRanking = $derived(
		Object.entries(this.answerers)
			.filter(([, v]) => v != null)
			.toSorted((a, b) => a[1]!.totalRank - b[1]!.totalRank)
			.map(([k, v]) => [this.buttonReverseMapping[ButtonID(Number(k) + 1)], v!] as const)
	);

	async initiateSerialConnection(serialPort_?: SerialPort) {
		if (!serialPort_) {
			try {
				this.serialPort = await connectToSerialPort();
			} catch (error) {
				if (String(error).includes('The port is already open.')) {
					Toastify({ text: '既に接続済みです。', close: true }).showToast();
				} else {
					Toastify({
						close: true,
						text: '接続に失敗しました。2つ以上のタブで同時に接続しようとしていませんか？',
						style: { background: '#B00000' }
					}).showToast();
				}
				console.error('接続エラー', error);
				this.serialPort = undefined;
				this.Game.wasedashikiMode = undefined;
				this.connected = false;
				return;
			}
		}

		while (this.serialPort) {
			console.log('Reading from serial port...');
			setTimeout(() => {
				if (!this.connected) {
					this.serialPort = undefined;
				}
			}, 2500);
			await this.readLoopSerialPort(this.serialPort);
			await new Promise((resolve) => setTimeout(resolve, 5000));
		}
	}

	async readLoopSerialPort(
		serialPort: SerialPort | undefined,
		mockReader?: (port: SerialPort) => AsyncGenerator<string, void, unknown>
	) {
		if (!serialPort) {
			return;
		}

		try {
			for await (const line of (mockReader ?? readFromSerialPort)(serialPort)) {
				this.connected = true;

				console.log('Received line:', JSON.stringify(line));

				if (
					line === '' ||
					/^[^0-9]+ \d+$/.test(line) ||
					line.includes('QUIZ') ||
					line.includes('NAKUI')
				) {
					continue;
				}

				switch (line) {
					case '91':
						Toastify({ text: '接続完了（シングルチャンス）', close: true }).showToast();
						this.Game.setChance('single');
						continue;
					case '92':
						Toastify({ text: '接続完了（ダブルチャンス）', close: true }).showToast();
						this.Game.setChance('double');
						continue;
					case '93':
						Toastify({ text: '接続完了（エンドレスチャンス）', close: true }).showToast();
						this.Game.setChance('endless');
						continue;
					case '94':
						Toastify({ text: '接続完了（ハンデあり）', close: true }).showToast();
						this.Game.setChance('handicap');
						continue;
					case '99':
						this.reset();
						continue;
				}

				if (line === '51' || line === '52') {
					if (this.Game.bulkAdjustmentScore !== null) {
						this.Game.bulkAdjust();
					} else {
						const answererButtonID = this.answerers.findIndex((a) => a?.currentRank === 1);
						if (answererButtonID === -1) {
							// 空押し

							if (line === '52') {
								const currentTime = Date.now();
								if (currentTime - this.lastBatsuButtonTime <= 1000) {
									this.lastBatsuButtonTime = -Infinity;
									Toastify({ text: 'スルーにします', close: true }).showToast();
									this.Game.clickThrough();

									continue;
								}
								this.lastBatsuButtonTime = currentTime;
							}

							continue;
						}

						const answererAttendantID = Object.entries(this.buttonMapping).find(
							([, id]) => id === answererButtonID + 1
						)?.[0];
						if (answererAttendantID !== undefined) {
							if (line === '51') {
								this.Game.clickMaru(AttendantID(Number.parseInt(answererAttendantID)), false);
								this.answerers = [];
							} else {
								void this.Game.clickBatsu(AttendantID(Number.parseInt(answererAttendantID)), false);
							}
						} else {
							Toastify({
								text: `ボタン ${answererButtonID + 1} を持っているのがどのプレイヤーか分かりません。紐づけしてください`,
								close: true
							}).showToast();
						}
					}

					continue;
				}

				const parts = line.split(' ').map((n) => Number.parseInt(n));
				if (parts.length === 1 && 1 <= parts[0] && parts[0] <= 32) {
					if (this.Game.bulkAdjustmentScore === null) {
						++this.cursor;
						this.lastButtonID = ButtonID(parts[0]);
						this.answerers = Array.from({ length: 32 }, (_, i) =>
							i === parts[0] - 1
								? this.answerers[i]?.delay
									? {
											currentRank: 1,
											totalRank: this.answerers[i].totalRank,
											delay: this.answerers[i].delay
										}
									: { currentRank: 1, totalRank: 0, delay: 0 }
								: this.answerers[i]?.currentRank === 1
									? null
									: this.pushers[this.cursor] - 1 === i
										? {
												currentRank: 2,
												totalRank: this.answerers[i]!.totalRank,
												delay: this.answerers[i]!.delay
											}
										: this.answerers[i]
						);
						const attendantID = Object.entries(this.buttonMapping).find(
							([, id]) => id === this.lastButtonID!
						)?.[0];
						if (attendantID == undefined) {
							Toastify({
								text: `ボタン ${this.lastButtonID} を持っているのがどのプレイヤーか分かりません。紐づけしてください`,
								close: true
							}).showToast();
						} else {
							const att =
								this.Game.currentState.attendants[AttendantID(Number.parseInt(attendantID))];
							const name = att.name || `プレイヤー${Number.parseInt(attendantID) + 1}`;
							switch (att.life) {
								case 'removed':
									Toastify({ text: `${name}は削除されています`, close: true }).showToast();
									break;
								case 'won':
									Toastify({ text: `${name}は勝ち抜け済みです`, close: true }).showToast();
									break;
								case 'lost':
									Toastify({ text: `${name}は失格済み・封鎖中です`, close: true }).showToast();
									break;
								case 'alive':
									break;
							}
						}
					}
				} else if (parts.length === 2 && 101 <= parts[0] && parts[0] <= 132) {
					if (this.Game.bulkAdjustmentScore !== null) {
						const answererAttendantID = Object.entries(this.buttonMapping).find(
							([, id]) => id === parts[0] - 100
						)?.[0];
						if (answererAttendantID !== undefined) {
							this.Game.addBulkAdjustmentTarget(AttendantID(Number.parseInt(answererAttendantID)));
						}
					} else {
						let rank: 1 | 2 | 'late' = 'late';
						if (parts[1] === 0) {
							rank = 1;
						} else if (this.pushers.length === 1) {
							rank = 2;
						}
						this.pushers.push(ButtonID(parts[0] - 100));

						this.answerers = Array.from({ length: 32 }, (_, i) =>
							i === parts[0] - 101 && parts[1] > 0
								? { currentRank: rank, totalRank: this.pushers.length - 1, delay: parts[1] }
								: this.answerers[i]
						);
					}
				} else {
					Toastify({ text: `デバッグ情報: ${JSON.stringify(line)}`, close: true }).showToast();
					console.warn('serial:', JSON.stringify(line));
				}
			}
		} catch (error) {
			Toastify({
				text: String(error).includes('The device has been lost.') ? '切断されました' : '通信エラー',
				style: { background: '#B00000' },
				close: true
			}).showToast();
			console.error('通信エラー', error);
			this.serialPort = undefined;
			this.Game.wasedashikiMode = undefined;
		}
	}

	setButtonMapping(attendantID: AttendantID) {
		if (this.lastButtonID !== undefined) {
			this.buttonMapping = {
				...Object.fromEntries(
					Object.entries(this.buttonMapping).filter(([, v]) => v !== this.lastButtonID)
				),
				[attendantID]: this.lastButtonID
			};
			Toastify({
				text: `ボタン${this.lastButtonID}は${this.Game.attendants[attendantID].name || `プレイヤー${attendantID + 1}`}が持っています`,
				close: true
			}).showToast();
		}
	}

	reset() {
		this.answerers = [];
		this.pushers = [];
		this.cursor = 0;
	}
}

export const [getWasedashikiContext, setWasedashikiContext] = createContext<WasedashikiClass>();
