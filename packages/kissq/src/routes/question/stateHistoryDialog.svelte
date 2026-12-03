<script lang="ts">
	import { isUnlocked as isUnlocked_ } from 'kissunlocklib';
	import { flip } from 'svelte/animate';
	import Toastify from 'toastify-js';

	import { minutesAgo } from '$lib/utils';

	import type { GameClassSerialized } from '$lib/game';
	import type { IncomingMessage } from '$lib/questionConsole.svelte';
	import type { RecoveryData } from '$lib/restore';
	import type { AttendantID, ButtonID } from '$lib/types';

	let {
		gameSerialized,
		buttonMapping
	}: {
		gameSerialized: GameClassSerialized | undefined;
		buttonMapping: Record<AttendantID, ButtonID>;
	} = $props();

	let dialog: HTMLDialogElement;
	export async function open(): Promise<void> {
		isUnlocked = await isUnlocked_();
		savedStates = JSON.parse(localStorage.getItem('kissQ.stateHistory') || '[]');

		dialog.showModal();
		dialog.scrollTop = 0;
	}

	let isUnlocked = $state(false);
	let savedStates = $state<string[]>([]);

	function save(): void {
		localStorage.setItem('kissQ.stateHistory', JSON.stringify(savedStates));
	}
</script>

<dialog bind:this={dialog}>
	<h1>ステートの保存・復元</h1>

	<ul>
		{#each savedStates as stateJSONString, index (stateJSONString)}
			{@const state = JSON.parse(stateJSONString) as RecoveryData}
			<li animate:flip={{ duration: 500 }}>
				<div>
					<span>
						<strong>{state.Game.gameTitle || '無題のゲーム'}</strong>
						{new Date(state.Game.gameStartedAt).toLocaleString()}
						（{new Intl.RelativeTimeFormat('ja', { style: 'long' }).format(
							minutesAgo(state.Game.gameStartedAt),
							'minute'
						)}）
					</span>
					<button
						disabled={typeof window === 'undefined' || !window.opener}
						onclick={() => {
							window.opener.postMessage({
								command: 'restoreState',
								state
							} satisfies IncomingMessage);
							Toastify({
								text:
									'ステートを復元しました。' +
									(state.Game.companionSessionID ? '（コンパニオンモード）' : '')
							}).showToast();
							dialog.close();
						}}
					>
						復元
					</button>
					<button
						onclick={() => {
							savedStates.splice(index, 1);
							save();
						}}
					>
						削除
					</button>
				</div>
			</li>
		{:else}
			ステートが1件も保存されていません。
		{/each}
	</ul>

	<div class="buttons">
		<button onclick={() => dialog.close()}>閉じる</button>
		<button
			class="primary"
			class:disabled={!gameSerialized || !isUnlocked}
			onclick={() => {
				if (!isUnlocked) {
					Toastify({ text: 'この機能を利用するには追加機能のアンロックが必要です' }).showToast();
					return;
				}

				if (!gameSerialized) {
					return;
				}

				if (!gameSerialized.gameTitle) {
					const title = prompt('ゲームタイトルを入力しますか？', '')?.trim();
					if (title) {
						gameSerialized.gameTitle = title;
					}
				}

				savedStates.unshift(
					JSON.stringify({ Game: gameSerialized, buttonMapping } satisfies RecoveryData)
				);
				save();
			}}
		>
			現在のステートを保存する 🔒️
		</button>
	</div>
</dialog>

<style>
	dialog {
		user-select: none;
	}

	li > div {
		display: flex;
		gap: 0.25em;

		span {
			flex: 1;
		}
	}
</style>
