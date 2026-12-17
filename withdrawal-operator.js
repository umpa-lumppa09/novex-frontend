import {createWalletPicker} from '/walletconnect.mjs';

const connect = document.querySelector('#connect');
const login = document.querySelector('#login');
const status = document.querySelector('#status');
const list = document.querySelector('#requests');
const template = document.querySelector('#withdrawal-row');
let provider;
let picker;
let challenge;

async function request(path,body) {
  const response = await fetch('/payments-api' + path,body === undefined ? {cache:'no-store'} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Сервис временно недоступен.');
  return data;
}

function showAccount(accounts) {
  login.disabled = !challenge || accounts?.[0]?.toLowerCase() !== challenge.admin.toLowerCase();
  if (accounts?.length && login.disabled) status.textContent = 'Выберите кошелёк администратора.';
}

async function loadNodeDeployments() {
  const {requests} = await request('/withdrawal-operator/node-deployments');
  document.querySelector('#node-deployments').hidden = false;
  const panel = document.querySelector('#node-requests');
  panel.replaceChildren();
  for (const node of requests) {
    const form = document.createElement('form');
    const title = document.createElement('h3');
    title.textContent = node.name.replace(' Node ',' Nodes ') + ' · ' + node.cost + ' USDT';
    const id = document.createElement('small');
    id.textContent = node.id;
    const reference = document.createElement('input');
    reference.className = 'field';
    reference.placeholder = 'Идентификатор развёрнутого ресурса';
    reference.setAttribute('aria-label',reference.placeholder);
    reference.required = true;
    reference.minLength = 4;
    reference.maxLength = 128;
    const submit = document.createElement('button');
    submit.className = 'btn';
    submit.textContent = 'Подтвердить развёртывание';
    form.append(title,id,reference,submit);
    form.addEventListener('submit',async event => {
      event.preventDefault();
      if (!confirm('Ресурс действительно развёрнут? Подтверждение спишет стоимость с баланса пользователя.')) return;
      submit.disabled = true;
      try {
        await request('/withdrawal-operator/node-deployments',{id:node.id,reference:reference.value.trim()});
        status.textContent = 'Нода активирована.';
        await loadNodeDeployments();
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    });
    panel.append(form);
  }
  if (!requests.length) panel.textContent = 'Заявок в обработке нет.';
}

const emailPanel = document.querySelector('#rejection-email');
if (emailPanel) emailPanel.querySelector('form').addEventListener('submit',async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button');
  const feedback = emailPanel.querySelector('[role="status"]');
  const id = form.elements.requestId.value.trim();
  submit.disabled = true;
  feedback.textContent = '';
  try {
    const endpoint = '/withdrawal-operator/rejection-email';
    const target = await request(endpoint,{id});
    if (target.sent) {
      feedback.textContent = 'Письмо по этой заявке уже отправлено.';
      return;
    }
    const confirmation = 'Отправить письмо об отклонении заявки СБП на '+target.amount+
      ' пользователю '+target.nickname+' ('+target.email+')?';
    if (!window.confirm(confirmation)) return;
    const result = await request(endpoint,{id,email:target.email});
    feedback.textContent = result.alreadySent ? 'Письмо по этой заявке уже отправлено.' :
      'Resend принял письмо к отправке.';
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

async function load() {
  const {requests} = await request('/withdrawal-operator/requests');
  if (emailPanel) emailPanel.hidden = false;
  await loadNodeDeployments();
  list.replaceChildren();
  for (const entry of requests) {
    const row = template.content.cloneNode(true);
    row.querySelector('h2').textContent = entry.method === 'card' ? entry.payout + ' ₽ · Банковская карта' : entry.method === 'sbp' ? entry.payout + ' ₽ · СБП' : entry.payout + ' USDT · BEP-20';
    row.querySelector('[data-recipient]').textContent = entry.recipient;
    if (entry.method === 'card') {
      const recipient = row.querySelector('[data-recipient]');
      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.textContent = 'Показать номер карты';
      recipient.after(reveal);
      reveal.addEventListener('click',async () => {
        if (recipient.textContent !== entry.recipient) {
          recipient.textContent = entry.recipient;
          reveal.textContent = 'Показать номер карты';
          return;
        }
        reveal.disabled = true;
        try {
          const details = await request('/withdrawal-operator/card',{id:entry.id});
          recipient.textContent = details.recipient;
          reveal.textContent = 'Скрыть номер карты';
        } catch (error) { status.textContent = error.message; }
        finally { reveal.disabled = false; }
      });
    }
    row.querySelector('[data-bank]').textContent = entry.bank ?? '';
    row.querySelector('[data-details]').textContent = entry.id + ' · ' + entry.amount + ' USDT · ' + new Date(entry.createdAt).toLocaleString('ru-RU');
    const form = row.querySelector('form');
    async function resolve(outcome) {
      const reference = form.elements.reference.value.trim();
      if (outcome === 'paid' && reference.length < 4) {
        status.textContent = 'Укажите номер операции или хеш выплаты.';
        return;
      }
      const prompt = outcome === 'paid'
        ? 'Выплата уже отправлена и данные заявки проверены?'
        : 'Отклонить заявку и вернуть сумму на баланс пользователя?';
      if (!window.confirm(prompt)) return;
      const buttons = [...form.querySelectorAll('button')];
      buttons.forEach(button => {button.disabled = true;});
      try {
        await request('/withdrawal-operator/requests',{id:entry.id,status:outcome,reference});
        status.textContent = 'Заявка обновлена.';
        await load();
      } catch (error) {
        status.textContent = error.message;
        buttons.forEach(button => {button.disabled = false;});
      }
    }
    form.addEventListener('submit',event => {event.preventDefault(); void resolve('paid');});
    row.querySelector('[data-reject]').addEventListener('click',() => void resolve('rejected'));
    list.append(row);
  }
  if (!requests.length) list.textContent = 'Заявок в обработке нет.';
}

connect.addEventListener('click',async () => {
  try {
    await request('/balance');
    challenge = await request('/withdrawal-operator/session');
    if (window.ethereum?.request) {
      provider = window.ethereum;
      showAccount(await provider.request({method:'eth_requestAccounts'}));
    } else {
      picker ??= await createWalletPicker(showAccount);
      const wallet = picker.provider();
      if (wallet) showAccount(await wallet.request({method:'eth_accounts'}));
      else await picker.open();
    }
  } catch (error) {
    status.textContent = error.message;
  }
});

login.addEventListener('click',async () => {
  login.disabled = true;
  try {
    const wallet = provider || picker?.provider();
    const [account] = await wallet.request({method:'eth_accounts'});
    challenge = await request('/withdrawal-operator/session');
    if (account?.toLowerCase() !== challenge.admin.toLowerCase()) throw new Error('Выберите кошелёк администратора.');
    const hex = '0x' + Array.from(new TextEncoder().encode(challenge.message),byte => byte.toString(16).padStart(2,'0')).join('');
    const signature = await wallet.request({method:'personal_sign',params:[hex,account]});
    await request('/withdrawal-operator/session',{signature});
    await load();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    login.disabled = false;
  }
});

load().catch(() => {});
