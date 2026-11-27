import {projectId} from './wallet-config.mjs';
export {projectId};

export async function createWalletPicker(onAccountsChanged) {
  const [{ createAppKit }, { EthersAdapter }, { bsc }, { createAppKitWalletButton }] = await Promise.all([
    import('https://esm.sh/@reown/appkit@1.8.21?target=es2022'),
    import('https://esm.sh/@reown/appkit-adapter-ethers@1.8.21?target=es2022'),
    import('https://esm.sh/@reown/appkit@1.8.21/networks?target=es2022'),
    import('https://esm.sh/@reown/appkit-wallet-button@1.8.21?target=es2022')
  ]);
  const appKit = createAppKit({
    projectId,
    adapters: [new EthersAdapter()],
    networks: [bsc],
    metadata: {
      name: 'NOVEX',
      description: 'NOVEX wallet connection',
      url: location.origin,
      icons: [location.origin + '/assets/novex-header-mark.webp']
    },
    themeMode: 'dark',
    themeVariables: {
      '--apkt-accent':'#f5f6f8',
      '--apkt-color-mix':'#20242a',
      '--apkt-color-mix-strength':28,
      '--apkt-border-radius-master':'3px'
    },
    features: { analytics:false, email:false, socials:false }
  });
  appKit.subscribeAccount(({ address, isConnected }) => {
    onAccountsChanged(isConnected && address ? [address] : []);
  });
  const walletButtons = createAppKitWalletButton({ namespace:'eip155' });

  function addWalletChoices() {
    // AppKit owns the QR flow. Add shortcuts to its initial QR view only.
    const router = document.querySelector('w3m-modal')?.shadowRoot?.querySelector('w3m-router');
    const view = router?.shadowRoot?.querySelector('w3m-connecting-wc-view');
    const qrView = view?.shadowRoot?.querySelector('w3m-connecting-wc-qrcode');
    if (!qrView) return false;
    if (view.shadowRoot.querySelector('[data-novex-wallets]')) return true;
    const choices = document.createElement('div');
    choices.dataset.novexWallets = '';
    choices.innerHTML = `
      <style>
        [data-novex-wallets] { margin:0 16px 14px; padding:12px 0 0; border-top:1px solid #41464e; text-align:center; color:#f4f5f6; font:500 13px system-ui; }
        [data-novex-wallets] p { margin:0 0 9px; }
        [data-novex-wallets] div { display:grid; grid-template-columns:1fr 1fr; gap:7px; }
        [data-novex-wallets] button { border:1px solid #565b63; background:#23262b; color:inherit; border-radius:9px; min-height:40px; cursor:pointer; font:inherit; }
        [data-novex-wallets] button:first-child { background:#f5f6f8; color:#121316; border-color:#f5f6f8; }
      </style>
      <p>Популярные кошельки</p>
      <div>
        <button type="button" data-wallet="okx">OKX Wallet</button>
        <button type="button" data-wallet="metamask">MetaMask</button>
        <button type="button" data-wallet="trust">Trust Wallet</button>
        <button type="button" data-wallet="all">Все кошельки</button>
      </div>
      <p data-wallet-status role="status" hidden></p>`;
    choices.addEventListener('click', event => {
      const wallet = event.target.closest('button')?.dataset.wallet;
      if (wallet === 'trust' && (navigator.maxTouchPoints > 0 || /Android|iPhone|iPad/i.test(navigator.userAgent))) {
        const uri = qrView.shadowRoot?.querySelector('wui-qr-code')?.getAttribute('uri');
        const status = choices.querySelector('[data-wallet-status]');
        if (!uri?.startsWith('wc:')) {
          status.textContent = 'Дождитесь появления QR-кода и нажмите Trust Wallet ещё раз.';
          status.hidden = false;
          return;
        }
        status.hidden = true;
        const link = new URL('https://link.trustwallet.com/wc');
        link.searchParams.set('uri', uri);
        window.open(link.href, '_blank', 'noopener,noreferrer');
        return;
      }
      if (wallet === 'all') void appKit.open({ view:'AllWallets' });
      else if (wallet) void walletButtons.connect(wallet).catch(() => appKit.open({ view:'Connect' }));
    });
    view.shadowRoot.append(choices);
    return true;
  }

  async function open() {
    if (appKit.getIsConnectedState()) return appKit.open({ view:'Account' });
    await appKit.open({ view:'ConnectingWalletConnect' });
    for (let attempt = 0; attempt < 30; attempt++) {
      if (addWalletChoices()) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  return {
    open,
    provider: () => appKit.getWalletProvider(),
    switchToBnb: () => appKit.switchNetwork(bsc)
  };
}
