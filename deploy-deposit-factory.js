import { createWalletPicker } from '/walletconnect.mjs';

const status = document.querySelector('#status');
const deploy = document.querySelector('#deploy');
const connect = document.querySelector('#wallet');
const link = document.querySelector('#transaction');
let picker;
let provider;
let deployment;

async function rpc(method, params = []) {
  const response = await fetch('https://bsc-dataseed.bnbchain.org', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
  });
  const payload = await response.json();
  if (!response.ok || payload.error) throw new Error(payload.error?.message || 'Не удалось проверить транзакцию в сети.');
  return payload.result;
}

function showWallet(accounts) {
  const address = accounts?.[0] ?? '';
  deploy.disabled = !deployment || address.toLowerCase() !== deployment.from.toLowerCase();
  if (address) status.textContent = deploy.disabled
    ? 'Выбери кошелёк администратора 0x7AEB…c212.'
    : 'Кошелёк администратора подключён.';
}

connect.addEventListener('click', async () => {
  try {
    if (window.ethereum?.request) {
      provider = window.ethereum;
      showWallet(await provider.request({method:'eth_requestAccounts'}));
      return;
    }
    picker ??= await createWalletPicker(showWallet);
    await picker.open();
  } catch (error) {
    status.textContent = error.message;
  }
});

deploy.addEventListener('click', async () => {
  deploy.disabled = true;
  try {
    const wallet = provider || picker?.provider();
    if (!wallet?.request) throw new Error('Подключи кошелёк администратора ещё раз.');
    const [account] = await wallet.request({method:'eth_accounts'});
    const chain = await wallet.request({method:'eth_chainId'});
    if (account?.toLowerCase() !== deployment.from.toLowerCase() || Number(chain) !== 56) {
      throw new Error('Выбери 0x7AEB…c212 и сеть BNB Smart Chain.');
    }
    const {from,to,value,data,chainId,predicted} = deployment;
    const [code,nonce,estimate,gasPrice] = await Promise.all([
      rpc('eth_getCode',[predicted,'latest']),
      rpc('eth_getTransactionCount',[from,'pending']),
      rpc('eth_estimateGas',[{from,to,value,data}]),
      rpc('eth_gasPrice')
    ]);
    if (code !== '0x') {
      status.textContent = 'Контракт уже развёрнут. Сообщи указанный выше адрес для проверки.';
      return;
    }
    const gas = '0x' + ((BigInt(estimate)*115n+99n)/100n).toString(16);
    const hash = await wallet.request({method:'eth_sendTransaction',params:[{from,to,value,data,chainId,nonce,gas,gasPrice}]});
    link.href = 'https://bscscan.com/tx/' + encodeURIComponent(hash);
    link.hidden = false;
    status.textContent = 'Транзакция отправлена. Хеш: ' + hash;
  } catch (error) {
    status.textContent = error.message || 'Кошелёк отклонил запрос.';
    deploy.disabled = false;
  }
});

try {
  const response = await fetch('/deposit-deployment.json');
  if (!response.ok) throw new Error('Параметры развёртывания недоступны.');
  deployment = await response.json();
  document.querySelector('#factory-address').textContent = deployment.predicted;
  connect.disabled = false;
} catch (error) {
  status.textContent = error.message;
  connect.disabled = true;
}
