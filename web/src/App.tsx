import { useCurrentAccount, useCurrentClient, useDAppKit } from '@mysten/dapp-kit-react';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { ArrowUpRight, Clock3, Grid2X2, LogOut, RefreshCw, UsersRound, Wallet } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { GameBoard } from './components/GameBoard';
import { GameResultDialog } from './components/GameResultDialog';
import { Feedback, LobbyPanel, MatchPanel, RulesPanel } from './components/GamePanels';
import { legalCells, PREVIEW_CELLS, PREVIEW_PLAYERS, remainingTime } from './game-model';
import { buildGameTransaction, executionMessage, explainError, EXPLORER, findCreatedGame, PACKAGE_ID, parseGameId, shortId } from './sui/game';
import type { GameAction } from './sui/game';
import { useGame } from './use-game';

interface Notice {
  text: string;
  error?: boolean;
  digest?: string;
}

const actionMessages: Record<GameAction['kind'], string> = {
  create: 'Партия создана.',
  join: 'Ты присоединился к партии.',
  move: 'Ход записан в Testnet.',
  timeout: 'Победа записана в Testnet.',
  skin: 'Цвет робота изменён.',
};

const WalletDialog = lazy(() => import('./components/WalletDialog'));
const emptySet = new Set<number>();

function gameFromLocation() {
  return new URL(window.location.href).searchParams.get('game');
}

function gameUrl(gameId: string | null) {
  const url = new URL(window.location.href);
  if (gameId) url.searchParams.set('game', gameId);
  else url.searchParams.delete('game');
  url.hash = '';
  return url;
}

function Brand() {
  return <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>;
}

export function App() {
  const kit = useDAppKit();
  const client = useCurrentClient();
  const account = useCurrentAccount();
  const address = account ? normalizeSuiAddress(account.address) : null;
  const [route, setRoute] = useState(gameFromLocation);
  const [focusFinder, setFocusFinder] = useState(false);
  const [dismissedResults, setDismissedResults] = useState(() => new Set<string>());
  const [walletRequest, setWalletRequest] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<GameAction['kind'] | null>(null);
  const [pendingCreate, setPendingCreate] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => performance.now());
  const locked = useRef(false);

  const id = route ? parseGameId(route) : null;
  const { game, loading, error: readError, refresh } = useGame(client, id);
  const ownPlayer = game?.players.find((player) => player.account === address);
  const winnerAddress = game?.winner;
  const winnerIndex = game && winnerAddress ? game.players.findIndex((player) => player.account === winnerAddress) : -1;
  const winner = game?.players[winnerIndex];
  const resultKey = id && ownPlayer && winner ? id + ':' + ownPlayer.account : null;
  const timeLeft = remainingTime(game, now);
  const isMyTurn = game?.currentPlayer === address && Boolean(address);
  const canAct = Boolean(game && !readError && !loading);
  const canMove = Boolean(canAct && !busy && isMyTurn && timeLeft !== null && timeLeft > 0);
  const legal = canMove && game && ownPlayer ? legalCells(game, ownPlayer) : emptySet;

  useEffect(() => {
    const onPopState = () => {
      setRoute(gameFromLocation());
      setFocusFinder(false);
      setCopied(false);
      setNotice(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (game?.deadlineMs == null) return;
    const interval = setInterval(() => setNow(performance.now()), 180);
    return () => clearInterval(interval);
  }, [game?.deadlineMs]);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timeout);
  }, [copied]);

  function openGame(gameId: string | null, focusLobbyFinder = false) {
    if (route !== gameId) window.history.pushState(null, '', gameUrl(gameId));
    setRoute(gameId);
    setFocusFinder(focusLobbyFinder);
    setNow(performance.now());
    setCopied(false);
    setNotice(null);
  }

  function findGame(input: string) {
    const result = parseGameId(input);
    if (!result) return 'Вставь ссылку-приглашение или ID, начинающийся с 0x.';
    openGame(result);
    return null;
  }

  async function copyInvitation() {
    if (!id) return;
    const link = gameUrl(id).href;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setNotice({ text: 'Скопируй адрес страницы из браузера, чтобы пригласить игрока.' });
    }
  }

  async function finishCreation(digest: string) {
    const gameId = await findCreatedGame(client, digest);
    setPendingCreate(null);
    openGame(gameId);
    setNotice({ text: actionMessages.create, digest });
  }

  async function recoverCreation() {
    if (!pendingCreate || locked.current) return;
    locked.current = true;
    setBusy('create');
    try {
      await finishCreation(pendingCreate);
    } catch {
      setNotice({ text: 'ID партии пока не удалось получить. Проверь транзакцию в обозревателе.', error: true, digest: pendingCreate });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  async function submit(action: GameAction) {
    if (locked.current) return;
    if (!address) {
      setWalletRequest((request) => request + 1);
      return;
    }
    if (action.kind !== 'create' && !canAct) return;

    locked.current = true;
    setBusy(action.kind);
    setNotice(null);
    let digest: string | undefined;
    try {
      const result = await kit.signAndExecuteTransaction({ transaction: buildGameTransaction(action, address) });
      const transaction = result.Transaction ?? result.FailedTransaction;
      digest = transaction.digest;
      if (!transaction.status.success) {
        setNotice({ text: executionMessage(transaction.status.error), error: true, digest });
        void refresh();
        return;
      }

      if (action.kind === 'create') {
        setPendingCreate(digest);
        await finishCreation(digest);
      } else {
        await client.waitForTransaction({ result });
        await refresh();
        setNotice({ text: actionMessages[action.kind], digest });
      }
    } catch (error) {
      const text = digest
        ? 'Транзакция принята. Данные партии ещё обновляются.'
        : explainError(error, 'Не удалось отправить транзакцию. Проверь подключение кошелька.');
      setNotice({ text, error: !digest, digest });
      if (action.kind !== 'create') void refresh();
    } finally {
      setBusy(null);
      locked.current = false;
    }
  }

  function move(cell: number) {
    if (id && legal.has(cell)) void submit({ kind: 'move', gameId: id, cell });
  }

  function startNewGame() {
    if (pendingCreate) void recoverCreation();
    else void submit({ kind: 'create' });
  }

  function dismissResult(key: string) {
    setDismissedResults((previous) => previous.has(key) ? previous : new Set([...previous, key]));
  }

  const nextGame = {
    busy: Boolean(busy),
    recovering: Boolean(pendingCreate),
    onNewGame: startNewGame,
    onOpenAnother: () => openGame(null, true),
  };

  let hint = 'Демонстрационное поле';
  if (loading) hint = 'Загружаем поле…';
  else if (game?.winner) hint = 'Партия завершена';
  else if (game?.players.length === 1) hint = 'Ожидание соперника';
  else if (timeLeft === 0) hint = 'Время на ход истекло';
  else if (legal.size) hint = 'Выбери подсвеченную клетку';
  else if (game) hint = 'Клетки обновляются из сети';

  return (
    <>
      <header className="site-header">
        <div className="shell header-layout">
          <button type="button" className="brand" onClick={() => openGame(null)} aria-label="Обвал — главная">
            <Brand /><span>ОБВАЛ</span>
          </button>
          <div className="header-controls">
            <span className="network"><span /> Sui Testnet</span>
            <button
              type="button"
              className={'button wallet-button' + (address ? ' wallet-connected' : '')}
              onClick={() => {
                if (address) void kit.disconnectWallet().catch(() => setNotice({ text: 'Не удалось отключить кошелёк.', error: true }));
                else setWalletRequest((request) => request + 1);
              }}
              aria-label={address ? 'Отключить кошелёк ' + shortId(address) : 'Подключить кошелёк'}
            >
              <Wallet size={17} /> <span>{address ? shortId(address) : 'Подключить кошелёк'}</span>
              {address && <LogOut size={14} className="wallet-disconnect" />}
            </button>
          </div>
        </div>
      </header>

      <main className="shell">
        <section className="hero" aria-labelledby="page-title">
          <div>
            <h1 id="page-title">Обвал<span>.</span></h1>
            <p>Клетки рушатся за тобой. Оставь соперника без ходов.</p>
          </div>
          <div className="hero-specs" aria-label="Параметры игры">
            <span><UsersRound size={15} /> 2 игрока</span>
            <span><Grid2X2 size={15} /> Поле 5 × 5</span>
            <span><Clock3 size={15} /> 60 сек на ход</span>
          </div>
        </section>

        <div className="workspace">
          <GameBoard
            collapsedCells={game?.collapsedCells ?? PREVIEW_CELLS}
            players={game?.players ?? PREVIEW_PLAYERS}
            preview={!game}
            legal={legal}
            loading={loading}
            hint={hint}
            onMove={move}
          />

          <aside className="sidebar" aria-label="Управление партией">
            {notice && <Feedback {...notice} />}
            {route && !id && <Feedback text="В ссылке указан неверный ID партии." error />}
            {readError && (
              <div className="read-error">
                <Feedback text={readError} error />
                <button type="button" className="button button-secondary button-wide" onClick={() => void refresh()}>
                  <RefreshCw size={16} /> Обновить
                </button>
              </div>
            )}
            {loading && <section className="panel loading-panel" role="status">Загружаем партию из Testnet…</section>}

            {game && id ? (
              <MatchPanel
                id={id} game={game} address={address} ownPlayer={ownPlayer}
                timeLeft={timeLeft} busy={Boolean(busy)} canAct={canAct} copied={copied}
                onJoin={() => void submit({ kind: 'join', gameId: id })}
                onTimeout={() => void submit({ kind: 'timeout', gameId: id })}
                onBuy={(color) => void submit({ kind: 'skin', gameId: id, color, priceMist: game.skinPriceMist })}
                onCopy={() => void copyInvitation()} nextGame={nextGame}
              />
            ) : !loading && (
              <LobbyPanel
                connected={Boolean(address)} creating={busy === 'create'} pendingCreate={pendingCreate}
                focusFinder={focusFinder} onCreate={startNewGame} onFind={findGame}
              />
            )}
            <RulesPanel />
          </aside>
        </div>

        <footer className="site-footer">
          <span><Brand /> Обвал</span>
          <a href={EXPLORER + '/object/' + PACKAGE_ID} target="_blank" rel="noreferrer">Смарт-контракт в Testnet <ArrowUpRight size={14} /></a>
        </footer>
      </main>
      {resultKey && winner && !dismissedResults.has(resultKey) && (
        <GameResultDialog
          key={resultKey}
          won={winner.account === address}
          winner={winner}
          winnerNumber={winnerIndex + 1}
          nextGame={nextGame}
          onDismiss={() => dismissResult(resultKey)}
        />
      )}
      {walletRequest > 0 && <Suspense fallback={null}><WalletDialog request={walletRequest} /></Suspense>}
    </>
  );
}
