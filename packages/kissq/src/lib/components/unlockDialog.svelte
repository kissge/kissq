<script lang="ts">
	import { isUnlocked, setPassword, wishlistURL, authorURL } from 'kissunlocklib';

	let dialog: HTMLDialogElement;
	let resolve: (result: Awaited<ReturnType<typeof open>>) => void;

	let password = $state('');
	let unlocked = $state(false);

	export async function open(): Promise<void> {
		dialog.showModal();
		dialog.scrollTop = 0;
		password = '';
		unlocked = await isUnlocked();

		return new Promise((r) => {
			resolve = r;
		});
	}

	function close() {
		dialog.close();
		resolve();
	}
</script>

<dialog bind:this={dialog} closedby="any">
	<p>パスワードを入力するといくつかの追加機能がアンロックされます。</p>
	<details>
		<summary>利用できる機能（今日現在。今後増減する可能性があります）</summary>
		<ul>
			<li>デザイン設定</li>
			<li>ルールのプリセット機能</li>
			<li>通算戦績表示</li>
			<li>スクリーンショット用表示機能</li>
			<li>タブを閉じても戦況などが復元できる機能</li>
		</ul>
	</details>

	<p style:font-weight="bold">
		一度アンロックすると、kissqとkissSaqとkiss4daの全部で追加機能が利用できるようになります。 👈
		とてもすごい
	</p>

	<p>
		パスワードを入手するには、
		<a href={wishlistURL} target="_blank">こちら</a>
		から何らかのアイテムを作者に送り付けたのち、
		<a href={authorURL} target="_blank">作者</a>
		にXのDMで問い合わせてください。
	</p>

	<div class="password-wrapper">
		<input type="password" placeholder="パスワード" bind:value={password} disabled={unlocked} />
		<button
			onclick={async () => {
				await setPassword(password);
				if (await isUnlocked()) {
					alert('アンロックされました。');
					close();
				} else {
					alert('パスワードが違います。');
				}
			}}
			disabled={unlocked}
		>
			アンロック
		</button>
		{#if unlocked}
			アンロック済みです。
		{/if}
	</div>

	<div class="buttons">
		<button onclick={close}>閉じる</button>
	</div>
</dialog>

<style>
	dialog {
		user-select: none;
	}

	details {
		padding: 0.25em 1em;
		margin-left: 1em;
		border: 1px solid #ccc;
		border-radius: 4px;

		ul {
			margin: 0.5em;
		}

		summary {
			cursor: pointer;
		}
	}

	.password-wrapper {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5em;

		input {
			flex: 1 1 auto;
			font-size: 1em;
		}
	}

	.buttons {
		margin-top: 1em;
	}
</style>
