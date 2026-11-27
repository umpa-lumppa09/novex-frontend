'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  if (document.body.hasAttribute('data-checkout-redirect')) {
    const page = params.get('return') === 'profile' ? '35' : '22';
    params.delete('return');
    params.set('checkout', '1');
    location.replace('/screens/' + page + '.html?' + params);
    return;
  }
  if (!params.has('checkout')) return;

  async function request(path, options) {
    const response = await fetch('/payments-api' + path, { ...options, cache:'no-store' });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (['INVOICE_WHOLE_AMOUNT', 'INVOICE_QUOTES_EXHAUSTED'].includes(error.code)) throw new Error(error.error);
      throw new Error('Сервис счетов временно недоступен.');
    }
    return response.json();
  }

  async function openCheckout() {
    const response = await fetch('/checkout.html');
    if (!response.ok) throw new Error();
    const layout = new DOMParser().parseFromString(await response.text(), 'text/html');
    const sheet = layout.querySelector('.checkout-sheet');
    document.body.append(sheet);
    const find = selector => sheet.querySelector(selector);
    const status = find('#checkout-status');
    const clock = find('#checkout-clock');
    const qr = find('#checkout-qr');
    const details = find('.checkout-details');
    const progress = find('#checkout-progress');
    const feedback = find('#checkout-feedback');
    const reminder = find('.checkout-reminder');
    const help = find('.checkout-help');
    const changeMethod = find('.checkout-change');
    let invoice;
    let ticker;
    let poller;
    let redirect;
    let closing = false;

    function clearCheckoutUrl() {
      for (const key of ['checkout', 'invoice', 'amount']) params.delete(key);
      history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    }

    find('.checkout-close').addEventListener('click', () => sheet.close());
    sheet.addEventListener('close', () => {
      closing = true;
      clearInterval(ticker);
      clearTimeout(poller);
      clearTimeout(redirect);
      clearCheckoutUrl();
      sheet.remove();
    });
    if (document.body.dataset.screen === '35') {
      find('.checkout-change').addEventListener('click', event => {
        const deposit = document.querySelector('[data-profile-funds][href*="15.html"]');
        if (!deposit) return;
        event.preventDefault();
        sheet.close();
        deposit.click();
      });
    }
    sheet.showModal();

    function updateClock() {
      if (invoice?.status !== 'pending') return;
      const seconds = Math.max(0, Math.ceil((Date.parse(invoice.expiresAt) - Date.now()) / 1000));
      clock.textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(part => String(part).padStart(2, '0')).join(':');
      if (!seconds) {
        details.hidden = true;
        help.hidden = true;
        reminder.hidden = true;
        status.textContent = 'Срок оплаты истёк';
      }
    }

    function render(next) {
      invoice = next;
      find('#checkout-reference').textContent = '№' + next.id.slice(0, 8).toUpperCase();
      const address = find('#checkout-address');
      if (address.textContent !== next.address) {
        const first = document.createElement('b');
        const last = document.createElement('b');
        first.textContent = next.address.slice(0, 4);
        last.textContent = next.address.slice(-4);
        address.replaceChildren(first, next.address.slice(4, -4), last);
      }
      find('#checkout-amount').textContent = next.amount;
      if (next.qr && qr.getAttribute('src') !== next.qr) qr.src = next.qr;
      qr.hidden = !qr.hasAttribute('src');
      const payable = next.status === 'pending';
      details.hidden = !payable;
      clock.hidden = !payable;
      help.hidden = !payable;
      reminder.hidden = !payable;
      changeMethod.hidden = ['confirming', 'credited'].includes(next.status);
      sheet.classList.toggle('checkout-sheet-progress', changeMethod.hidden);
      status.textContent = ({
        pending:'',
        confirming:'Перевод обнаружен. Ожидаем подтверждения сети.',
        credited:'Пополнение зачислено. Возвращаемся на главную…',
        expired:'Срок оплаты истёк'
      })[next.status] ?? 'Проверяем платёж…';
      progress.hidden = !['confirming', 'credited'].includes(next.status);
      progress.querySelector('progress').value = next.status === 'credited' ? 3 : 2;
      const transaction = progress.querySelector('a');
      transaction.hidden = !next.hash;
      if (next.hash) transaction.href = 'https://bscscan.com/tx/' + encodeURIComponent(next.hash);
      if (next.status === 'credited') {
        redirect = setTimeout(() => location.replace('/screens/22.html?deposit=credited'), 3500);
      }
      updateClock();
    }

    sheet.querySelectorAll('[data-copy-invoice]').forEach(button => button.addEventListener('click', async () => {
      if (!invoice || details.hidden) return;
      try {
        await navigator.clipboard.writeText(invoice[button.dataset.copyInvoice]);
        feedback.textContent = 'Скопировано.';
      } catch {
        feedback.textContent = 'Выделите значение и скопируйте вручную.';
      }
    }));

    async function poll() {
      try {
        const next = await request('/invoices/' + encodeURIComponent(invoice.id));
        if (closing) return;
        render(next);
        if (next.status === 'credited') return;
      } catch {
        if (!closing) status.textContent = 'Проверка платежа временно недоступна.';
      }
      if (!closing) poller = setTimeout(poll, 5000);
    }

    try {
      await initialAccountBalance;
      if (closing) return;
      if (!accountBalance) await request('/balance');
      const id = params.get('invoice');
      let next;
      if (id) {
        next = await request('/invoices/' + encodeURIComponent(id) + '?qr');
      } else {
        const amount = params.get('amount') ?? '';
        if (!/^\d{1,24}(?:\.\d{1,18})?$/.test(amount) || Number(amount) <= 0) {
          status.textContent = 'Выберите сумму пополнения.';
          return;
        }
        const key = 'novex-invoice-request:' + amount;
        const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
        sessionStorage.setItem(key, requestId);
        next = await request('/invoices', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({amount, requestId})
        });
        sessionStorage.removeItem(key);
      }
      if (closing) return;
      params.set('invoice', next.id);
      history.replaceState(null, '', '?' + params);
      render(next);
      if (next.status !== 'credited') {
        ticker = setInterval(updateClock, 1000);
        poller = setTimeout(poll, 5000);
      }
    } catch (error) {
      if (!closing) status.textContent = error.message;
    }
  }

  initialAccountBalance.then(() => {
    if (accountBalance && !accountBalance.profileId && !params.has('invoice')) {
      location.replace(fundsAccountGate('deposit',document.body.dataset.screen === '35'));
      return;
    }
    return openCheckout();
  }).catch(() => showNotice('Оплата заявки', 'Не удалось открыть окно оплаты. Попробуйте ещё раз.'));
})();
