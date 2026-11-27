'use strict';

const novexWallet = (() => {
  const chainId = '0x38';
  const usdtContract = '0x55d398326f99059ff775485246999027b3197955';
  const addressPattern = /^0x[0-9a-f]{40}$/i;
  const zeroAddress = '0x' + '0'.repeat(40);
  const controls = document.querySelectorAll('[data-connect-wallet]');
  let observedProvider;
  let pickerPromise;
  function loadPicker() {
    pickerPromise ??= import('/walletconnect.mjs').then(module =>
      module.projectId ? module.createWalletPicker(render) : null
    ).catch(error => {
      pickerPromise = undefined;
      throw error;
    });
    return pickerPromise;
  }

  function render(accounts) {
    const address = accounts?.[0];
    controls.forEach(button => {
      const label = button.querySelector('[data-wallet-label]');
      label.textContent = address
        ? address.slice(0, 6) + '…' + address.slice(-4)
        : label.dataset.walletDisconnected || 'Войти';
    });
  }

  async function connect() {
    const picker = await loadPicker();
    const provider = picker ? picker.provider() : window.ethereum;
    if (picker && !provider) {
      await picker.open();
      return null;
    }
    return { ...await connectProvider(provider), picker };
  }

  async function connectProvider(provider) {
    if (!provider?.request) throw new Error('Откройте NOVEX в браузере кошелька или подключите расширение с поддержкой BNB Smart Chain.');
    if (observedProvider !== provider) {
      provider.on?.('accountsChanged', render);
      observedProvider = provider;
    }
    let accounts = await provider.request({ method:'eth_accounts' });
    if (!accounts?.length) accounts = await provider.request({ method:'eth_requestAccounts' });
    render(accounts);
    if (!addressPattern.test(accounts?.[0] || '')) throw new Error('Кошелёк не предоставил адрес.');
    return { provider, address:accounts[0] };
  }

  controls.forEach(button => button.addEventListener('click', async event => {
    event.preventDefault();
    button.closest('dialog.side-menu[open]')?.close();
    try {
      const picker = await loadPicker();
      if (picker) await picker.open();
      else await connectProvider(window.ethereum);
    } catch (error) {
      showNotice('Подключение кошелька', errorMessage(error));
    }
  }));
  if (controls.length) loadPicker().then(picker => {
    const provider = picker ? picker.provider() : window.ethereum;
    if (!provider?.request) return;
    observedProvider = provider;
    provider.on?.('accountsChanged', render);
    return provider.request({ method:'eth_accounts' }).then(render);
  }).catch(() => {});

  function errorMessage(error) {
    if (error.code === 4001) return 'Действие отменено в кошельке.';
    if (error.code === 4902) return 'Добавьте BNB Smart Chain в кошелёк и повторите попытку.';
    return error.code === undefined ? error.message : 'Кошелёк отклонил запрос. Проверьте сеть и баланс.';
  }

  const pendingKey = 'novex-direct-deposit';
  async function paymentRequest(path, body) {
    const response = await fetch('/payments-api' + path, body ? {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    } : { cache:'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Сервис пополнения недоступен.');
    return result;
  }

  async function sendPendingDeposit(pending) {
    await paymentRequest('/direct/' + pending.id + '/submit',{hash:pending.hash});
    localStorage.removeItem(pendingKey);
    return pending.hash;
  }

  function resumeDeposit() {
    const saved = localStorage.getItem(pendingKey);
    return saved ? sendPendingDeposit(JSON.parse(saved)) : null;
  }

  async function depositUsdt(amount, recipient) {
    if (!addressPattern.test(recipient) || [zeroAddress, usdtContract].includes(recipient.toLowerCase())) {
      throw new Error('Адрес получателя USDT ещё не настроен.');
    }
    if (!/^\d+(?:\.\d{1,18})?$/.test(amount)) throw new Error('Введите сумму с точностью до 18 знаков после запятой.');
    const [whole, fraction = ''] = amount.split('.');
    const units = BigInt(whole + fraction.padEnd(18, '0'));
    if (units <= 0n || units >= 2n ** 256n) throw new Error('Проверьте сумму пополнения.');

    const pending = resumeDeposit();
    if (pending) return pending;
    const connected = await connect();
    if (!connected) return null;
    const { provider, address, picker } = connected;
    if (address.toLowerCase() === recipient.toLowerCase()) throw new Error('Выберите кошелёк, отличный от адреса пополнения.');

    const isBnbChain = async () => {
      const reported = await provider.request({ method:'eth_chainId' });
      const id = typeof reported === 'string' ? reported.replace(/^eip155:/i, '') : reported;
      return Number(id) === Number(chainId);
    };
    let onBnbChain = await isBnbChain();
    if (!onBnbChain) {
      if (picker) await picker.switchToBnb();
      else await provider.request({ method:'wallet_switchEthereumChain', params:[{chainId}] });
      for (let attempt = 0; attempt < 10; attempt++) {
        onBnbChain = await isBnbChain();
        if (onBnbChain) break;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    }
    if (!onBnbChain) throw new Error('Откройте BNB Smart Chain в кошельке и повторите пополнение.');
    const accounts = await provider.request({ method:'eth_accounts' });
    if (accounts?.[0]?.toLowerCase() !== address.toLowerCase()) throw new Error('Аккаунт в кошельке изменился. Повторите попытку.');
    await paymentRequest('/balance');
    const intent = await paymentRequest('/direct',{ amount, sender:address });
    if (intent.recipient?.toLowerCase() !== recipient.toLowerCase()) throw new Error('Адрес получателя не совпадает с настройками NOVEX.');
    const message = '0x' + Array.from(new TextEncoder().encode(intent.message), byte => byte.toString(16).padStart(2,'0')).join('');
    const signature = await provider.request({ method:'personal_sign', params:[message,address] });
    await paymentRequest('/direct/' + intent.id + '/authorize',{ signature });
    if (!await isBnbChain()) throw new Error('Сеть кошелька изменилась. Повторите попытку.');
    const activeAccounts = await provider.request({ method:'eth_accounts' });
    if (activeAccounts?.[0]?.toLowerCase() !== address.toLowerCase()) throw new Error('Кошелёк изменился. Повторите попытку.');

    const data = '0xa9059cbb' + recipient.slice(2).toLowerCase().padStart(64, '0') + units.toString(16).padStart(64, '0');
    const hash = await provider.request({ method:'eth_sendTransaction', params:[{ from:address, to:usdtContract, value:'0x0', chainId, data }] });
    const submitted = { id:intent.id, hash };
    localStorage.setItem(pendingKey,JSON.stringify(submitted));
    try {
      return await sendPendingDeposit(submitted);
    } catch {
      throw new Error('Перевод отправлен, но проверка ещё не запущена. Повторное нажатие отправит только хеш: ' + hash);
    }
  }

  resumeDeposit()?.catch(() => {});
  return { connect, depositUsdt, errorMessage };
})();
