import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { useCallback, useEffect, useRef, useState } from 'react';
import { explainError, readGame } from './sui/game';
import type { GameSnapshot } from './sui/game';

interface GameRead {
  id: string;
  game: GameSnapshot | null;
  error: string | null;
}

export function useGame(client: SuiGrpcClient, id: string | null) {
  const [state, setState] = useState<GameRead | null>(null);
  const request = useRef(0);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!id) return;
    const serial = ++request.current;
    try {
      const game = await readGame(client, id, signal);
      if (serial === request.current && !signal?.aborted) setState({ id, game, error: null });
    } catch (error) {
      if (serial !== request.current || signal?.aborted) return;
      const message = explainError(error, 'Не удалось прочитать состояние партии.');
      setState((previous) => ({
        id,
        game: previous?.id === id ? previous.game : null,
        error: message,
      }));
    }
  }, [client, id]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout>;
    async function poll(initial = false) {
      if (initial || document.visibilityState === 'visible') await refresh(controller.signal);
      if (!controller.signal.aborted) timeout = setTimeout(poll, 2500);
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refresh(controller.signal);
    };
    void poll(true);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      controller.abort();
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [id, refresh]);

  const selected = id && state?.id === id ? state : null;
  return { game: selected?.game ?? null, error: selected?.error ?? null, loading: Boolean(id && !selected), refresh };
}
