'use strict';

const form = document.querySelector('form');
const input = form.querySelector('input');
const button = form.querySelector('button');
const status = document.querySelector('#deposit-admin-status');
const transaction = document.querySelector('#deposit-admin-transaction');
let config;

async function readConfig() {
  const response = await fetch('/payments-api/deposit-config',{cache:'no-store'});
  if (!response.ok) throw new Error('Приём через смарт-контракты пока не подключён.');
  config = await response.json();
  document.querySelector('#deposit-recipient').textContent = config.recipient;
  document.querySelector('#deposit-factory').textContent = config.factory;
  button.disabled = false;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const wallet = window.ethereum;
  if (!wallet) {
    status.textContent = 'Откройте эту страницу в браузере с кошельком администратора.';
    return;
  }
  const recipient = input.value.trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(recipient) || /^0x0{40}$/.test(recipient)) {
    status.textContent = 'Введите действующий адрес BNB Smart Chain.';
    return;
  }
  button.disabled = true;
  transaction.hidden = true;
  try {
    const [account] = await wallet.request({method:'eth_requestAccounts'});
    if (account?.toLowerCase() !== config.admin.toLowerCase()) {
      throw new Error('Выберите кошелёк администратора.');
    }
    if (await wallet.request({method:'eth_chainId'}) !== '0x38') {
      await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x38'}]});
    }
    const hash = await wallet.request({method:'eth_sendTransaction',params:[{
      from:account, to:config.factory, value:'0x0',
      data:'0x3bbed4a0' + recipient.slice(2).padStart(64,'0')
    }]});
    transaction.href = 'https://bscscan.com/tx/' + encodeURIComponent(hash);
    transaction.hidden = false;
    status.textContent = 'Изменение отправлено. После подтверждения обнови страницу для проверки адреса.';
  } catch (error) {
    status.textContent = error.code === 4001 ? 'Подпись отменена.' : (error.message || 'Не удалось изменить получателя.');
  } finally {
    button.disabled = false;
  }
});

readConfig().catch(error => { status.textContent = error.message; });
