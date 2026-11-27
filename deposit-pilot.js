import {createWalletPicker} from '/walletconnect.mjs';

const connect = document.querySelector('#wallet');
const approve = document.querySelector('#approve');
const status = document.querySelector('#status');
const admin = '0x7aeb69c69a79e24bd2318a35fdacb6129849c212';
let provider;
let picker;

function showAccount(accounts) {
  approve.disabled = accounts?.[0]?.toLowerCase() !== admin;
  if (accounts?.length) status.textContent = approve.disabled
    ? 'Подключи кошелёк администратора 0x7AEB…c212.'
    : 'Кошелёк администратора подключён.';
}

async function request(path,options) {
  const response = await fetch('/payments-api' + path,{...options,cache:'no-store'});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Тестовый счёт недоступен.');
  return data;
}

connect.addEventListener('click', async () => {
  try {
    if (window.ethereum?.request) {
      provider = window.ethereum;
      showAccount(await provider.request({method:'eth_requestAccounts'}));
      return;
    }
    picker ??= await createWalletPicker(showAccount);
    const existingProvider = picker.provider();
    if (existingProvider) showAccount(await existingProvider.request({method:'eth_accounts'}));
    else await picker.open();
  } catch (error) {
    status.textContent = error.message || 'Не удалось подключить кошелёк.';
  }
});

approve.addEventListener('click', async () => {
  approve.disabled = true;
  try {
    const wallet = provider || picker?.provider();
    if (!wallet?.request) throw new Error('Подключи кошелёк ещё раз.');
    const [account] = await wallet.request({method:'eth_accounts'});
    if (account?.toLowerCase() !== admin || Number(await wallet.request({method:'eth_chainId'})) !== 56) {
      throw new Error('Выбери кошелёк 0x7AEB…c212 и сеть BNB Smart Chain.');
    }
    await request('/balance');
    const {message} = await request('/contract-pilot');
    const hex = '0x' + Array.from(new TextEncoder().encode(message),byte => byte.toString(16).padStart(2,'0')).join('');
    const signature = await wallet.request({method:'personal_sign',params:[hex,account]});
    const {id} = await request('/contract-pilot',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({signature})
    });
    location.assign('/screens/22.html?checkout=1&invoice=' + encodeURIComponent(id));
  } catch (error) {
    status.textContent = error.message || 'Не удалось открыть тестовый счёт.';
    approve.disabled = false;
  }
});
