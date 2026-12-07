import type { CSSProperties } from 'react';
import { Grid2X2, ScanLine } from 'lucide-react';
import { COLORS } from '../game-model';
import { BOARD_SIZE } from '../sui/game';
import type { Player } from '../sui/game';

const columns = ['A', 'B', 'C', 'D', 'E'];

export function Robot({ color, player, small = false }: { color: number; player: number; small?: boolean }) {
  const shade = COLORS[color] ?? COLORS[0];
  return (
    <span
      className={'robot' + (small ? ' robot-small' : '')}
      style={{ '--robot-color': shade.value, '--robot-face': shade.face } as CSSProperties}
      aria-hidden="true"
    >
      <span className="robot-signal" />
      <span className="robot-shell">
        <span className="robot-face">
          <span />
          <span />
        </span>
        {!small && <span className="robot-label">{player}</span>}
      </span>
    </span>
  );
}

interface BoardProps {
  collapsedCells: boolean[];
  players: Player[];
  legal: Set<number>;
  preview: boolean;
  loading: boolean;
  hint: string;
  onMove: (cell: number) => void;
}

export function GameBoard({ collapsedCells, players, legal, preview, loading, hint, onMove }: BoardProps) {
  const collapsedCount = collapsedCells.filter(Boolean).length;
  return (
    <section className="panel board-panel" aria-label="Игровое поле">
      <div className="board-heading">
        <h2><Grid2X2 size={17} /> Игровое поле</h2>
        {!preview && <span className="board-tag"><ScanLine size={14} /> 5 × 5</span>}
      </div>
      <div className="board-stage" aria-busy={loading}>
        <div className="board-fit">
          <div className="board-mat">
            <div className="column-labels" aria-hidden="true">
              {columns.map((column) => <span key={column}>{column}</span>)}
            </div>
            <div className="row-labels" aria-hidden="true">
              {columns.map((column, index) => <span key={column}>{index + 1}</span>)}
            </div>
            <div className="board-grid">
              {collapsedCells.map((collapsed, cell) => {
                const playerIndex = players.findIndex((player) => player.cell === cell);
                const player = players[playerIndex];
                const allowed = legal.has(cell);
                const coordinate = columns[cell % BOARD_SIZE] + (Math.floor(cell / BOARD_SIZE) + 1);
                const description = coordinate + (player
                  ? ', робот игрока ' + (playerIndex + 1)
                  : collapsed
                    ? ', провал'
                    : allowed ? ', доступна для хода' : ', свободная клетка');
                const className = [
                  'cell',
                  collapsed && 'cell-collapsed',
                  player && 'cell-occupied',
                  allowed && 'cell-allowed',
                ].filter(Boolean).join(' ');
                const content = player ? <Robot color={player.color} player={playerIndex + 1} />
                  : allowed ? <span className="move-marker" aria-hidden="true" /> : null;

                return allowed ? (
                  <button key={cell} type="button" className={className} aria-label={description} onClick={() => onMove(cell)}>
                    {content}
                  </button>
                ) : (
                  <div key={cell} className={className} role="img" aria-label={description}>
                    {content}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="board-footer">
        <span className="legend"><span className="legend-hole" /> {collapsedCount} из 25 провалились</span>
        {(!preview || loading) && <span>{hint}</span>}
      </div>
    </section>
  );
}
