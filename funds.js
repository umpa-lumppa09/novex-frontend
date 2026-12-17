'use strict';

function initFunds(root) {
  const deposit = root.querySelector('.funds-deposit');
  if (!deposit) return;
  const assets = {
    USDT: ['BEP-20', 0, 0],
    ETH: ['ERC20', 0.003, 0],
    SOL: ['SOL', 0.000005, 0]
  };
  const withdrawing = deposit.hasAttribute('data-withdrawal');
  const recipient = deposit.querySelector('#crypto-recipient');
  const cryptoFormat = new Intl.NumberFormat('en-US', { useGrouping:false, maximumFractionDigits:2, roundingMode:'trunc' });
  let previousToken = '';
  const amount = deposit.querySelector('#funds-amount');
  const presets = [...deposit.querySelectorAll('[data-funds-preset]')];
  const cryptoFields = deposit.querySelector('[data-crypto-fields]');
  const sbp = root.querySelector('.sbp-form');
  let submitting = false;
  let currentRate;
  let availableUsdt = '0';
  let exactRubles;
  const cryptoSubmit = deposit.querySelector('.funds-submit');
  const checkoutLink = deposit.querySelector('[data-deposit-checkout]');
  const cardWithdrawal = sbp.hasAttribute('data-card-withdrawal');
  let cardRequestId;
  if (cardWithdrawal) sbp.addEventListener('input', () => { cardRequestId = undefined; });
  const bankToken = cardWithdrawal ? 'CARD' : 'SBP';
  const sbpRadio = deposit.querySelector('[value="' + bankToken + '"]');
  if (cardWithdrawal && new URLSearchParams(location.search).get('method') === 'card') {
    sbpRadio.checked = true;
  }
  sbpRadio.disabled = deposit.hasAttribute('data-sbp-disabled');
  sbpRadio.closest('label').hidden = sbpRadio.disabled;
  if (sbpRadio.disabled && sbpRadio.checked) deposit.elements['funds-token'].value = 'USDT';
  const chainNames = { USDT: 'BEP-20 (BNB Smart Chain)', ETH: 'ERC20 (Ethereum)', SOL: 'Solana (SOL)' };
  function updateDeposit() {
    const token = deposit.elements['funds-token'].value;
    const useSbp = token === bankToken;
    deposit.classList.toggle('is-crypto-withdrawal', withdrawing && !useSbp);
    cryptoFields.hidden = useSbp;
    sbp.hidden = !useSbp;
    amount.disabled = useSbp;
    if (recipient) recipient.disabled = useSbp;
    if (useSbp) {
      cryptoSubmit.disabled = true;
      return;
    }
    const [network, fee, balance] = assets[token];
    if (withdrawing) {
      if (previousToken !== token && amount.valueAsNumber > balance) {
        amount.value = String(balance);
      }
      previousToken = token;
      amount.min = String(fee + 0.00000001);
      amount.max = String(balance);
      deposit.querySelector('[data-chain-name]').textContent = chainNames[token];
      deposit.querySelector('[data-chain-note]').textContent = 'Убедитесь, что адрес поддерживает сеть ' + network + '.';
      deposit.querySelector('[data-chain-icon]').className = 'coin ' + token.toLowerCase();
    }
    const valid = amount.validity.valid;
    if (checkoutLink) checkoutLink.hidden = token !== 'USDT';
    const credit = valid ? cryptoFormat.format(amount.valueAsNumber) + ' ' + token : '—';
    deposit.querySelector('[data-funds-unit]').textContent = token;
    deposit.querySelector('[data-funds-credit]').textContent = withdrawing && valid
      ? '≈ ' + cryptoFormat.format(amount.valueAsNumber - fee) + ' ' + token
      : credit;
    deposit.querySelector('[data-funds-network]').textContent = withdrawing ? cryptoFormat.format(balance) + ' ' + token : token === 'USDT' ? 'BEP-20' : network;
    deposit.querySelector('[data-funds-fee]').textContent = !withdrawing && token === 'USDT' ? 'В BNB' : '~' + cryptoFormat.format(fee) + ' ' + token;
    const submitLabel = deposit.querySelector('[data-funds-submit]');
    if (submitLabel) submitLabel.textContent = valid ? 'Выставить счёт на ' + credit : 'Выставить счёт';
    cryptoSubmit.disabled = !valid || submitting;
    presets.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.fundsPreset) === amount.valueAsNumber)));
  }
  presets.forEach(button => button.addEventListener('click', () => {
    amount.value = button.dataset.fundsPreset;
    updateDeposit();
  }));
  deposit.addEventListener('input', updateDeposit);
  if (withdrawing) {
    deposit.addEventListener('submit', submitWithdrawal);
    const status = deposit.querySelector('[data-address-status]');
    deposit.querySelector('[data-address-action="paste"]').addEventListener('click', async () => {
      status.hidden = false;
      try {
        const address = (await navigator.clipboard.readText()).trim();
        if (address) recipient.value = address;
        status.textContent = address ? 'Адрес вставлен.' : 'Буфер обмена пуст.';
      } catch {
        status.textContent = 'Вставьте адрес через меню поля ввода.';
      }
    });
  }
  function openPayment() {
    const page = document.body.dataset.screen === '35' ? '35' : '22';
    const checkout = new URL('/screens/' + page + '.html', location.origin);
    checkout.search = new URLSearchParams({ checkout:'1', amount:amount.value });
    location.assign(checkout);
  }
  if (checkoutLink) checkoutLink.addEventListener('click', event => {
    event.preventDefault();
    if (deposit.reportValidity() && deposit.elements['funds-token'].value === 'USDT') openPayment();
  });
  if (!withdrawing) deposit.addEventListener('submit', event => {
    event.preventDefault();
    if (!deposit.reportValidity()) return;
    if (deposit.elements['funds-token'].value !== 'USDT') {
      showNotice('Пополнение баланса', 'Счета пока доступны для USDT в сети BEP-20.');
      return;
    }
    openPayment();
  });

  async function submitWithdrawal(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (submitting || !form.reportValidity()) return;
    const isSbp = form === sbp;
    if (isSbp && !currentRate) return;
    const request = isSbp
      ? {method:cardWithdrawal ? 'card' : 'sbp',amount:rubles.value,
         recipient:sbp.querySelector(cardWithdrawal ? '#withdraw-card' : '#withdraw-phone').value,
         bank:sbp.querySelector('#withdraw-bank').value,rate:currentRate.rate}
      : {method:'bep20',amount:amount.value,recipient:recipient.value.trim()};
    submitting = true;
    updateDeposit();
    updateSbp();
    try {
      let requestId;
      let storageKey;
      if (request.method === 'card') {
        cardRequestId ??= crypto.randomUUID();
        requestId = cardRequestId;
      } else {
        const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(request)));
        const fingerprint = Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('');
        storageKey = 'novex-withdrawal-request:' + fingerprint;
        requestId = sessionStorage.getItem(storageKey) || crypto.randomUUID();
        sessionStorage.setItem(storageKey,requestId);
      }
      await initialAccountBalance;
      const response = await fetch('/payments-api/withdrawals',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...request,requestId})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось создать заявку.');
      if (storageKey) sessionStorage.removeItem(storageKey);
      location.assign('/screens/35.html');
    } catch (error) {
      showNotice('Заявка на вывод',error.message || 'Повторите попытку.');
      void refreshAccountBalance();
      if (isSbp) void refreshRate();
    } finally {
      submitting = false;
      updateDeposit();
      updateSbp();
    }
  }
  updateDeposit();

  const rubles = sbp.querySelector('#sbp-amount');
  const rublePresets = [...sbp.querySelectorAll('[data-sbp-preset]')];
  const confirmation = sbp.querySelector('.funds-submit');
  const feedback = sbp.querySelector('.sbp-feedback');
  const credit = new Intl.NumberFormat('en-US', { useGrouping:false, maximumFractionDigits:2, roundingMode:'trunc' });
  const depositExampleRate = 50;
  function scaled(value, digits) {
    const [whole,fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(digits,'0'));
  }

  function updateSbpBalance() {
    exactRubles = currentRate
      ? scaled(availableUsdt,18) * scaled(currentRate.rate,6) / (10n ** 22n)
      : null;
    const availableLabel = sbp.querySelector('[data-sbp-available]');
    if (exactRubles === null) {
      rubles.removeAttribute('max');
      availableLabel.textContent = '—';
      return;
    }
    const cents = String(exactRubles).padStart(3,'0');
    rubles.max = cents.slice(0,-2) + '.' + cents.slice(-2);
    availableLabel.textContent = new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(rubles.max);
  }

  let rateRequest;
  function refreshRate() {
    rateRequest ??= (async () => {
      const label = sbp.querySelector('[data-sbp-rate]');
      try {
        const response = await fetch('/payments-api/withdrawals/quote',{cache:'no-store'});
        if (!response.ok) throw new Error();
        currentRate = await response.json();
        label.textContent = '1 USDT ≈ ' + Number(currentRate.rate) + ' ₽ · ' + currentRate.source;
      } catch {
        currentRate = null;
        label.textContent = 'Курс USDT/RUB временно недоступен.';
      }
      updateSbpBalance();
      updateSbp();
    })().finally(() => { rateRequest = null; });
    return rateRequest;
  }
  function updateSbp() {
    const valid = rubles.validity.valid;
    sbp.querySelector('[data-sbp-credit]').textContent = valid
      ? withdrawing ? credit.format(rubles.valueAsNumber) + ' ₽' : credit.format(rubles.valueAsNumber / depositExampleRate) + ' USDT'
      : '—';
    confirmation.disabled = !valid || submitting || (withdrawing && !currentRate);
    rublePresets.forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.sbpPreset) === rubles.valueAsNumber));
    });
  }
  rublePresets.forEach(button => button.addEventListener('click', () => {
    cardRequestId = undefined;
    rubles.value = button.dataset.sbpPreset;
    updateSbp();
  }));
  rubles.addEventListener('input', updateSbp);
  sbp.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
    feedback.hidden = false;
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      feedback.textContent = 'Скопировано: ' + button.dataset.copy;
    } catch {
      feedback.textContent = 'Не удалось скопировать. Значение: ' + button.dataset.copy;
    }
  }));
  sbp.addEventListener('submit', withdrawing ? submitWithdrawal : event => {
    event.preventDefault();
    showNotice('Подтверждение перевода', 'Это демонстрационный сценарий. Платёж не проверяется, баланс не изменится.');
  });
  updateSbp();
  if (withdrawing) {
    const refresh = ({usdt,amount:balanceAmount}) => {
      availableUsdt = balanceAmount;
      assets.USDT[2] = usdt;
      updateDeposit();
      updateSbpBalance();
      updateSbp();
    };
    if (typeof onAccountBalance === 'function') onAccountBalance(refresh);
    else document.addEventListener('novex:balance', event => refresh(event.detail));
    updateSbpBalance();
    updateSbp();
    if (sbpRadio.checked) void refreshRate();
    deposit.addEventListener('change', () => { if (sbpRadio.checked) void refreshRate(); });
    const timer = setInterval(() => {
      if (!deposit.isConnected) return clearInterval(timer);
      if (sbpRadio.checked && !document.hidden) void refreshRate();
    },60000);
  }
}

initFunds(document);
