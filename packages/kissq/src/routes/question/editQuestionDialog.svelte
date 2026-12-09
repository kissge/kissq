<script lang="ts">
	import type { RawQuestion } from '$lib/question';

	let questionInput = $state<RawQuestion>();

	let dialog: HTMLDialogElement;
	let resolve: (result: Awaited<ReturnType<typeof open>>) => void;
	export async function open(target: RawQuestion): Promise<RawQuestion | null> {
		questionInput = { ...target };

		dialog.showModal();
		dialog.scrollTop = 0;

		return new Promise((r) => {
			resolve = r;
		});
	}

	function save(): void {
		if (questionInput) {
			resolve(questionInput);
			dialog.close();
		}
	}
</script>

<dialog closedby="any" bind:this={dialog}>
	<h1>問題の編集</h1>

	<div>
		{#if questionInput}
			<label>
				問題
				<textarea
					bind:value={questionInput.question}
					rows="5"
					cols="50"
					placeholder="問題文を入力してください"></textarea>
			</label>
			<label>
				解答
				<textarea
					bind:value={questionInput.answer}
					rows="5"
					cols="50"
					placeholder="答えを入力してください"></textarea>
			</label>
			<label>
				コメント
				<textarea
					bind:value={questionInput.comment}
					rows="5"
					cols="50"
					placeholder="コメントを入力してください"></textarea>
			</label>
		{/if}
	</div>

	<div class="buttons">
		<button onclick={() => dialog.close()}>保存せずに閉じる</button>
		<button class="primary" onclick={save}> 保存する </button>
	</div>
</dialog>

<style>
	dialog[open] {
		display: grid;
		grid-template-rows: auto 1fr auto;
		user-select: none;
	}

	textarea {
		box-sizing: border-box;
		width: 100%;
		margin-top: 0.5em;
		margin-bottom: 1em;
		font-size: 0.8em;
	}

	label:hover {
		background: unset;
	}
</style>
