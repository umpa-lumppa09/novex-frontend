'use strict';

const screen = Number(document.body.dataset.screen);
const notice = document.querySelector('#notice');

function showNotice(title, message) {
  if (!notice) return window.alert(title + "\n" + message);
  notice.querySelector('h2').textContent = title;
  notice.querySelector('p').textContent = message;
  notice.showModal();
}

let accountBalance;
let balanceRequest = 0;
let appliedBalanceRequest = 0;
function onAccountBalance(render) {
  if (accountBalance) render(accountBalance);
  document.addEventListener('novex:balance', event => render(event.detail));
}

async function refreshAccountBalance() {
  if (document.hidden) return;
  const request = ++balanceRequest;
  try {
    const started = performance.now();
    const response = await fetch('/payments-api/balance', { cache:'no-store' });
    const responseTime = Math.round(performance.now() - started);
    if (!response.ok) return;
    const data = await response.json();
    if (typeof data.amount !== 'string' || !/^\d+(?:\.\d+)?$/.test(data.amount)) return;
    if (request < appliedBalanceRequest) return;
    appliedBalanceRequest = request;
    accountBalance = {...data, responseTime, usdt:Number(data.amount)};
    document.dispatchEvent(new CustomEvent('novex:balance', {detail:accountBalance}));
  } catch {}
}

let marketPrices;
async function loadMarketPrices() {
  try {
    const response = await fetch('/payments-api/exchange/prices', {cache:'no-store'});
    const prices = response.ok ? await response.json() : null;
    marketPrices = prices && ['USDT','ETH','SOL'].every(token => Number(prices[token]) > 0) ? prices : null;
  } catch {
    marketPrices = null;
  }
  document.dispatchEvent(new Event('novex:prices'));
}
const amountFormat = new Intl.NumberFormat('en-US', {
  useGrouping:false, minimumFractionDigits:2, maximumFractionDigits:2, roundingMode:'trunc'
});
const tokenAmount = amount => amountFormat.format(amount);
const defaultProfileAvatar = '/assets/novex-profile-avatar.webp';
const legacyProfileKey = 'novex-profile-identity';
const profileStorageKey = () => accountBalance?.profileId ? legacyProfileKey + ':' + accountBalance.profileId : legacyProfileKey;

function readProfileIdentity() {
  const defaultProfile = {nickname:accountBalance?.profileNickname || 'Пользователь NOVEX', avatar:defaultProfileAvatar};
  try {
    const key = profileStorageKey();
    // Keep the profile already configured in this browser on the first account that signs in.
    if (key !== legacyProfileKey && !localStorage.getItem(legacyProfileKey + ':migrated')) {
      const previous = localStorage.getItem(legacyProfileKey);
      if (previous && !localStorage.getItem(key)) localStorage.setItem(key,previous);
      localStorage.setItem(legacyProfileKey + ':migrated','1');
    }
    const identity = JSON.parse(localStorage.getItem(key) || '{}');
    return {
      nickname: accountBalance?.profileNicknameSaved ? defaultProfile.nickname : typeof identity?.nickname === 'string' && identity.nickname.trim() ? identity.nickname : defaultProfile.nickname,
      avatar: typeof identity?.avatar === 'string' && identity.avatar.startsWith('data:image/jpeg;base64,') ? identity.avatar : defaultProfile.avatar
    };
  } catch { return defaultProfile; }
}

const nicknameMigrations = new Set();
onAccountBalance(({profileId,profileNicknameSaved,profileNickname}) => {
  if (!profileId || profileNicknameSaved || nicknameMigrations.has(profileId)) return;
  const {nickname} = readProfileIdentity();
  if (nickname===profileNickname) return;
  nicknameMigrations.add(profileId);
  paymentRequest('/profile/nickname',{nickname,onlyIfMissing:true})
    .then(refreshAccountBalance)
    .catch(() => nicknameMigrations.delete(profileId));
});

const headerLogin = document.querySelector('.top .wallet[href="/screens/34.html"]');
if (headerLogin) {
  const icon = headerLogin.querySelector('.nx-icon');
  const label = headerLogin.querySelector('[data-wallet-label]');
  const avatar = document.createElement('img');
  avatar.className = 'header-profile-avatar';
  avatar.alt = '';
  avatar.hidden = true;
  headerLogin.prepend(avatar);

  function renderHeaderIdentity() {
    const signedIn = Boolean(accountBalance?.profileId);
    if (signedIn) {
      const identity = readProfileIdentity();
      if (avatar.getAttribute('src') !== identity.avatar) avatar.src = identity.avatar;
      label.textContent = identity.nickname;
      headerLogin.href = '/screens/35.html';
    } else {
      label.textContent = 'Войти';
      headerLogin.href = '/screens/34.html';
    }
    icon.hidden = signedIn;
    avatar.hidden = !signedIn;
    headerLogin.classList.toggle('wallet-profile',signedIn);
  }

  onAccountBalance(renderHeaderIdentity);
  document.addEventListener('novex:profile',renderHeaderIdentity);
  window.addEventListener('storage',event => {
    if (event.key === profileStorageKey()) renderHeaderIdentity();
  });
}
const profileBalanceCaption = document.querySelector('[data-profile-balance-details]');
let rublesPerUsdt;

async function refreshProfileRate() {
  try {
    const {rate} = await paymentRequest('/withdrawals/quote');
    rublesPerUsdt = Number(rate) > 0 ? Number(rate) : undefined;
  } catch {
    rublesPerUsdt = undefined;
  }
  renderBalances();
}

function renderBalances() {
  if (!accountBalance) return;
  const {usdt} = accountBalance;
  const balances = {ETH:0,SOL:0,...accountBalance.balances,USDT:usdt};
  const hasOtherTokens = Number(balances.ETH) || Number(balances.SOL);
  const totalUsd = marketPrices
    ? Object.entries(balances).reduce((sum,[token,amount]) => sum + Number(amount) * Number(marketPrices[token]),0)
    : hasOtherTokens ? null : usdt;
  const total = totalUsd === null ? '—' : tokenAmount(totalUsd) + '$';
  document.querySelectorAll('[data-account-value], [data-real-token], [data-profile-balance], .menu-amount').forEach(element => {
    const token = element.dataset.realToken;
    const value = token ? tokenAmount(balances[token] ?? 0)
      : element.dataset.accountValue === 'USDT' ? tokenAmount(usdt)
      : element.dataset.accountValue === 'USDT-label' ? tokenAmount(usdt) + ' USDT' : total;
    element.dataset.visibleBalance = value;
    const toggle = element.closest('.menu-balance, .profile-welcome')?.querySelector('[aria-pressed][aria-label$="баланс"]');
    if (toggle?.getAttribute('aria-pressed') !== 'true') element.textContent = value;
  });
  if (profileBalanceCaption) {
    const equivalentUsdt = hasOtherTokens && marketPrices ? totalUsd / Number(marketPrices.USDT) : usdt;
    const totalRub = totalUsd === 0 ? 0 : totalUsd !== null && rublesPerUsdt ? equivalentUsdt * rublesPerUsdt : null;
    profileBalanceCaption.textContent = totalRub === null ? '≈ — ₽' : '≈ ' + tokenAmount(totalRub) + ' ₽';
  }
  const depositNotice = document.querySelector('[data-deposit-balance]');
  if (depositNotice && new URLSearchParams(location.search).get('deposit') === 'credited') {
    depositNotice.textContent = 'Пополнение зачислено';
    depositNotice.hidden = false;
  }
}
onAccountBalance(renderBalances);
if (profileBalanceCaption) {
  refreshProfileRate();
  document.addEventListener('visibilitychange',() => { if (!document.hidden) refreshProfileRate(); });
  setInterval(() => { if (!document.hidden) refreshProfileRate(); },60000);
}
document.addEventListener('novex:prices', renderBalances);
if (document.querySelector('[data-account-value], [data-profile-balance], .menu-amount, [data-swap-input]')) {
  loadMarketPrices();
  setInterval(() => { if (!document.hidden) loadMarketPrices(); }, 60000);
}
const initialAccountBalance = refreshAccountBalance();
function fundsAccountGate(action, fromProfile = false) {
  const query = new URLSearchParams({action});
  if (fromProfile) query.set('return','profile');
  return '/screens/16.html?' + query;
}

const fundsGate = document.querySelector('[data-funds-account]');
if (fundsGate) {
  const query = new URLSearchParams(location.search);
  const deposit = query.get('action') === 'deposit';
  const fromProfile = query.get('return') === 'profile';
  const action = deposit ? 'deposit' : 'withdraw';
  const returnPage = fromProfile ? '35' : '22';
  const destination = deposit ? '15' : '03';
  const verb = deposit ? 'пополнить баланс' : 'вывести средства';
  fundsGate.querySelector('h2').textContent = 'Чтобы ' + verb;
  fundsGate.querySelector('[data-funds-account-lead]').textContent = 'Войдите в аккаунт, чтобы ' + verb + '.';
  fundsGate.querySelector('.funds-close').href = '/screens/' + returnPage + '.html';
  const proceed = fundsGate.querySelector('[data-funds-account-action]');
  const login = fundsGate.querySelector('[data-funds-account-login]');
  const identity = fundsGate.querySelector('[data-funds-account-identity]');
  if (!deposit) {
    fundsGate.hidden = true;
    initialAccountBalance.then(() => { if (!accountBalance) fundsGate.hidden = false; });
  }
  login.href = '/screens/34.html?next=' + action + (fromProfile ? '&return=profile' : '');
  proceed.href = fromProfile ? '/screens/35.html?funds=' + action : '/screens/' + destination + '.html';
  onAccountBalance(({profileId}) => {
    const signedIn = Boolean(profileId);
    if (signedIn && !deposit) {
      location.replace(proceed.href);
      return;
    }
    fundsGate.hidden = false;
    fundsGate.querySelector('.funds-step').classList.toggle('is-done',signedIn);
    fundsGate.querySelector('[data-funds-account-lead]').hidden = signedIn;
    fundsGate.querySelector('[data-funds-account-status]').textContent = signedIn ? 'Аккаунт подтверждён' : 'Войти в аккаунт';
    fundsGate.querySelector('[data-funds-account-copy]').textContent = signedIn
      ? 'Вы вошли в свой аккаунт.'
      : 'Создайте аккаунт или войдите, чтобы сохранить прогресс и управлять средствами.';
    login.hidden = signedIn;
    proceed.hidden = !signedIn;
    identity.hidden = !signedIn;
    if (signedIn) {
      const profile = readProfileIdentity();
      const avatar = identity.querySelector('img');
      if (avatar.getAttribute('src') !== profile.avatar) avatar.src = profile.avatar;
      identity.querySelector('span').textContent = profile.nickname;
    }
  });
}

if ((screen === 15 || screen === 3) && !new URLSearchParams(location.search).has('checkout')) {
  initialAccountBalance.then(() => {
    if (accountBalance && !accountBalance.profileId) {
      location.replace(fundsAccountGate(screen === 15 ? 'deposit' : 'withdraw',new URLSearchParams(location.search).get('return') === 'profile'));
    }
  });
}

document.addEventListener('visibilitychange', refreshAccountBalance);
window.addEventListener('pageshow', event => {
  if (event.persisted) void refreshAccountBalance();
});
setInterval(refreshAccountBalance, 15000);

async function paymentRequest(path, body) {
  const response = await fetch('/payments-api' + path, body === undefined ? {cache:'no-store'} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Сервис временно недоступен.'),{code:data.code});
  return data;
}

{
  const activityInterval = 5000;
  let lastSent = 0;
  let pending = 0;
  const emailSource = new URLSearchParams(location.search).get('email_source');
  let emailVisitState = emailSource ? 'pending' : 'done';
  async function reportActivity() {
    lastSent = Date.now();
    await initialAccountBalance;
    if (document.hidden) return;
    const reportSource = emailVisitState === 'pending';
    if (reportSource) emailVisitState = 'sending';
    try {
      await paymentRequest('/presence',reportSource ? {emailSource} : {});
      if (reportSource) {
        emailVisitState = 'done';
        const url = new URL(location.href);
        url.searchParams.delete('email_source');
        history.replaceState(history.state,'',url);
      }
    } catch {
      if (reportSource && emailVisitState !== 'done') emailVisitState = 'pending';
    }
  }
  function markActivity() {
    if (document.hidden) return;
    clearTimeout(pending);
    const delay = activityInterval-(Date.now()-lastSent);
    if (delay<=0) void reportActivity();
    else pending = setTimeout(reportActivity,delay);
  }
  for (const event of ['pointerdown','keydown','scroll']) {
    document.addEventListener(event,markActivity,{capture:true,passive:true});
  }
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) clearTimeout(pending);
    else markActivity();
  });
  window.addEventListener('pageshow',markActivity);
  markActivity();
}

document.querySelector('.profile-logout')?.addEventListener('click', async event => {
  event.preventDefault();
  const link = event.currentTarget;
  if (link.getAttribute('aria-busy') === 'true') return;
  link.setAttribute('aria-busy','true');
  try {
    await paymentRequest('/auth/logout',{});
    location.replace(link.href);
  } catch (error) {
    showNotice('Выход из аккаунта',error.message || 'Попробуйте ещё раз.');
  } finally {
    link.removeAttribute('aria-busy');
  }
});

onAccountBalance(({basic}) => {
  if (!basic) return;
  document.querySelectorAll('[data-basic-available]').forEach(element => {
    element.textContent = basic.available;
  });
});

const basicReward = document.querySelector('.basic-node-actions');
if (basicReward) {
  const timer = basicReward.querySelector('[data-basic-reward-time]');
  const claim = basicReward.querySelector('.basic-reward-button');
  const actionLabel = claim.querySelector('[data-basic-action-label]');
  const badge = basicReward.closest('.basic-node').querySelector('.basic-node-heading .badge');
  const description = badge.previousElementSibling.querySelector('p');
  let busy = false;
  const timerPanel = timer.closest('.basic-node-timer');
  const farmingDuration = 12 * 60 * 60 * 1000;
  function updateReward() {
    const basic = accountBalance?.basic;
    const remaining = basic?.deadline
      ? Math.max(0, Math.min(farmingDuration, basic.deadline - (basic.pausedAt ?? Date.now())))
      : farmingDuration;
    basicReward.style.setProperty('--basic-reward-progress', String(basic?.claimed ? 1 : 1 - remaining / farmingDuration));
    const seconds = Math.ceil(remaining / 1000);
    const finished = Boolean(basic?.deadline) && !basic.pausedAt && !remaining;
    badge.textContent = basic?.pausedAt ? 'Приостановлена' : finished ? 'Завершена' : basic?.deadline ? 'Активна' : 'Доступна';
    badge.classList.toggle('basic-node-completed', finished);
    description.textContent = 'Базовая AI-нода для участия в сети NOVEX.';
    timer.textContent = basic?.claimed ? 'Награда получена' :
      [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, '0')).join(':');
    actionLabel.textContent = basic?.deadline ? 'Забрать награду' : 'Запустить бесплатно';
    timerPanel.hidden = !basic?.deadline;
    basicReward.classList.toggle('basic-node-idle', timerPanel.hidden);
    claim.hidden = Boolean(basic?.claimed);
    basicReward.classList.toggle('basic-node-claimed', claim.hidden);
    claim.disabled = busy || !basic || (basic.deadline ? !finished : !basic.available);
  }
  onAccountBalance(updateReward);
  updateReward();
  setInterval(updateReward,1000);
  claim.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    updateReward();
    try {
      if (!accountBalance.basic.deadline) {
        await paymentRequest('/basic/activate', {});
      } else {
        if (!accountBalance.profileId && accountBalance.basic.requiresAccount) {
          location.assign('/screens/34.html?next=basic');
          return;
        }
        const basic = await paymentRequest('/basic/claim', {});
        accountBalance = {...accountBalance,basic};
        updateReward();
      }
      await refreshAccountBalance();
    } catch (error) {
      showNotice('AI НОДА · Basic',error.message || 'Попробуйте ещё раз.');
    } finally {
      busy = false;
      updateReward();
    }
  });
  const previewCode = new URLSearchParams(location.hash.slice(1)).get('basic-preview');
  if (previewCode) {
    history.replaceState(history.state,'',location.pathname + location.search);
    busy = true;
    updateReward();
    initialAccountBalance.then(async () => {
      try {
        await paymentRequest('/basic/preview',{code:previewCode});
        await refreshAccountBalance();
      } catch (error) {
        showNotice('AI НОДА · Basic',error.message || 'Ссылка для проверки недоступна.');
      } finally {
        busy = false;
        updateReward();
      }
    });
  }

}

document.querySelectorAll('[data-amount]').forEach(button => {
  button.addEventListener('click', () => {
    const input = button.parentElement.previousElementSibling.querySelector('input');
    const balance = accountBalance?.usdt ?? 0;
    input.value = tokenAmount(balance * Number(button.dataset.amount) / 100);
    input.dispatchEvent(new Event('input'));
  });
});

const paidNodePlans = {
  "Relay Node S1": {
    "version": "v1.1.5",
    "cost": "17",
    "period": "18 часов",
    "region": "EU / Франкфурт",
    "ram": "8 GB",
    "cpu": "4 vCPU",
    "traffic": "10 ТБ/мес"
  },
  "Relay Node S2": {
    "version": "v1.2.4",
    "cost": "36.8",
    "period": "24 часа",
    "region": "EU / США",
    "ram": "16 GB",
    "cpu": "8 vCPU",
    "traffic": "25 ТБ/мес"
  },
  "Relay Node S3": {
    "version": "v1.3.11",
    "cost": "72.7",
    "period": "28 часов",
    "region": "EU / США",
    "ram": "32 GB",
    "cpu": "16 vCPU",
    "traffic": "50 ТБ/мес"
  },
  "Relay Node S4": {
    "version": "v1.3.8",
    "cost": "145",
    "period": "36 часов",
    "region": "EU / Роттердам",
    "ram": "32 GB",
    "cpu": "20 vCPU",
    "traffic": "75 ТБ/мес"
  },
  "Compute Node C1": {
    "version": "v2.3.5",
    "cost": "280",
    "period": "24 часа",
    "region": "EU / Берлин",
    "ram": "64 GB",
    "cpu": "16 vCPU",
    "traffic": "30 ТБ/мес"
  },
  "Compute Node C2": {
    "version": "v2.4.4",
    "cost": "569",
    "period": "32 часа",
    "region": "EU / Франкфурт",
    "ram": "64 GB",
    "cpu": "24 vCPU",
    "traffic": "50 ТБ/мес"
  },
  "Compute Node C3": {
    "version": "v2.7.9",
    "cost": "1150",
    "period": "48 часов",
    "region": "EU / США",
    "ram": "128 GB",
    "cpu": "32 vCPU",
    "traffic": "60 ТБ/мес"
  },
  "Validator Node V1": {
    "version": "v3.6.14",
    "cost": "1875",
    "period": "48 часов",
    "region": "EU / США",
    "ram": "128 GB",
    "cpu": "64 vCPU",
    "traffic": "80 ТБ/мес"
  },
  "Validator Node V2": {
    "version": "v3.9.2",
    "cost": "3400",
    "period": "72 часа",
    "region": "EU / Барселона",
    "ram": "512 GB",
    "cpu": "128 vCPU",
    "traffic": "100 ТБ/мес"
  },
  "Validator Node V3": {
    "version": "v4.0.1",
    "cost": "7999",
    "period": "96 часов",
    "region": "EU / США",
    "ram": "1 ТБ",
    "cpu": "128 vCPU",
    "traffic": "100 ТБ/мес"
  }
};

if (document.querySelector('.node-tabs')) {
  onAccountBalance(({paidNodes = []}) => {
    const owned = new Set(paidNodes.filter(node => node.status !== 'pending').map(node => node.name));
    const family = {Relay:0,Compute:0,Validator:0};
    for (const name of Object.keys(paidNodePlans)) {
      if (!owned.has(name)) family[name.split(' ')[0]]++;
    }
    document.querySelectorAll('.node-tabs a').forEach(tab => {
      const type = tab.querySelector('b').textContent.split(' ')[0];
      tab.querySelector('em').textContent = family[type];
    });
    document.querySelectorAll('.node-product').forEach(card => {
      card.hidden = owned.has(card.querySelector('h3').textContent.trim().replace(' Nodes ',' Node '));
    });
  });
}

const deploy = document.querySelector('[data-deploy]');
if (deploy) {
  const options = new URLSearchParams(location.search);
  const name = options.get('node');
  const valid = Object.hasOwn(paidNodePlans,name);
  const plan = paidNodePlans[valid ? name : 'Compute Node C1'];
  const base = Number(plan.cost);
  document.querySelector('[data-node-version]').textContent = plan.version;
  document.querySelectorAll('[data-base-cost]').forEach(element => {
    element.textContent = plan.cost;
  });
  const periods = deploy.elements.period;
  const selectedPeriod = periods[0];
  selectedPeriod.value = plan.period;
  selectedPeriod.parentElement.querySelector('b').textContent = plan.period;
  selectedPeriod.parentElement.querySelector('small').remove();
  selectedPeriod.checked = true;
  [...periods].slice(1).forEach(option => option.closest('label').remove());
  for (const field of ['configuration', 'region']) {
    const previous = options.get(field);
    const choices = deploy.elements[field];
    if ([...choices].some(choice => choice.value === previous)) choices.value = previous;
  }
  if (valid) {
    if (deploy.elements.node) deploy.elements.node.value = name;
    document.querySelectorAll('[data-node]').forEach(element => {
      element.textContent = name.replace(' Node ',' Nodes ');
    });
  }
  function updateConfiguration() {
    const data = new FormData(deploy);
    deploy.querySelectorAll('[data-summary]').forEach(element => {
      element.textContent = data.get(element.dataset.summary);
    });
    const level = [...deploy.elements.configuration].findIndex(option => option.checked);
    const cost = Math.round(base * 100) * (level + 1) / 100;
    deploy.querySelector('[data-cost]').textContent = cost;
    const affordable = accountBalance && accountBalance.usdt >= cost;
    submit.disabled = !affordable;
    insufficient.hidden = Boolean(affordable) || !accountBalance;
    insufficient.querySelector('a').href = '/screens/08.html?' + new URLSearchParams(data);
    return cost;
  }
  const submit = deploy.querySelector('button.btn.primary');
  const insufficient = deploy.querySelector('[data-deploy-insufficient]');
  deploy.addEventListener('change', updateConfiguration);
  deploy.addEventListener('submit', event => {
    if (!accountBalance || accountBalance.usdt < updateConfiguration()) event.preventDefault();
  });
  onAccountBalance(updateConfiguration);
  updateConfiguration();
  if (screen === 19 && options.get('direct') === '1') {
    document.querySelector('.heading p')?.setAttribute('hidden', '');
    document.querySelector('[data-base-cost]')?.closest('section')?.setAttribute('hidden', '');
    deploy.querySelectorAll('fieldset').forEach(fieldset => {
      const panel = fieldset.closest('section');
      if (panel) panel.hidden = true;
    });
    deploy.querySelector('.check')?.closest('label')?.setAttribute('hidden', '');
    deploy.querySelector('button[type="submit"], button.btn.primary')?.setAttribute('hidden', '');
    const catalog = name?.startsWith('Validator ') ? '18' : '17';
    document.querySelector('.top .back').href = '/screens/' + catalog + '.html';
  }
}

const chat = document.querySelector('.chat-form');
if (chat) {
  const input = chat.querySelector('input[type="text"]');
  const fileInput = chat.querySelector('input[type="file"]');
  const fileName = document.querySelector('.node-support-file');
  const log = document.querySelector('.chat');
  const messages = document.querySelector('.node-support-messages');
  const submit = chat.querySelector('button[type="submit"], button:not([type])');
  const timeFormat = new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
  const dateFormat = new Intl.DateTimeFormat('ru-RU',{dateStyle:'long'});
  const seen = new Set();
  let firstDate;
  let lastDay;
  let conversationOwner;

  function addDate(timestamp) {
    const date = document.createElement('time');
    date.className = 'node-support-date';
    date.textContent = dateFormat.format(timestamp);
    lastDay = date.textContent;
    log.append(date);
    return date;
  }

  function supportBubble() {
    const wrapper = document.createElement('div');
    wrapper.className = 'node-support-message';
    const avatar = document.createElement('span');
    avatar.className = 'node-support-avatar';
    avatar.setAttribute('aria-hidden','true');
    const icon = document.createElement('span');
    icon.className = 'nx-icon nx-support';
    avatar.append(icon);
    const content = document.createElement('div');
    const name = document.createElement('small');
    name.textContent = 'Поддержка NOVEX';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    content.append(name,bubble);
    wrapper.append(avatar,content);
    log.append(wrapper);
    return bubble;
  }

  function resetSupport(owner) {
    conversationOwner = owner;
    seen.clear();
    log.replaceChildren();
    firstDate = addDate(Date.now());
    supportBubble().textContent = 'Здравствуйте! Напишите, пожалуйста, с чем нужна помощь?';
  }

  function render(rows) {
    if (!seen.size && rows.length) {
      firstDate.textContent = dateFormat.format(rows[0].created);
      lastDay = firstDate.textContent;
    }
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (dateFormat.format(row.created)!==lastDay) addDate(row.created);
      const bubble = row.sender==='operator' ? supportBubble() : document.createElement('div');
      if (row.sender==='user') {
        bubble.className = 'bubble mine';
        log.append(bubble);
      }
      bubble.append(document.createTextNode(row.body));
      if (row.mime) {
        const url = '/payments-api/support/media/'+encodeURIComponent(row.id);
        const media = document.createElement(row.mime.startsWith('image/') ? 'img' : 'a');
        if (media.tagName==='IMG') {
          media.src = url;
          media.alt = 'Вложение';
          media.loading = 'lazy';
        } else {
          media.href = url;
          media.textContent = 'Открыть вложение';
          media.target = '_blank';
          media.rel = 'noopener';
        }
        bubble.append(media);
      }
      const time = document.createElement('time');
      time.dateTime = new Date(row.created).toISOString();
      time.textContent = timeFormat.format(row.created);
      bubble.append(time);
      messages.scrollTop = messages.scrollHeight;
    }
  }
  async function loadSupport() {
    if (document.hidden) return;
    const owner = accountBalance?.profileId;
    if (owner!==conversationOwner) resetSupport(owner);
    const rows = await paymentRequest('/support/messages');
    if (owner===accountBalance?.profileId) render(rows);
  }
  resetSupport(accountBalance?.profileId);
  onAccountBalance(({profileId}) => { if (profileId!==conversationOwner) resetSupport(profileId); });
  initialAccountBalance.then(loadSupport).catch(() => { fileName.textContent = 'Не удалось загрузить сообщения.'; });
  setInterval(() => loadSupport().catch(() => {}),6000);
  fileInput.addEventListener('change', () => {
    fileName.textContent = fileInput.files[0]?.name ?? '';
  });
  chat.addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    const file = fileInput.files[0];
    if (submit.disabled || (!text && !file)) return;
    if (file?.size > 3*1024*1024) {
      fileName.textContent = 'Максимальный размер вложения — 3 МБ.';
      return;
    }
    submit.disabled = true;
    try {
      await initialAccountBalance;
      const payload = {text};
      if (file) {
        const data = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        payload.media = data.split(',')[1];
        payload.mime = file.type;
      }
      render(await paymentRequest('/support/messages',payload));
      chat.reset();
      fileName.textContent = '';
    } catch (error) {
      fileName.textContent = error.message || 'Не удалось отправить сообщение.';
    } finally {
      submit.disabled = false;
    }
  });
}

function readSwaps() {
  return accountBalance?.swaps ?? [];
}

function swapDateLabel(swap) {
  if (swap.dateLabel) return swap.dateLabel;
  if (!swap.date) return '';
  const date = new Date(swap.date);
  if (!Number.isFinite(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const day = date.toDateString() === today.toDateString() ? 'Сегодня'
    : date.toDateString() === yesterday.toDateString() ? 'Вчера'
    : new Intl.DateTimeFormat('ru-RU', { day:'numeric', month:'short' }).format(date);
  return day + ', ' + new Intl.DateTimeFormat('ru-RU', { hour:'2-digit', minute:'2-digit' }).format(date);
}

function swapPair(swap) {
  const pair = document.createElement('span');
  pair.className = 'swap-history-pair';
  const tokenClasses = { USDT:'usdt', ETH:'eth', SOL:'sol' };
  [swap.from, swap.to].forEach((value, index) => {
    if (index) {
      const arrow = document.createElement('span');
      arrow.className = 'swap-history-arrow';
      arrow.textContent = '→';
      pair.append(arrow);
    }
    const token = document.createElement('span');
    token.className = 'swap-history-token';
    const icon = document.createElement('span');
    icon.className = 'coin ' + tokenClasses[value.split(' ').at(-1)];
    icon.setAttribute('aria-hidden', 'true');
    const [amount, symbol] = value.split(' ');
    token.append(icon, tokenAmount(amount) + ' ' + symbol);
    pair.append(token);
  });
  return pair;
}

function renderSwapHistory(panel, deposits, withdrawals) {
  const list = document.createElement('ul');
  list.className = 'swap-history-list';
  for (const swap of readSwaps()) {
    const row = document.createElement('li');
    row.innerHTML = '<span class="swap-history-icon"><span class="nx-icon nx-swap" aria-hidden="true"></span></span><div><strong>Обмен</strong><small></small></div>';
    row.querySelector('small').textContent = swapDateLabel(swap);
    row.dataset.operationDate = swap.date || '';
    row.append(swapPair(swap));
    list.append(row);
  }
  if (deposits) {
    renderDeposits(list, deposits, true);
    renderWithdrawals(list,withdrawals,true);
    list.append(...[...list.children].sort((a,b) => b.dataset.operationDate.localeCompare(a.dataset.operationDate)));
  }
  if (list.children.length) {
    panel.replaceChildren(list);
  } else if (panel.id === 'history') {
    const empty = document.createElement('div');
    empty.className = 'defi-history-empty';
    empty.innerHTML = '<h2>История операций пуста</h2><p>Здесь будут отображаться<br>ваши транзакции.</p>';
    panel.replaceChildren(empty);
  } else {
    panel.textContent = 'История операций пока пуста.';
  }

}

const swapInput = document.querySelector('[data-swap-input]');
if (swapInput) {
  const swapOutput = document.querySelector('[data-swap-output]');
  const exchangeLink = document.querySelector('#exchange > a');
  const params = new URLSearchParams(location.search);
  const assets = {
    'USDT|BSC (BEP20)': {symbol:'₮', color:'usdt', balance:0},
    'ETH|ERC20': {symbol:'♦', color:'eth', balance:0},
    'SOL|SOL': {symbol:'≋', color:'sol', balance:0}
  };
  const defaultFrom = 'USDT|BSC (BEP20)';
  const defaultTo = 'SOL|SOL';
  const aliases = {'ETH|Ethereum':'ETH|ERC20','SOL|Solana':defaultTo};
  function selected(side, fallback) {
    const key = params.get(side);
    return Object.hasOwn(assets,key) ? key : aliases[key] ?? fallback;
  }
  const selection = {from:selected('from',defaultFrom),to:selected('to',defaultTo)};
  if (selection.from === selection.to) selection.to = selection.from === defaultTo ? 'ETH|ERC20' : defaultTo;
  const [fromToken] = selection.from.split('|');
  const [toToken] = selection.to.split('|');
  const fromAsset = assets[selection.from];
  const maxButton = document.querySelector('[data-max]');
  swapInput.setAttribute('aria-label', 'Отдаю ' + fromToken);
  const stored = params.get('amount');
  let initialized = false;
  let canSwap = false;
  let busy = false;
  let updateReview = () => {};
  let minimum = '0';
  swapInput.value = '0';
  swapInput.max = '0';
  const swapRate = document.querySelector('[data-swap-rate]');

  function route(page, overrides = {}) {
    const query = new URLSearchParams({ ...selection, amount: swapInput.value, ...overrides });
    return '/screens/' + page + '.html?' + query;
  }

  const tokenLinks = {
    from: document.querySelector('#exchange a[href*="/31.html"]'),
    to: document.querySelector('#exchange a[href*="/32.html"]')
  };
  Object.entries(tokenLinks).forEach(([side, link]) => {
    const [token, network] = selection[side].split('|');
    const asset = assets[selection[side]];
    const label = link.querySelector('span:nth-child(2)');
    const icon = link.querySelector('.coin');
    label.firstChild.textContent = token;
    label.querySelector('small').textContent = network;
    icon.textContent = asset.symbol;
    icon.className = 'coin ' + (asset.color ?? '');
  });

  const details = [...document.querySelectorAll('.line')].filter(line =>
    ['Комиссия', 'Минимум к получению', 'Маршрут'].includes(line.firstChild.textContent)
  );
  const fiat = (amount, token) => marketPrices ? '≈ ' + tokenAmount(amount * marketPrices[token]) + ' $' : '—';
  function updateSwap() {
    const amount = swapInput.valueAsNumber || 0;
    const rate = marketPrices ? marketPrices[fromToken] / marketPrices[toToken] : 0;
    const result = amount * rate * 0.997;
    minimum = (Math.floor(result * 0.995 * 1e8) / 1e8).toFixed(8);
    canSwap = Boolean(rate && amount > 0 && swapInput.checkValidity() && /^\d{1,12}(?:\.\d{1,18})?$/.test(swapInput.value));
    swapOutput.value = rate ? tokenAmount(result) : '—';
    document.querySelector('[data-fiat="from"]').textContent = fiat(amount,fromToken);
    document.querySelector('[data-fiat="to"]').textContent = fiat(result,toToken);
    swapRate.textContent = rate ? '1 ' + fromToken + ' ≈ ' + Number(rate.toPrecision(6)) + ' ' + toToken : 'Курс недоступен';
    const reviewRate = document.querySelector('[data-review-rate]');
    if (reviewRate) reviewRate.textContent = swapRate.textContent;
    if (canSwap) exchangeLink.href = route(33);
    else exchangeLink.removeAttribute('href');
    exchangeLink.setAttribute('aria-disabled',String(!canSwap));
    tokenLinks.from.href = route(31);
    tokenLinks.to.href = route(32);
    const values = {
      'Комиссия': '≈ ' + tokenAmount(amount * 0.003) + ' ' + fromToken + ' (0.3%)',
      'Минимум к получению': tokenAmount(minimum) + ' ' + toToken,
      'Маршрут': fromToken + ' › ' + toToken
    };
    details.forEach(line => {
      const label = line.firstChild.textContent;
      const value = line.lastChild;
      value.textContent = values[label];
      if (label !== 'Маршрут') return;
      value.classList.add('defi-route');
      value.setAttribute('aria-label', values[label]);
      value.replaceChildren();
      const routeColors = [fromAsset.color, assets[selection.to].color];
      if (selection.from.includes('BSC')) routeColors.splice(1, 0, 'bnb');
      routeColors.forEach((color, index) => {
        if (index) value.append('›');
        const icon = document.createElement('span');
        icon.className = 'coin ' + (color ?? '');
        icon.setAttribute('aria-hidden', 'true');
        value.append(icon);
      });
    });
  }
  function pickerRoute(side, key) {
    const other = side === 'from' ? 'to' : 'from';
    return route(30, selection[other] === key ? {[side]:key,[other]:selection[side]} : {[side]:key});
  }
  function updatePicker() {
    document.querySelectorAll('[data-token] a').forEach(link => {
      const token = link.querySelector('b').textContent;
      const key = token + '|' + link.querySelector('small').textContent;
      const side = screen === 31 ? 'from' : 'to';
      link.href = pickerRoute(side,key);
      link.closest('li').classList.toggle('is-selected', key === selection[side]);
      const balance = assets[key].balance;
      const price = document.createElement('small');
      price.className = 'token-fiat';
      price.textContent = fiat(balance,token);
      link.lastElementChild.replaceChildren(tokenAmount(balance) + ' ' + token,price);
    });
    const close = document.querySelector('.sheet .close');
    if (close) close.href = route(30);
    const reverse = document.querySelector('[data-swap-reverse]');
    if (reverse) reverse.href = route(30,{from:selection.to,to:selection.from,amount:'0'});
  }
  onAccountBalance(({usdt,balances}) => {
    for (const [key,asset] of Object.entries(assets)) {
      const token = key.split('|')[0];
      asset.balance = balances?.[token] ?? (token === 'USDT' ? String(usdt) : '0');
    }
    maxButton.previousSibling.textContent = 'Баланс: ' + tokenAmount(fromAsset.balance) + ' ' + fromToken + ' ';
    maxButton.disabled = !(Number(fromAsset.balance) > 0);
    swapInput.max = fromAsset.balance;
    if (!initialized) {
      swapInput.value = stored && Number(stored) <= Number(fromAsset.balance) ? stored : '0';
      initialized = true;
    }
    redraw();
  });
  function redraw() {
    updateSwap();
    updatePicker();
    updateReview();
  }
  document.addEventListener('novex:prices', redraw);
  swapInput.addEventListener('input', redraw);
  maxButton.addEventListener('click', () => {
    swapInput.value = swapInput.max;
    redraw();
  });
  updateSwap();

  if (screen >= 30 && screen <= 32) {
    const dashboard = document.querySelector('.defi-content');
    const exchangePanel = dashboard.querySelector('#exchange');
    const historyPanel = dashboard.querySelector('#history');
    onAccountBalance(() => { if (!historyPanel.hidden) renderSwapHistory(historyPanel); });
    const buttons = [...dashboard.querySelectorAll('.defi-tabs button')];
    buttons.forEach(button => {
      button.addEventListener('click', () => {
        const isExchange = button.dataset.view === 'exchange';
        exchangePanel.hidden = !isExchange;
        historyPanel.hidden = isExchange;
        buttons.forEach(tab => {
          const active = tab === button;
          tab.classList.toggle('active', active);
          tab.setAttribute('aria-pressed', String(active));
        });
        if (!isExchange) {
          renderSwapHistory(historyPanel);
        }
      });
    });
  }

  const submitExchange = document.querySelector('[data-exchange]');
  if (submitExchange) {
    const reviewInput = document.querySelector('[data-review-input]');
    const reviewOutput = document.querySelector('[data-review-output]');
    updateReview = () => {
      for (const [element, side, value] of [
        [reviewInput, 'from', swapInput.value], [reviewOutput, 'to', swapOutput.value]
      ]) {
        const asset = assets[selection[side]];
        const icon = element.parentElement.querySelector('.coin');
        icon.className = 'coin ' + (asset.color ?? '');
        icon.textContent = asset.symbol;
        element.closest('.line').querySelector('[data-review-network]').textContent = selection[side].split('|')[1];
        element.textContent = value;
        element.nextSibling.textContent = ' ' + selection[side].split('|')[0];
      }
      submitExchange.disabled = busy || !canSwap;
    };
    updateReview();
    onAccountBalance(updateReview);
    const requestId = crypto.randomUUID();
    submitExchange.addEventListener('click', async () => {
      if (busy || !canSwap) return;
      busy = true;
      updateReview();
      let record;
      try {
        record = await paymentRequest('/exchange',{from:fromToken,to:toToken,amount:swapInput.value,minimum,requestId});
      } catch (error) {
        busy = false;
        await refreshAccountBalance();
        updateReview();
        showNotice('Обмен',error.message || 'Попробуйте ещё раз.');
        return;
      }
      const summary = [record.from,record.to].map(value => {
        const [amount, token] = value.split(' ');
        return tokenAmount(amount) + ' ' + token;
      }).join(' → ');
      refreshAccountBalance();
      const success = document.querySelector('.defi-success');
      const closeSuccess = success.querySelector('[data-success-close]');
      success.querySelector('#defi-success-amounts').textContent = summary;
      closeSuccess.href = route(30);
      submitExchange.closest('.overlay').remove();
      document.querySelector('.defi-exchange-card').hidden = true;
      exchangeLink.hidden = true;
      document.querySelector('.defi-tabs').inert = true;
      success.hidden = false;
      success.closest('main').inert = false;
      closeSuccess.focus({ preventScroll:true });
      const finish = () => location.replace(closeSuccess.href);
      closeSuccess.addEventListener('click', event => {
        event.preventDefault();
        finish();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') finish();
      });
    });
  }
}

document.querySelector('[data-token-search]')?.addEventListener('input', event => {
  const query = event.currentTarget.value.trim().toLowerCase();
  document.querySelectorAll('[data-token]').forEach(item => {
    item.hidden = !item.textContent.toLowerCase().replace(/[-‑–]/g,'').includes(query.replace(/[-‑–]/g,''));
  });
});

const profileBalanceToggle = document.querySelector('[data-profile-visibility]');
if (profileBalanceToggle) {
  const balance = document.querySelector('[data-profile-balance]');
  const caption = document.querySelector('[data-profile-balance-details]');

  profileBalanceToggle.addEventListener('click', () => {
    const hidden = profileBalanceToggle.getAttribute('aria-pressed') !== 'true';
    balance.textContent = hidden ? '••••••' : (balance.dataset.visibleBalance || '—');
    caption.style.visibility = hidden ? 'hidden' : '';
    profileBalanceToggle.setAttribute('aria-pressed', String(hidden));
    profileBalanceToggle.setAttribute('aria-label', hidden ? 'Показать баланс' : 'Скрыть баланс');
  });
}
function renderDeposits(list, deposits, fullHistory = false) {
  list.querySelectorAll('[data-profile-deposit]').forEach(row => row.remove());
  const rows = document.createDocumentFragment();
  for (const deposit of deposits ?? []) {
    const amount = Number(deposit.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const token = deposit.token ?? 'USDT';
    const row = document.createElement('li');
    row.dataset.profileDeposit = '';
    row.dataset.operationDate = deposit.creditedAt || '';
    row.innerHTML = '<span><span class="nx-icon nx-deposit" aria-hidden="true"></span></span><div><strong>Пополнение</strong><small></small></div><b class="profile-credit"><span class="swap-history-token"></span></b>';
    row.firstElementChild.className = fullHistory ? 'swap-history-icon' : 'profile-transaction-icon';
    row.querySelector('small').textContent = swapDateLabel({date:deposit.creditedAt});
    const value = row.querySelector('.swap-history-token');
    const icon = document.createElement('span');
    icon.className = 'coin ' + token.toLowerCase();
    icon.setAttribute('aria-hidden', 'true');
    value.append('+' + tokenAmount(amount) + ' ' + token, icon);
    rows.append(row);
  }
  list.prepend(rows);
}

function renderWithdrawals(list, withdrawals, fullHistory = false) {
  list.querySelectorAll('[data-profile-withdrawal]').forEach(row => row.remove());
  for (const withdrawal of [...(withdrawals ?? [])].reverse()) {
    const row = document.createElement('li');
    row.dataset.profileWithdrawal = '';
    row.dataset.operationDate = withdrawal.createdAt;
    row.innerHTML = '<span><span class="nx-icon nx-withdraw" aria-hidden="true"></span></span><div><strong>Вывод</strong><small></small></div><b class="swap-history-token"><span class="coin usdt" aria-hidden="true"></span></b>';
    row.firstElementChild.className = fullHistory ? 'swap-history-icon' : 'profile-transaction-icon';
    const label = {processing:'В обработке',paid:'Выполнен',rejected:'Отклонен'}[withdrawal.status];
    const status = document.createElement('span');
    status.textContent = label;
    status.className = 'withdrawal-status-' + withdrawal.status;
    row.querySelector('small').append(swapDateLabel({date:withdrawal.createdAt}) + ' · ',status);
    row.querySelector('b').prepend((withdrawal.status === 'rejected' ? '' : '−') + tokenAmount(withdrawal.amount) + ' USDT');
    list.prepend(row);
  }
}

const operations = document.querySelector('[data-profile-exchange]');
const recentOperations = document.querySelector('.profile-transaction-list');
const emptyRecentOperations = document.querySelector('.profile-history-empty');
if (operations) renderSwapHistory(operations, []);
onAccountBalance(({deposits,withdrawals}) => {
  if (operations) renderSwapHistory(operations, deposits ?? [],withdrawals);
  if (!recentOperations) return;
  recentOperations.querySelectorAll('[data-profile-recent-swap], [data-profile-swap]').forEach(element => element.closest('li').remove());
  for (const swap of readSwaps().slice(0,3)) {
    const row = document.createElement('li');
    row.dataset.profileSwap = '';
    row.dataset.operationDate = swap.date;
    row.innerHTML = '<span class="profile-transaction-icon"><span class="nx-icon nx-swap" aria-hidden="true"></span></span><div><strong>Обмен</strong><small></small></div>';
    row.querySelector('small').textContent = swapDateLabel(swap);
    row.append(swapPair(swap));
    recentOperations.append(row);
  }
  renderDeposits(recentOperations, deposits?.slice(0,3));
  renderWithdrawals(recentOperations,withdrawals?.slice(0,3));
  const actual = [...recentOperations.querySelectorAll('[data-operation-date]')];
  actual.sort((a,b) => b.dataset.operationDate.localeCompare(a.dataset.operationDate));
  recentOperations.prepend(...actual.slice(0,3));
  actual.slice(3).forEach(row => row.remove());
  recentOperations.hidden = actual.length === 0;
  if (emptyRecentOperations) emptyRecentOperations.hidden = actual.length !== 0;
});

function applyProfileMotion() {
  document.documentElement.toggleAttribute('data-profile-reduced-motion', localStorage.getItem('novex-profile-reduce-motion') === 'true');
}
applyProfileMotion();
document.querySelectorAll('[data-profile-setting]').forEach(input => {
  const key = 'novex-profile-' + input.dataset.profileSetting;
  const saved = localStorage.getItem(key);
  if (saved !== null) input.checked = saved === 'true';
  input.addEventListener('change', () => {
    localStorage.setItem(key, String(input.checked));
    if (input.dataset.profileSetting === 'reduce-motion') applyProfileMotion();
  });
});

const profileDetails = [
  ['История операций', 'Здесь отображается история операций.'],
  ['Безопасность', 'Профиль открыт в режиме просмотра.'],
  ['Уведомления', 'Новых уведомлений нет.'],
  ['Настройки приложения', 'Язык интерфейса — русский.'],
  ['Помощь', 'Откройте карточку ноды на обслуживании, чтобы посмотреть чат.']
];
document.querySelectorAll('[data-profile]').forEach(button => {
  button.addEventListener('click', () => showNotice(...profileDetails[button.dataset.profile]));
});

for (const sheet of document.querySelectorAll('.overlay > .sheet')) {
  const handle = sheet.querySelector('.handle');
  const close = sheet.querySelector('a:is(.close, .funds-close)');
  if (!handle || !close) continue;

  let hold;
  let closing = false;
  handle.addEventListener('pointerdown', event => {
    if (closing || hold || !event.isPrimary || event.button !== 0) return;
    hold = { id: event.pointerId, startY: event.clientY, distance: 0 };
    handle.setPointerCapture(event.pointerId);
    sheet.classList.add('is-dragging');
  });
  handle.addEventListener('pointermove', event => {
    if (event.pointerId !== hold?.id) return;
    hold.distance = Math.max(0, event.clientY - hold.startY);
    sheet.style.setProperty('--sheet-offset', hold.distance + 'px');
  });

  function release(event) {
    if (event.pointerId !== hold?.id) return;
    const minimum = Math.min(120, Math.max(64, sheet.offsetHeight * .22));
    const dismiss = event.type === 'pointerup' && hold.distance >= minimum;
    hold = undefined;
    sheet.classList.remove('is-dragging');
    if (!dismiss) {
      sheet.style.removeProperty('--sheet-offset');
      return;
    }

    closing = true;
    sheet.style.setProperty('--sheet-offset', sheet.offsetHeight + 'px');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => location.assign(close.href), reducedMotion ? 0 : 180);
  }

  handle.addEventListener('pointerup', release);
  handle.addEventListener('pointercancel', release);
  handle.addEventListener('lostpointercapture', release);
}


document.querySelector('[data-copy-profile]')?.addEventListener('click', async event => {
  const address = event.currentTarget.querySelector('span:nth-child(2)').textContent;
  try {
    await navigator.clipboard.writeText(address);
    showNotice('Адрес скопирован', address);
  } catch {
    showNotice('Адрес кошелька', address);
  }
});

const homeNodeTrack = document.querySelector('.home-node-track');
if (homeNodeTrack) {
  const dots = [...document.querySelectorAll('.home-node-dots button')];
  function syncHomeNodeDots() {
    const current = Math.round(homeNodeTrack.scrollLeft / homeNodeTrack.clientWidth);
    dots.forEach((dot, index) => dot.toggleAttribute('aria-current', index === current));
    dots[current]?.setAttribute('aria-current', 'true');
  }
  dots.forEach((dot, index) => dot.addEventListener('click', () => {
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    homeNodeTrack.scrollTo({ left: index * homeNodeTrack.clientWidth, behavior });
  }));
  homeNodeTrack.addEventListener('scroll', syncHomeNodeDots, { passive: true });
}

const homeOwnedNodes = document.querySelector('[data-home-owned-nodes]');
if (homeOwnedNodes) {
  const deployTile = homeOwnedNodes.querySelector('.home-node-add');
  const track = document.createElement('div');
  track.className = 'home-node-track';
  track.id = 'home-owned-node-track';
  track.tabIndex = 0;
  track.setAttribute('aria-label','Карточки моих нод');
  const dots = document.createElement('div');
  dots.className = 'home-node-dots';
  dots.setAttribute('aria-label','Страницы карусели');
  let signature = '';

  function syncPages() {
    const current = Math.round(track.scrollLeft / track.clientWidth);
    for (const [index,dot] of [...dots.children].entries()) {
      if (index === current) dot.setAttribute('aria-current','true');
      else dot.removeAttribute('aria-current');
    }
  }
  track.addEventListener('scroll',syncPages,{passive:true});

  function ownedNodeTile(node) {
    const card = document.createElement('article');
    card.className = 'home-node-card';
    card.innerHTML = '<div class="home-node-card-head"><img alt="" width="48" height="48"><div><h3></h3><span class="home-node-tag"></span></div></div><div class="home-node-specs"></div><a class="home-node-detail"></a>';
    const name = node.name.replace(' Node ',' Nodes ');
    const [family,,model] = node.name.split(' ');
    const plan = paidNodePlans[node.name];
    card.querySelector('img').src = plan
      ? '/assets/' + family.toLowerCase() + '-' + Math.min(3,Number(model.at(-1))) + '-spark.webp'
      : '/assets/ai-node-basic.webp';
    card.querySelector('h3').textContent = name;
    const badge = card.querySelector('.home-node-tag');
    badge.textContent = {active:'Активна',inactive:'Приостановлена',done:'Завершена'}[node.status];
    badge.classList.toggle('home-node-tag-active',node.status === 'active');
    badge.classList.toggle('home-node-tag-paused',node.status === 'inactive');
    const specs = plan ? [plan.cpu,plan.ram,plan.traffic] : ['4 TFLOPS','4 GB RAM','200 GB SSD'];
    card.querySelector('.home-node-specs').textContent = specs.join('\n');
    const link = card.querySelector('.home-node-detail');
    link.href = '/screens/24.html?instance=' + encodeURIComponent(node.id);
    link.setAttribute('aria-label','Подробнее о ' + name);
    return card;
  }

  onAccountBalance(({basic,paidNodes=[]}) => {
    const nodes = paidNodes.filter(node => node.status !== 'pending');
    if (basic?.deadline) nodes.unshift({
      id:'basic',name:'AI НОДА · Basic',
      status:basic.pausedAt ? 'inactive' : basic.deadline <= Date.now() ? 'done' : 'active'
    });
    const nextSignature = JSON.stringify(nodes.map(node => [node.id,node.status]));
    if (nextSignature === signature) return;
    signature = nextSignature;
    if (!nodes.length) {
      track.remove();
      dots.remove();
      homeOwnedNodes.append(deployTile);
      return;
    }

    const previousPage = track.clientWidth ? Math.round(track.scrollLeft / track.clientWidth) : 0;
    const tiles = [...nodes.map(ownedNodeTile),deployTile];
    track.replaceChildren();
    dots.replaceChildren();
    for (let index = 0; index < tiles.length; index += 2) {
      const pair = document.createElement('div');
      pair.className = 'home-node-pair';
      pair.append(...tiles.slice(index,index+2));
      track.append(pair);

      const page = index/2;
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-controls',track.id);
      dot.setAttribute('aria-label','Карточки нод, страница ' + (page+1));
      dot.addEventListener('click',() => {
        const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
        track.scrollTo({left:page*track.clientWidth,behavior});
      });
      dots.append(dot);
    }
    homeOwnedNodes.append(track,dots);
    track.scrollLeft = Math.min(previousPage,dots.children.length-1) * track.clientWidth;
    syncPages();
  });
}
