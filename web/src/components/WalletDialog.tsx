import { ConnectModal } from '@mysten/dapp-kit-react/ui';
import { useEffect, useRef } from 'react';
import type { ComponentRef } from 'react';

export default function WalletDialog({ request }: { request: number }) {
  const modal = useRef<ComponentRef<typeof ConnectModal>>(null);

  useEffect(() => {
    void modal.current?.show();
  }, [request]);

  return <ConnectModal ref={modal} />;
}
