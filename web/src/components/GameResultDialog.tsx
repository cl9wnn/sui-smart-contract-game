import { Flag, Trophy, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Robot } from './GameBoard';
import { NextGameActions } from './GamePanels';
import type { NextGameActionsProps } from './GamePanels';
import type { Player } from '../sui/game';

interface GameResultProps {
  won: boolean;
  winner: Player;
  winnerNumber: number;
  nextGame: NextGameActionsProps;
  onDismiss: () => void;
}

export function GameResultDialog({ won, winner, winnerNumber, nextGame, onDismiss }: GameResultProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onDismiss();
  }

  const Icon = won ? Trophy : Flag;
  return (
    <dialog
      className="result-dialog"
      ref={dialog}
      aria-labelledby="result-title"
      aria-describedby="result-description"
      onClose={onDismiss}
    >
      <div className="result-header">
        <span className={'result-icon ' + (won ? 'result-icon-won' : 'result-icon-lost')}>
          <Icon size={24} aria-hidden="true" />
        </span>
        <button className="icon-button" type="button" aria-label="Закрыть результат" onClick={close}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      <h2 id="result-title">{won ? 'Ты победил!' : 'Ты проиграл'}</h2>
      <p className="panel-copy" id="result-description">Результат партии записан в Sui Testnet.</p>
      <div className="result-winner">
        <span className="player-avatar"><Robot color={winner.color} player={winnerNumber} small /></span>
        <div>
          <span>Победитель</span>
          <strong>{won ? 'Ты · игрок ' + winnerNumber : 'Игрок ' + winnerNumber}</strong>
        </div>
      </div>
      <NextGameActions
        {...nextGame}
        onNewGame={() => { close(); nextGame.onNewGame(); }}
        onOpenAnother={() => { close(); nextGame.onOpenAnother(); }}
      />
    </dialog>
  );
}
