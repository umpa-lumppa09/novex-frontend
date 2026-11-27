'use strict';

const auth = document.querySelector('[data-auth]');
const authForm = auth.querySelector('[data-auth-form]');
const authPassword = authForm.elements.password;
const confirmation = authForm.elements.confirmation;
const authQuery = new URLSearchParams(location.search);
const registering = authQuery.get('mode') === 'register';
const nextAction = authQuery.get('next');
if (['deposit','withdraw','basic'].includes(nextAction)) {
  auth.querySelectorAll('[data-auth-mode]').forEach(link => {
    const target = new URL(link.href);
    target.searchParams.set('next',nextAction);
    if (authQuery.get('return') === 'profile') target.searchParams.set('return','profile');
    link.href = target.href;
  });
}

if (registering) {
  document.title = 'Регистрация в NOVEX';
  auth.classList.add('auth-register');
  auth.querySelector('[data-auth-title]').textContent = document.title;
  auth.querySelector('[data-auth-intro]').textContent = 'Создайте аккаунт, чтобы управлять нодами, балансом и получать награды.';
  auth.querySelector('[data-auth-submit]').textContent = 'Создать аккаунт';
  const vk = auth.querySelector('[data-auth-vk]');
  vk.querySelector('[data-auth-divider]').textContent = 'или зарегистрируйтесь с помощью';
  confirmation.closest('.auth-field').after(vk);
  auth.querySelector('[data-auth-mode="login"]').removeAttribute('aria-current');
  auth.querySelector('[data-auth-mode="register"]').setAttribute('aria-current', 'page');
  auth.querySelectorAll('[data-auth-register]').forEach(element => { element.hidden = false; });
  for (const field of [confirmation, authForm.elements.consent]) {
    field.disabled = false;
    field.required = true;
  }
  authPassword.autocomplete = 'new-password';
  authPassword.minLength = 8;
}

auth.querySelectorAll('[data-auth-password]').forEach(button => button.addEventListener('click', () => {
  const field = button.previousElementSibling;
  const visible = field.type === 'password';
  field.type = visible ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(visible));
  const label = field === confirmation ? 'повтор пароля' : 'пароль';
  button.setAttribute('aria-label', (visible ? 'Скрыть ' : 'Показать ') + label);
}));

for (const field of [authPassword, confirmation]) {
  field.addEventListener('input', () => confirmation.setCustomValidity(''));
}

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (registering && authPassword.value !== confirmation.value) {
    confirmation.setCustomValidity('Пароли не совпадают.');
    confirmation.reportValidity();
    return;
  }
  const submit = auth.querySelector('[data-auth-submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    await initialAccountBalance;
    await paymentRequest(registering ? '/auth/register' : '/auth/login', {
      email:authForm.elements.email.value,
      password:authPassword.value,
      consent:registering && authForm.elements.consent.checked
    });
    const returnToProfile = authQuery.get('return') === 'profile';
    location.replace(['deposit','withdraw'].includes(nextAction)
      ? fundsAccountGate(nextAction,returnToProfile)
      : nextAction === 'basic' ? '/screens/22.html' : '/screens/35.html');
  } catch (error) {
    showNotice(document.title, error.message || 'Сервис входа временно недоступен.');
  } finally {
    submit.disabled = false;
  }
});

auth.querySelectorAll('[data-auth-message]').forEach(button => button.addEventListener('click', () => {
  showNotice(document.title, button.dataset.authMessage);
}));

const vkButton = auth.querySelector('.auth-vk');
vkButton.addEventListener('click', async () => {
  vkButton.disabled = true;
  try {
    await initialAccountBalance;
    const {url} = await paymentRequest('/auth/vk/start',{
      next:nextAction,returnToProfile:authQuery.get('return')==='profile'
    });
    location.assign(url);
  } catch (error) {
    showNotice('Вход через VK ID',error.message);
    vkButton.disabled = false;
  }
});
if (authQuery.get('vk')==='error') showNotice('Вход через VK ID','Не удалось войти. Попробуйте ещё раз.');
