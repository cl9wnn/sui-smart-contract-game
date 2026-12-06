import { ArrowRight, ArrowUpRight, Check, Clock3, Copy, Flag, Move, Palette, Plus, ScanLine, Search, TriangleAlert, UsersRound } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { COLORS, formatPrice } from '../game-model';
import { EXPLORER, TURN_SECONDS, shortId } from '../sui/game';
import type { GameSnapshot, Player } from '../sui/game';
import { Robot } from './GameBoard';

interface LobbyProps {
  connected: boolean;
  creating: boolean;
  pendingCreate: string | null;
  focusFinder: boolean;
  onCreate: () => void;
  onFind: (input: string) => string | null;
}

export function LobbyPanel({ connected, creating, pendingCreate, focusFinder, onCreate, onFind }: LobbyProps) {
  const [input, setInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(onFind(input));
  }

  return (
    <section className="panel lobby-panel" aria-labelledby="lobby-title">
      <div className="panel-symbol"><UsersRound size={20} /></div>
      <h2 id="lobby-title">Играть вдвоём</h2>
      <p className="panel-copy">Создай партию и отправь ссылку второму игроку.</p>

      <button className="button button-primary button-wide" type="button" disabled={creating} onClick={onCreate}>
        <Plus size={19} />
        {creating ? 'Ждём подтверждения…' : pendingCreate ? 'Найти созданную партию' : 'Создать партию'}
        {!creating && <ArrowRight size={17} className="button-tail" />}
      </button>
      {!connected && !pendingCreate && <p className="wallet-note">Для создания партии нужен кошелёк Sui.</p>}

      <form className="find-form" onSubmit={submit}>
        <label htmlFor="find-game">Открыть партию</label>
        <div className="input-group">
          <input
            id="find-game"
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (formError) setFormError(null);
            }}
            aria-invalid={Boolean(formError)}
            aria-describedby={formError ? 'find-error' : undefined}
            autoComplete="off"
            autoFocus={focusFinder}
            spellCheck={false}
            placeholder="Ссылка или ID партии"
          />
          <button type="submit" className="icon-button" aria-label="Открыть партию"><ArrowRight size={18} /></button>
        </div>
        {formError && <p className="field-error" id="find-error">{formError}</p>}
      </form>
    </section>
  );
}

export function RulesPanel() {
  const rules = [
    { icon: Move, title: 'Один шаг за ход', copy: 'Выбери соседнюю свободную клетку.' },
    { icon: ScanLine, title: 'Клетки проваливаются', copy: 'Путь назад исчезает после шага.' },
    { icon: Clock3, title: '60 секунд на ход', copy: 'Кто застрял или не успел, проигрывает.' },
  ];
  return (
    <section className="panel rules-panel" id="rules" aria-labelledby="rules-title">
      <h2 id="rules-title">Как играть</h2>
      <ul>
        {rules.map(({ icon: Icon, title, copy }) => (
          <li key={title}>
            <span className="rule-icon"><Icon size={16} /></span>
            <div><h3>{title}</h3><p>{copy}</p></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface NextGameActionsProps {
  busy: boolean;
  recovering: boolean;
  onNewGame: () => void;
  onOpenAnother: () => void;
}

export function NextGameActions({ busy, recovering, onNewGame, onOpenAnother }: NextGameActionsProps) {
  return (
    <div className="next-game-actions">
      <button type="button" className="button button-primary button-wide" onClick={onNewGame} disabled={busy}>
        <Plus size={17} /> {busy ? 'Ждём подтверждения…' : recovering ? 'Найти созданную партию' : 'Новая партия'}
      </button>
      <button type="button" className="button button-secondary button-wide" onClick={onOpenAnother} disabled={busy}>
        <Search size={16} /> Открыть другую партию
      </button>
    </div>
  );
}

interface MatchProps {
  id: string;
  game: GameSnapshot;
  address: string | null;
  ownPlayer: Player | undefined;
  timeLeft: number | null;
  busy: boolean;
  canAct: boolean;
  onJoin: () => void;
  onTimeout: () => void;
  onBuy: (color: number) => void;
  onCopy: () => void;
  copied: boolean;
  nextGame: NextGameActionsProps;
}

export function MatchPanel({ id, game, address, ownPlayer, timeLeft, busy, canAct, onJoin, onTimeout, onBuy, onCopy, copied, nextGame }: MatchProps) {
  const waiting = game.players.length === 1;
  const myTurn = address !== null && address === game.currentPlayer;
  const winnerIndex = game.players.findIndex((player) => player.account === game.winner);
  const expired = timeLeft === 0;
  let title = 'Партия идёт';
  let subtitle = 'Состояние поля обновляется из Sui Testnet.';

  if (winnerIndex !== -1) {
    title = ownPlayer ? (game.winner === address ? 'Ты победил!' : 'Ты проиграл') : 'Победил игрок ' + (winnerIndex + 1);
    subtitle = ownPlayer && game.winner !== address
      ? 'Победил игрок ' + (winnerIndex + 1) + '.'
      : 'Результат записан в Sui Testnet.';
  } else if (waiting) {
    title = 'Ждём второго игрока';
    subtitle = ownPlayer ? 'Поделись ссылкой, чтобы начать игру.' : 'Место второго игрока свободно.';
  } else if (expired) {
    title = 'Время на ход истекло';
    subtitle = 'Ожидающий игрок может заявить победу.';
  } else if (ownPlayer) {
    title = myTurn ? 'Твой ход' : 'Ход соперника';
    subtitle = myTurn ? 'Выбери одну из подсвеченных клеток.' : 'Соперник выбирает следующий шаг.';
  }

  return (
    <>
      <section className="panel match-panel" aria-labelledby="match-title">
        <div className="match-meta">
          <a href={EXPLORER + '/object/' + id} target="_blank" rel="noreferrer">Партия {shortId(id)} <ArrowUpRight size={13} /></a>
          <button type="button" className="icon-button" onClick={onCopy} title="Скопировать ссылку" aria-label="Скопировать ссылку">
            {copied ? <Check size={17} /> : <Copy size={17} />}
          </button>
        </div>
        <h2 id="match-title">{title}</h2>
        <p className="panel-copy">{subtitle}</p>

        {timeLeft !== null && (
          <div className={'timer' + (timeLeft <= 10_000 ? ' timer-low' : '')}>
            <div className="timer-caption"><span><Clock3 size={15} /> Осталось</span><strong>{Math.ceil(timeLeft / 1000)} с</strong></div>
            <progress value={Math.min(timeLeft, TURN_SECONDS * 1000)} max={TURN_SECONDS * 1000} aria-label="Время до конца хода" />
          </div>
        )}

        <ul className="player-list">
          {[0, 1].map((index) => {
            const player = game.players[index];
            return (
              <li key={index} className={player?.account === game.currentPlayer ? 'player-active' : undefined}>
                <span className="player-avatar"><Robot color={player?.color ?? index} player={index + 1} small /></span>
                <span><strong>Игрок {index + 1}</strong><small>{player ? shortId(player.account) : 'Свободное место'}</small></span>
                {player && player.account === address && <span className="player-role">Ты</span>}
              </li>
            );
          })}
        </ul>
        {waiting && !ownPlayer && (
          <button type="button" className="button button-primary button-wide match-action" onClick={onJoin} disabled={busy || !canAct}>
            <UsersRound size={18} /> Присоединиться
          </button>
        )}
        {waiting && ownPlayer && (
          <button type="button" className="button button-secondary button-wide match-action" onClick={onCopy}>
            {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Ссылка скопирована' : 'Скопировать приглашение'}
          </button>
        )}
        {expired && ownPlayer && !myTurn && !game.winner && (
          <button type="button" className="button button-primary button-wide match-action" onClick={onTimeout} disabled={busy || !canAct}>
            <Flag size={17} /> Заявить победу
          </button>
        )}
        {game.winner && <NextGameActions {...nextGame} />}
      </section>
      {ownPlayer && !game.winner && (
        <SkinPanel
          key={id + ownPlayer.account}
          player={ownPlayer}
          price={game.skinPriceMist}
          disabled={busy || !canAct}
          onBuy={onBuy}
        />
      )}
    </>
  );
}

function SkinPanel({ player, price, disabled, onBuy }: { player: Player; price: bigint; disabled: boolean; onBuy: (color: number) => void }) {
  const [color, setColor] = useState<number | null>(null);
  return (
    <section className="panel skin-panel" aria-labelledby="skin-title">
      <h2 id="skin-title"><Palette size={16} /> Цвет робота</h2>
      {player.purchasedColor ? (
        <p className="panel-copy"><Check size={15} /> Цвет изменён на эту партию.</p>
      ) : (
        <>
          <div className="palette" aria-label="Доступные цвета">
            {COLORS.map(({ name, value }, index) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                aria-pressed={(color ?? player.color) === index}
                title={name}
                style={{ backgroundColor: value }}
                onClick={() => setColor(index)}
              />
            ))}
          </div>
          <button
            className="button button-secondary button-wide"
            type="button"
            disabled={disabled || color === null || color === player.color}
            onClick={() => { if (color !== null && color !== player.color) onBuy(color); }}
          >
            Купить цвет · {formatPrice(price)}
          </button>
        </>
      )}
    </section>
  );
}

export function Feedback({ text, error = false, digest }: { text: string; error?: boolean; digest?: string }) {
  return (
    <div className={'feedback' + (error ? ' feedback-error' : '')} role={error ? 'alert' : 'status'}>
      {error ? <TriangleAlert size={18} /> : <Check size={18} />}
      <span>{text}</span>
      {digest && <a href={EXPLORER + '/tx/' + digest} target="_blank" rel="noreferrer" aria-label="Открыть транзакцию в обозревателе"><ArrowUpRight size={16} /></a>}
    </div>
  );
}
