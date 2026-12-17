'use strict';

const id = new URLSearchParams(location.search).get('id');
const form = document.querySelector('#card-access');
const feedback = document.querySelector('#feedback');
const details = document.querySelector('#card-details');
const number = document.querySelector('#number');
const code = form.elements.code;
let hideTimer;

function hide() {
  clearTimeout(hideTimer);
  number.textContent = '';
  details.hidden = true;
  feedback.textContent = 'Для повторного просмотра запросите новый код в Telegram.';
}

document.querySelector('#hide').addEventListener('click',hide);
window.addEventListener('pagehide',hide);
document.addEventListener('visibilitychange',() => {
  if (document.hidden && !details.hidden) hide();
});

if (!/^[a-f0-9-]{36}$/i.test(id ?? '')) {
  form.hidden = true;
  feedback.textContent = 'Откройте ссылку из сообщения о заявке в Telegram.';
} else {
  document.querySelector('#request-id').textContent = 'Заявка № '+id;
}

form.addEventListener('submit',async event => {
  event.preventDefault();
  const submit = form.querySelector('button');
  submit.disabled = true;
  feedback.textContent = '';
  try {
    const response = await fetch('/payments-api/withdrawal-card/reveal',{
      method:'POST',headers:{'Content-Type':'application/json'},
      cache:'no-store',body:JSON.stringify({id,code:code.value.trim()})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    form.hidden = true;
    if (document.hidden) return hide();
    number.textContent = data.recipient;
    details.hidden = false;
    hideTimer = setTimeout(hide,30000);
  } catch (error) {
    feedback.textContent = error.message || 'Не удалось открыть реквизиты.';
  } finally {
    code.value = '';
    submit.disabled = false;
  }
});
