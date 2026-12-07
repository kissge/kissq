<script lang="ts">
	import { isUnlocked } from 'kissunlocklib';
	import { onMount } from 'svelte';

	import { getGameContext } from '$lib/gameContext';
	import { AttendantID, TeamID } from '$lib/types';
	import { getRankingOf, maybeUndefined, NotAvailable } from '$lib/utils';

	let Game = getGameContext();

	let wallpaper = $state<string>();
	let trophy = $state<string>();

	let scoreMode = $state<'game' | 'total' | 'stars'>('game');

	let random = Math.random();

	let name1stWrapper: HTMLDivElement;
	const confetti = Array.from({ length: 28 }, (_, index) => ({
		x: (index * 37) % 100,
		delay: (index % 9) * 0.18,
		duration: 3.8 + (index % 5) * 0.45,
		rotate: (index * 53) % 360,
		color: ['#ffe082', '#ffca28', '#ff8a65', '#80deea', '#ce93d8'][index % 5]
	}));

	let ranking = $derived(
		Game.battleMode === 'single' || scoreMode === 'stars'
			? {
					mode: 'single' as const,
					ranks: Object.entries(
						(scoreMode === 'stars'
							? getRankingOf(Game.latestAttendants, (att) => [att.starCount])
							: Game.battleMode === 'team'
								? NotAvailable()
								: scoreMode === 'game'
									? Game.scoreRanks
									: scoreMode === 'total'
										? Game.totalScoreRanks
										: NotAvailable(scoreMode satisfies never)
						).reduce<Record<number, AttendantID[]>>((acc, rank, attendantID) => {
							(acc[rank] ??= []).push(attendantID);
							return acc;
						}, {})
					)
						.map(([rank, attendantIDs]) =>
							maybeUndefined({
								rank: Number.parseInt(rank),
								names: attendantIDs.map((ai) => Game.attendants[ai].name || `プレイヤー${ai + 1}`)
							})
						)
						.toSorted((a, b) => a!.rank - b!.rank)
				}
			: {
					mode: 'team' as const,
					ranks: Object.entries(
						Game.scoreTeamRanks.reduce<Record<number, TeamID[]>>((acc, rank, attendantID) => {
							(acc[rank] ??= []).push(TeamID(attendantID));
							return acc;
						}, {})
					)
						.map(([rank, teamIDs]) =>
							maybeUndefined({
								rank: Number.parseInt(rank),
								teams: teamIDs.map((ti) => ({ name: Game.teams[ti].name || `チーム${ti + 1}` }))
							})
						)
						.toSorted((a, b) => a!.rank - b!.rank)
				}
	);

	onMount(() => {
		isUnlocked().then((unlocked) => {
			if (unlocked) {
				const _wallpaper = window.localStorage.getItem('wallpaper');
				wallpaper = _wallpaper ? `url(${_wallpaper})` : undefined;

				const _trophy = window.localStorage.getItem('trophy');
				trophy = _trophy ? `url(${_trophy})` : undefined;
			}
		});
	});

	$effect(() => {
		// テキストを縦に拡大する
		void ranking.ranks[0];

		name1stWrapper.style.scale = '';
		name1stWrapper.style.minHeight = '';
		name1stWrapper.style.paddingTop = '';

		const actualHeight = name1stWrapper.offsetHeight;
		const instinctFontSize = parseFloat(getComputedStyle(name1stWrapper).fontSize);

		name1stWrapper.style.scale = `1 ${Math.max(1, instinctFontSize / actualHeight)}`;
		name1stWrapper.style.minHeight = `${instinctFontSize}px`;
		name1stWrapper.style.paddingTop = `${(instinctFontSize - actualHeight) / 2}px`;
	});

	function pick<T>(array: T[]): T {
		return array[Math.floor(random * array.length)];
	}
</script>

<div class="bg" style:background-image={wallpaper}>
	<div class="glow"></div>
	<div class="confetti" aria-hidden="true">
		{#each confetti as piece}
			<span
				style={`--x: ${piece.x}%;
				        --delay: ${piece.delay}s;
				        --duration: ${piece.duration}s;
				        --rotate: ${piece.rotate}deg;
				        --color: ${piece.color}`}
			></span>
		{/each}
	</div>
	<div class="wrapper">
		<div class="eyebrow">
			{new Date().toLocaleDateString('ja-JP', {
				year: 'numeric',
				month: '2-digit',
				day: '2-digit'
			})}
		</div>
		<div class="title-1st">
			<div class="trophy" style:background-image={trophy}></div>
			<span>{scoreMode === 'stars' ? Game.starName + '賞' : '優勝'}</span>
			<div class="trophy" style:background-image={trophy}></div>
		</div>
		<div class="winner-card">
			<div class="winner-card-shine"></div>
			<div class="name-1st-wrapper" bind:this={name1stWrapper}>
				{#if ranking.mode === 'single'}
					{ranking.ranks[0]?.names.join('　')}
				{:else}
					{ranking.ranks[0]?.teams.map(({ name }) => name).join('　')}
				{/if}
			</div>
		</div>

		<div class="name-others-wrapper">
			{#each [1, 2] as logicalRank (logicalRank)}
				{#if ranking.ranks[logicalRank]}
					<div class:second={logicalRank === 1} class:third={logicalRank === 2} class="rank">
						{ranking.ranks[logicalRank].rank}位
					</div>
					<div class="other-name">
						{#if ranking.mode === 'single'}
							{#each ranking.ranks[logicalRank]?.names ?? [] as name, index (index)}
								<span>{name}</span>
							{/each}
						{:else}
							{#each ranking.ranks[logicalRank]?.teams ?? [] as { name }, index (index)}
								<span>{name}</span>
							{/each}
						{/if}
					</div>
				{/if}
			{/each}
		</div>
		<div class="congratulations">
			{#if ((ranking.mode === 'single' ? ranking.ranks[0]?.names : ranking.ranks[0]?.teams)?.length ?? 0) >= 3}
				{pick(['DAIBU HIRATAI', 'MINNA NAKAYOSHI', 'KANARI SESSEN'])}
			{:else}
				{pick(['WARITO MEDETAI', 'IIKANJI DESUNE', 'MINANOMONO IWAE'])}
			{/if}
		</div>
	</div>

	<div class="configs">
		<button
			onclick={(event) => {
				event.stopPropagation();

				if (Game.battleMode === 'single') {
					switch (scoreMode) {
						case 'game':
							scoreMode = 'total';
							return;
						case 'total':
							scoreMode = Game.starName ? 'stars' : 'game';
							return;
						case 'stars':
							scoreMode = 'game';
							return;
						default:
							scoreMode satisfies never;
					}
				} else {
					switch (scoreMode) {
						case 'game':
							scoreMode = Game.starName ? 'stars' : 'game';
							return;
						case 'total':
							NotAvailable();
						case 'stars':
							scoreMode = 'game';
							return;
						default:
							scoreMode satisfies never;
					}
				}
			}}
		>
			{scoreMode === 'game'
				? 'このゲームの成績'
				: scoreMode === 'total'
					? '累積成績'
					: scoreMode === 'stars'
						? '累積★数'
						: NotAvailable()}
		</button>
	</div>
</div>

<style>
	.bg {
		position: fixed;
		inset: 0;
		z-index: 999999;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		color: white;
		background-color: rgb(15 18 33 / 90%);
		background-image: url('$lib/assets/wallpaper.jpg');
		background-position: center center;
		background-size: cover;
		isolation: isolate;
	}

	.bg::before {
		position: absolute;
		inset: 0;
		z-index: -1;
		content: '';
		background: linear-gradient(135deg, rgb(8 10 28 / 72%), rgb(50 17 64 / 68%));
	}

	.glow {
		position: absolute;
		z-index: -1;
		width: min(80vw, 700px);
		height: min(80vw, 700px);
		background: rgb(255 193 7 / 22%);
		border-radius: 50%;
		filter: blur(80px);
		animation: pulse 3s ease-in-out infinite;
	}

	.confetti {
		position: absolute;
		inset: 0;
		z-index: -1;
		overflow: hidden;
	}

	.confetti span {
		position: absolute;
		top: -8vh;
		left: var(--x);
		width: 0.65rem;
		height: 1.15rem;
		background: var(--color);
		box-shadow: 0 0 8px rgb(255 255 255 / 35%);
		opacity: 0;
		transform: rotate(var(--rotate));
		animation: fall var(--duration) linear var(--delay) infinite;
	}

	.wrapper {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		width: 90vw;
		max-width: 1200px;
		text-align: center;
		animation: arrive 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}

	.eyebrow {
		font-size: clamp(0.7rem, 2vw, 1rem);
		font-weight: 800;
		color: #ffe082;
		letter-spacing: 0.35em;
		text-shadow: 0 0 15px rgb(255 193 7 / 70%);
		transform: translateY(1em);
	}

	.title-1st {
		display: flex;
		gap: 0.2em;
		align-items: center;
		margin-bottom: 1.2rem;
		font-size: clamp(2.6rem, 8vw, 4.5rem);
		font-weight: 900;
		color: #fff8e1;
		text-shadow:
			0 3px 0 #b87800,
			0 0 24px rgb(255 193 7 / 75%);
	}

	.title-1st span {
		animation: title-shine 2.8s ease-in-out infinite;
	}

	.winner-card {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		padding: clamp(1.5rem, 5vw, 3rem) 1.5rem;
		overflow: hidden;
		text-align: center;
		background: linear-gradient(135deg, rgb(255 255 255 / 20%), rgb(255 193 7 / 14%));
		border: 2px solid rgb(255 224 130 / 85%);
		border-radius: 1.5rem;
		box-shadow:
			0 20px 70px rgb(0 0 0 / 40%),
			inset 0 1px rgb(255 255 255 / 40%),
			0 0 35px rgb(255 193 7 / 25%);
		animation: card-pop 0.9s 0.15s cubic-bezier(0.2, 1.4, 0.4, 1) both;
	}

	.winner-card-shine {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			110deg,
			transparent 25%,
			rgb(255 255 255 / 18%) 48%,
			transparent 65%
		);
		transform: translateX(-100%);
		animation: shine 4s 1.2s ease-in-out infinite;
	}

	.title-1st {
		position: relative;
	}

	.name-1st-wrapper {
		position: relative;
		box-sizing: border-box;
		width: 100%;
		font-size: clamp(2rem, 7vw, 4rem);
		font-weight: 900;
		color: #ffffff;
		text-align: center;
		white-space: nowrap;
		text-shadow: 0 3px 12px rgb(0 0 0 / 60%);
		text-fit: shrink;
	}

	.trophy {
		width: 2em;
		height: 2em;
		background-image: url('$lib/assets/trophy.png');
		background-repeat: no-repeat;
		background-position: center center;
		background-size: contain;
	}

	.name-others-wrapper {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.4rem 1rem;
		align-items: center;
		width: min(100%, 720px);
		padding: 0.8rem 1rem;
		margin-top: 1.5rem;
		text-align: left;
		background: rgb(0 0 0 / 24%);
		border: 1px solid rgb(255 255 255 / 18%);
		border-radius: 1rem;
		animation: arrive 0.8s 0.4s both;

		&:empty {
			display: none;
		}
	}

	.rank {
		min-width: 3.5rem;
		font-size: 1.1rem;
		font-weight: 800;
		color: #e0e0e0;
	}

	.rank.second {
		color: #c5c5c5;
	}

	.rank.third {
		color: #d99a6c;
	}

	.other-name {
		color: rgb(255 255 255 / 85%);

		span {
			display: inline-block;
			&:not(:last-child)::after {
				content: '・';
				opacity: 0.4;
			}
		}
	}

	.congratulations {
		margin-top: 1.5rem;
		font-size: clamp(0.75rem, 2vw, 1rem);
		font-weight: 800;
		color: rgb(255 224 130 / 85%);
		letter-spacing: 0.25em;
		animation: pulse 2s ease-in-out infinite;
	}

	@keyframes arrive {
		from {
			opacity: 0;
			transform: translateY(18px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.configs {
		position: fixed;
		right: 1em;
		bottom: 1em;
		opacity: 0.2;
		transition: opacity 0.3s ease;

		&:hover {
			opacity: 1;
		}

		button {
			font-size: 1rem;
			color: white;
			background: transparent;
			border: 1px solid white;
			box-shadow: none !important;
		}
	}

	@keyframes card-pop {
		from {
			opacity: 0;
			transform: scale(0.82);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@keyframes title-shine {
		0%,
		100% {
			filter: brightness(1);
		}
		50% {
			filter: brightness(1.35);
		}
	}

	@keyframes shine {
		0%,
		30% {
			transform: translateX(-100%);
		}
		65%,
		100% {
			transform: translateX(100%);
		}
	}

	@keyframes pulse {
		0%,
		100% {
			opacity: 0.8;
			transform: scale(1);
		}
		50% {
			opacity: 1;
			transform: scale(1.04);
		}
	}

	@keyframes fall {
		0% {
			opacity: 0;
			transform: translate3d(0, -8vh, 0) rotate(var(--rotate));
		}
		10%,
		90% {
			opacity: 0.9;
		}
		100% {
			opacity: 0;
			transform: translate3d(8vw, 110vh, 0) rotate(calc(var(--rotate) + 540deg));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			animation-duration: 0.01ms !important;
			animation-iteration-count: 1 !important;
		}
	}
</style>
