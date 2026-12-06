import { createDAppKit } from '@mysten/dapp-kit-react';
import { SuiGrpcClient } from '@mysten/sui/grpc';

export const TESTNET_RPC = 'https://fullnode.testnet.sui.io:443';

export const dAppKit = createDAppKit({
  networks: ['testnet'],
  storageKey: 'obval-wallet',
  slushWalletConfig: null,
  createClient: (network) => new SuiGrpcClient({ network, baseUrl: TESTNET_RPC }),
});

declare module '@mysten/dapp-kit-react' {
  interface Register {
    dAppKit: typeof dAppKit;
  }
}
