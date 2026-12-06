import { BOARD_SIZE, CELL_COUNT } from './sui/game';
import type { GameSnapshot, Player } from './sui/game';

export const COLORS = [
  { name: 'Синий', value: '#4f7fab', face: '#182b3b' },
  { name: 'Красный', value: '#bd6260', face: '#3a2024' },
  { name: 'Зелёный', value: '#568767', face: '#1d3022' },
  { name: 'Жёлтый', value: '#d7aa56', face: '#362b1c' },
  { name: 'Фиолетовый', value: '#8b73ab', face: '#30263d' },
  { name: 'Бирюзовый', value: '#4a8f94', face: '#1e3437' },
];

export const PREVIEW_PLAYERS: Player[] = [
  { account: 'preview-1', cell: 6, color: 0, purchasedColor: false },
  { account: 'preview-2', cell: 18, color: 1, purchasedColor: false },
];

const previewHoles = new Set([0, 1, 7, 11, 12, 17, 23, 24]);
export const PREVIEW_CELLS = Array.from({ length: CELL_COUNT }, (_, cell) => previewHoles.has(cell));

export function remainingTime(game: GameSnapshot | null, now: number) {
  if (!game || game.deadlineMs === null) return null;
  return Math.max(0, game.deadlineMs - (game.chainTimeMs + now - game.readAt));
}

export function legalCells(game: GameSnapshot, player: Player): Set<number> {
  const row = Math.floor(player.cell / BOARD_SIZE);
  const column = player.cell % BOARD_SIZE;
  const occupied = new Set(game.players.map(({ cell }) => cell));
  return new Set(
    game.collapsedCells.flatMap((collapsed, cell) => {
      const rowDistance = Math.abs(Math.floor(cell / BOARD_SIZE) - row);
      const columnDistance = Math.abs((cell % BOARD_SIZE) - column);
      return !collapsed && !occupied.has(cell) && rowDistance + columnDistance === 1 ? [cell] : [];
    }),
  );
}

export function formatPrice(mist: bigint) {
  const whole = mist / 1_000_000_000n;
  const decimals = (mist % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '');
  return whole.toString() + (decimals ? ',' + decimals : '') + ' SUI';
}
