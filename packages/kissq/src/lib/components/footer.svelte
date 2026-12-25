<script lang="ts">
	import { getGameContext } from '$lib/gameContext';
	import { getLayoutContext } from '$lib/layout.svelte';
	import { tooltip } from '$lib/tooltip.svelte';

	import HistoryFooter from './historyFooter.svelte';

	import type { Snippet } from 'svelte';

	let { showHistoryFooter, children }: { showHistoryFooter: boolean; children: Snippet<[]> } =
		$props();

	let Game = getGameContext();
	let Layout = getLayoutContext();

	let gameStateString = $derived(
		JSON.stringify(Game).replace(
			/[\u007F-\uFFFF]/g,
			(char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')
		)
	);

	const formURL =
		'https://docs.google.com/forms/d/e/1FAIpQLSdpwAsY5k5LKnnbntsMo1USadZczeuq-SZqlFcNMpbj255u4Q/viewform?pli=1&usp=pp_url';
</script>

<footer class="footer" class:showHistoryFooter bind:clientHeight={Layout.footerClientHeight}>
	<div class="left">
		<a href="https://github.com/kissge/kissq" target="_blank">ソース</a>
		<a
			href="https://x.com/_kidochan"
			target="_blank"
			{@attach tooltip('kissQの最新情報を得たり🍔をおごったりしてください')}
		>
			🍔作者
		</a>
		<button
			commandfor="bug-report-dialog"
			command="show-modal"
			class="bug-report-button"
			{@attach tooltip(
				'デバッグに役立つ情報を送れるので、バグに出会ったらなるべくすぐクリックしてほしいです＞＜'
			)}
		>
			バグ・要望
		</button>
	</div>

	{@render children?.()}

	{#if showHistoryFooter}
		<HistoryFooter />
	{/if}
</footer>

<dialog id="bug-report-dialog" closedby="any">
	<h1>バグ・要望の報告</h1>

	<h2>バグ報告をくださる場合</h2>

	<p class="margin-left">
		まず、<a
			href="{formURL}&entry.2107805527={encodeURIComponent(gameStateString)}"
			target="_blank"
		>
			こちらのリンク
		</a>をクリックしてエラーが出ず無事に開けた場合は、そのままフォームから送ってください。
	</p>

	<p class="margin-left">
		エラーが出てフォーム自体が開けない場合は、お手数ですが、以下の情報をコピーして、作者までDiscordやSNSなどで送ってください。
	</p>

	<textarea rows="4" readonly onclick={(event) => (event.target as HTMLTextAreaElement)?.select()}
		>{gameStateString}</textarea
	>

	<h2>要望をくださる場合</h2>

	<p class="margin-left">
		<a href={formURL} target="_blank"> こちらのリンク </a>から送ってください。
	</p>

	<div class="buttons">
		<button commandfor="bug-report-dialog" command="close">閉じる</button>
	</div>
</dialog>

<style>
	footer {
		z-index: 9999;
		box-sizing: border-box;
		display: flex;
		gap: 0.5em;
		justify-content: end;
		width: 100dvw;
		anchor-name: --footer;
		overflow: hidden;
		user-select: none;
		background: #eee;

		&.showHistoryFooter {
			position: relative;
		}

		.left {
			display: flex;
			flex-grow: 1;
			gap: 1em;
			align-items: center;
			font-size: 0.8em;

			a {
				text-decoration: none;
			}

			a:hover,
			button:hover {
				opacity: 0.6;
			}

			/* font-sizeを上書きするメディアクエリに負けるよう、詳細度を上げないこと */
			button {
				font: inherit;
			}

			button.bug-report-button {
				padding: 0;
				color: LinkText;
				background: none;
				border: none;
				box-shadow: none;
			}
		}

		a,
		:global(button) {
			max-width: 10dvw;
			overflow: hidden;
			white-space: nowrap;

			&.blink {
				color: white;
				background-color: red;
				animation: blink-animation 0.5s ease infinite;
			}
		}
	}

	dialog {
		padding: 1em;

		.margin-left {
			margin-left: 3em;
		}

		textarea {
			width: calc(100% - 6em);
			margin-bottom: 3em;
			margin-left: 6em;
			font-size: 0.5em;
			word-break: break-all;
			resize: none;
		}
	}

	@keyframes blink-animation {
		to {
			opacity: 0.3;
		}
	}

	@media (max-width: 799px) {
		footer {
			gap: 0.2em;

			.left {
				gap: 0.2em;

				& > a,
				& > button {
					font-size: 0;

					&::first-letter {
						font-size: 1.6rem;
					}
				}
			}

			:global(button) {
				max-width: unset;
			}
		}
	}

	@media (max-width: 599px) {
		/* (mainly) for Smartphone */
		footer {
			font-size: 0.5em;

			.left {
				gap: 0.2em;

				& > a,
				& > button {
					font-size: 0;

					&::first-letter {
						font-size: 1rem;
					}
				}
			}
		}
	}

	:global([data-theme='high-contrast']) {
		footer {
			color: black;
			outline: 3px solid black;
			background-color: white;
		}
	}
</style>
