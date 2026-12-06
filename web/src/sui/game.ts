import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import {
  SUI_CLOCK_OBJECT_ID,
  SUI_TYPE_ARG,
  normalizeSuiAddress,
  normalizeStructTag,
} from '@mysten/sui/utils';

export const PACKAGE_ID = '0xfac8968cb2cfa0e6b04eeff43a391bff19a89991305eec26b52bbb577039c686';
export const SETTINGS_ID = '0x96640090e562b92819a0f0afdae1557a159fabb98ca7f52c07a1563463303c2c';
export const BOARD_SIZE = 5;
export const CELL_COUNT = BOARD_SIZE ** 2;
export const TURN_SECONDS = 60;
export const EXPLORER = 'https://suiscan.xyz/testnet';
const GAME_TYPE = PACKAGE_ID + '::game::Game';

const playerBcs = bcs.struct('Player', {
  account: bcs.Address,
  cell: bcs.U64,
  color: bcs.U8,
  purchasedColor: bcs.Bool,
});

const gameBcs = bcs.struct('GameView', {
  players: bcs.vector(playerBcs),
  collapsedCells: bcs.vector(bcs.Bool),
  currentPlayer: bcs.option(bcs.Address),
  deadlineMs: bcs.option(bcs.U64),
  winner: bcs.option(bcs.Address),
  skinPriceMist: bcs.U64,
});

export interface Player {
  account: string;
  cell: number;
  color: number;
  purchasedColor: boolean;
}

export interface GameSnapshot {
  players: Player[];
  collapsedCells: boolean[];
  currentPlayer: string | null;
  deadlineMs: number | null;
  winner: string | null;
  skinPriceMist: bigint;
  chainTimeMs: number;
  readAt: number;
}

export type GameAction =
  | { kind: 'create' }
  | { kind: 'join' | 'timeout'; gameId: string }
  | { kind: 'move'; gameId: string; cell: number }
  | { kind: 'skin'; gameId: string; color: number; priceMist: bigint };

function gameFunction(name: string) {
  return PACKAGE_ID + '::game::' + name;
}

export function buildGameTransaction(action: GameAction, sender: string) {
  const tx = new Transaction();
  tx.setSender(sender);

  switch (action.kind) {
    case 'create':
      tx.moveCall({ target: gameFunction('create_game') });
      break;
    case 'join':
      tx.moveCall({ target: gameFunction('join_game'), arguments: [tx.object(action.gameId)] });
      break;
    case 'move':
      tx.moveCall({
        target: gameFunction('play_turn'),
        arguments: [
          tx.object(action.gameId),
          tx.pure.u8(Math.floor(action.cell / BOARD_SIZE)),
          tx.pure.u8(action.cell % BOARD_SIZE),
        ],
      });
      break;
    case 'timeout':
      tx.moveCall({ target: gameFunction('claim_timeout'), arguments: [tx.object(action.gameId)] });
      break;
    case 'skin':
      tx.moveCall({
        target: gameFunction('buy_skin'),
        arguments: [
          tx.object(action.gameId),
          tx.object(SETTINGS_ID),
          tx.pure.u8(action.color),
          tx.coin({ type: SUI_TYPE_ARG, balance: action.priceMist }),
        ],
      });
      break;
  }

  return tx;
}

const moveErrors = [
  'К этой партии уже присоединился второй игрок.',
  'Этот кошелёк уже участвует в партии.',
  'Партия сейчас не в игре.',
  'Сейчас ход другого игрока.',
  'Время на ход истекло.',
  'Клетка находится за пределами поля.',
  'Можно ходить только на соседнюю клетку.',
  'Эта клетка занята или провалилась.',
  'Время соперника ещё не вышло.',
  'Победу по тайм-ауту может забрать ожидающий игрок.',
  'Партия уже завершена.',
  'Покупка доступна только участникам партии.',
  'Выбери другой цвет.',
  'Ты уже менял цвет в этой партии.',
  'Сумма оплаты не совпала с ценой в контракте.',
];

export function executionMessage(error: SuiClientTypes.ExecutionError) {
  if (error.$kind === 'MoveAbort') {
    const abort = error.MoveAbort;
    return moveErrors[Number(abort.abortCode)] ?? error.message;
  }

  return error.message;
}

export function explainError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : String(error);

  if (/reject|cancel|denied|declined/i.test(message)) return 'Подпись отменена в кошельке.';
  if (/insufficient|gas coin|gas balance|not enough.*gas/i.test(message)) {
    return 'На балансе кошелька мало тестовых SUI. Пополни его через faucet.';
  }
  if (/not found|does not exist|notexist|NOT_FOUND/i.test(message)) {
    return 'Партия с таким ID не найдена в Testnet.';
  }
  if (/type mismatch|type.*argument|object.*type/i.test(message)) {
    return 'Этот объект не относится к игре «Обвал».';
  }
  if (/failed to fetch|unavailable|deadline exceeded|network|timed? out/i.test(message)) {
    return 'Testnet временно не отвечает. Попробуй обновить данные.';
  }

  return fallback;
}

export async function readGame(client: SuiGrpcClient, id: string, signal?: AbortSignal): Promise<GameSnapshot> {
  const tx = new Transaction();
  tx.setSender(normalizeSuiAddress('0x0'));
  tx.moveCall({ target: gameFunction('get_game'), arguments: [tx.object(id)] });
  tx.moveCall({ target: '0x2::clock::timestamp_ms', arguments: [tx.object(SUI_CLOCK_OBJECT_ID)] });

  const result = await client.simulateTransaction({
    transaction: tx,
    checksEnabled: false,
    include: { commandResults: true },
    signal,
  });
  const executed = result.Transaction ?? result.FailedTransaction;
  if (!executed.status.success) throw new Error(executionMessage(executed.status.error));

  const viewBytes = result.commandResults?.[0]?.returnValues[0]?.bcs;
  const timeBytes = result.commandResults?.[1]?.returnValues[0]?.bcs;
  if (!viewBytes || !timeBytes) throw new Error('В ответе Sui отсутствует состояние партии.');

  const state = gameBcs.parse(viewBytes);
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, cell: Number(player.cell) })),
    deadlineMs: state.deadlineMs === null ? null : Number(state.deadlineMs),
    skinPriceMist: BigInt(state.skinPriceMist),
    chainTimeMs: Number(bcs.U64.parse(timeBytes)),
    readAt: performance.now(),
  };
}

export async function findCreatedGame(client: SuiGrpcClient, digest: string) {
  const result = await client.waitForTransaction({
    digest,
    include: { effects: true, objectTypes: true },
  });
  const executed = result.Transaction ?? result.FailedTransaction;
  if (!executed.status.success) throw new Error(executionMessage(executed.status.error));

  const game = executed.effects.changedObjects.find((object) => {
    const type = executed.objectTypes[object.objectId];
    return object.idOperation === 'Created' && Boolean(type && normalizeStructTag(type) === GAME_TYPE);
  });
  if (!game) throw new Error('В транзакции не найден ID созданной партии.');
  return game.objectId;
}

export function parseGameId(input: string): string | null {
  let candidate = input.trim();
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const url = new URL(candidate);
      candidate = url.searchParams.get('game') ?? url.pathname.match(/\/object\/([^/]+)\/?$/)?.[1] ?? '';
    } catch {
      return null;
    }
  }
  return /^0x[\da-f]{1,64}$/i.test(candidate) ? normalizeSuiAddress(candidate.toLowerCase()) : null;
}

export function shortId(id: string) {
  return id.slice(0, 6) + '…' + id.slice(-4);
}
