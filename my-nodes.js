'use strict';

const ownedStatus = {active:'Активна',inactive:'Приостановлена',done:'Завершена',pending:'Ожидает запуска'};
const paidDescriptions = new Map();
const rewardHour = 3600000;
setInterval(() => {
  document.querySelectorAll('[data-next-node-reward]').forEach(updateCardReward);
  document.querySelectorAll('[data-farming-start]').forEach(updateFarmingProgress);
  document.querySelectorAll('[data-node-deadline]').forEach(timer => {
    if (timer.dataset.nodeDeadline) timer.textContent = nodeCountdown(Number(timer.dataset.nodeDeadline));
  });
},1000);

function updateCardReward(timer) {
  const end = Number(timer.dataset.nextNodeReward);
  const duration = Number(timer.dataset.rewardInterval);
  const remaining = Math.max(0,end - Date.now());
  timer.textContent = nodeCountdown(end);
  timer.closest('.my-reward-timer').style.setProperty('--node-reward-progress',
    String(Math.max(0,1 - remaining/duration)));
}

function updateFarmingProgress(meter) {
  const start = Number(meter.dataset.farmingStart);
  const duration = Number(meter.dataset.farmingDuration);
  const elapsed = Math.max(0,Math.min(duration,Number(meter.dataset.farmingStop || Date.now()) - start));
  meter.style.width = elapsed / duration * 100 + '%';
  const seconds = Math.floor(elapsed/1000);
  const hours = Math.floor(seconds/3600);
  const minutes = Math.floor(seconds/60)%60;
  const uptime = meter.closest('.my-node-detail').querySelector('[data-owned-uptime]');
  uptime.textContent = (hours ? hours + ' ч ' : '') + minutes + ' мин ' + seconds%60 + ' сек';
}

function addUsdtIcon(element) {
  const coin = document.createElement('img');
  coin.src = '/assets/token-usdt.webp';
  coin.className = 'my-amount-token';
  coin.alt = '';
  element.prepend(coin);
}

function setCatalogDescription(name,element) {
  const family = name.split(' ')[0];
  const route = {Relay:'06',Compute:'17',Validator:'18'}[family];
  if (!paidDescriptions.has(family)) {
    paidDescriptions.set(family,fetch('/screens/' + route + '.html').then(async response => {
      if (!response.ok) throw new Error('Каталог недоступен');
      const page = new DOMParser().parseFromString(await response.text(),'text/html');
      return new Map([...page.querySelectorAll('.node-product-copy')].map(card => [
        card.querySelector('h3').textContent.trim(), card.querySelector('p').textContent.trim()
      ]));
    }).catch(() => {
      paidDescriptions.delete(family);
      return new Map();
    }));
  }
  paidDescriptions.get(family).then(descriptions => {
    element.textContent = descriptions.get(name.replace(' Node ',' Nodes ')) || '';
  });
}


{
  const page = document.querySelector('.my-nodes-page');
  const query = new URLSearchParams(location.search);
  const filters = [...page.querySelectorAll('[data-my-filter]')];
  const instance = query.get('instance');
  if (filters.length) {
    const templates = [...page.querySelectorAll('[data-my-node]')];
    const preview = query.get('preview') === 'cards';
    let cards = preview ? templates : [];
    const heading = page.querySelector('.my-heading h1');
    const empty = page.querySelector('[data-my-empty]');
    const matching = status => status === 'all' ? cards : cards.filter(card => card.dataset.status === status);
    const select = selected => {
      const visible = matching(selected.dataset.myFilter);
      filters.forEach(filter => filter.setAttribute('aria-pressed',String(filter === selected)));
      cards.forEach(card => { card.hidden = !visible.includes(card); });
      empty.hidden = visible.length > 0;
      empty.querySelector('h2').textContent = cards.length ? 'Нод с таким статусом пока нет' : 'У вас пока нет развернутых нод';
      empty.querySelector('p').hidden = cards.length > 0;
    };
    function updateCounts() {
      heading.textContent = 'Мои ноды (' + cards.length + ')';
      for (const filter of filters) {
        const title = filter.textContent.replace(/\s*\(\d+\)$/, '');
        filter.textContent = title + ' (' + matching(filter.dataset.myFilter).length + ')';
      }
      select(filters.find(filter => filter.getAttribute('aria-pressed') === 'true') || filters[0]);
    }
    for (const filter of filters) filter.addEventListener('click', () => select(filter));
    updateCounts();
    if (!preview) onAccountBalance(({basic,paidNodes=[]}) => {
      cards.forEach(card => card.remove());
      const owned = paidNodes.filter(node => node.status !== 'pending');
      if (basic?.deadline) owned.unshift({
        id:'basic',name:'AI НОДА · Basic',status:basic.pausedAt ? 'inactive' : basic.deadline <= Date.now() ? 'done' : 'active',
        hours:12,endAt:basic.deadline,pausedAt:basic.pausedAt,claimable:basic.claimed ? '0' : '5'
      });
      cards = owned.map(node => renderOwnedCard(node,templates[node.id === 'basic' ? 1 : 0]));
      empty.before(...cards);
      updateCounts();
    });
  }

  if (instance && page.matches('.my-node-detail')) renderOwnedDetail(page,instance);
  if (!instance) {
  const isFree = query.get('node') === 'free';
  let available = 0;
  const amounts = new Intl.NumberFormat('en-US', {useGrouping:false, maximumFractionDigits:2, roundingMode:'trunc'});
  const unit = value => amounts.format(value) + ' USDT';
  if (isFree) {
    const fields = {
      'yield-label':'Доходность', name:'AI НОДА · Basic', power:'4 TFLOPS', ram:'4 GB RAM', storage:'200 GB SSD',
      apr:'+25.4% APR', period:'12 часов', daily:'+1.2 USDT', 'daily-note':'≈ +1.2 USDT в день', earned:'12 USDT', total:'36 USDT',
    };
    for (const [key,value] of Object.entries(fields)) {
      page.querySelectorAll('[data-my-' + key + ']').forEach(el => { el.textContent = value; });
    }
    page.querySelectorAll('[data-my-paid-period]').forEach(element => { element.hidden = true; });
    const detailArt = page.querySelector('.my-detail-art');
    if (detailArt) detailArt.src = '/assets/ai-node-basic.webp';
    page.querySelectorAll('.my-summary-art').forEach(image => {
      image.src = image.hasAttribute('data-my-node-art') ? '/assets/ai-node-basic.webp' : '/assets/basic.webp';
    });
  }
  const nodeQuery = isFree ? '?node=free' : '';
  document.querySelectorAll('[data-my-keep-node]').forEach(link => { link.href += nodeQuery; });

  const fees = { TRC20:1, ERC20:5, SOL:0.1 };
  const speeds = { TRC20:'1–5 минут', ERC20:'3–10 минут', SOL:'1–3 минуты' };
  const icons = { TRC20:'token-usdt', ERC20:'token-eth', SOL:'token-sol' };
  const setText = (key,text) => page.querySelectorAll('[data-my-' + key + ']').forEach(el => { el.textContent = text; });
  const safeNetwork = value => Object.hasOwn(fees,value) ? value : 'TRC20';
  const safeAmount = value => Math.min(available, Math.max(0, Number(value) || 0));
  function displayReward(amount, network) {
    setText('amount',unit(amount));
    setText('fee',unit(fees[network]));
    setText('receive',unit(Math.max(0,amount-fees[network])));
    setText('network','USDT ('+network+')');
    setText('network-note','Комиссия ~'+fees[network]+' USDT · '+speeds[network]);
    const networkIcon = page.querySelector('.my-network-summary img');
    if (networkIcon) networkIcon.src='/assets/'+icons[network]+'.webp';
  }

  const withdraw = page.querySelector('[data-my-withdraw]');
  const confirm = page.querySelector('[data-my-confirm]');
  const requestedAmount = () => query.has('amount') ? safeAmount(query.get('amount')) : available;
  const network = safeNetwork(query.get('network'));
  if (withdraw) {
    const input = withdraw.elements.amount;
    const radios = withdraw.elements.network;
    const presets = [...withdraw.querySelectorAll('[data-my-percent]')];
    input.max = available;
    input.value = requestedAmount();
    radios.value = network;
    function update() {
      const value = safeAmount(input.value);
      presets.forEach(button => button.setAttribute('aria-pressed', String(value === Number((available * Number(button.dataset.myPercent) / 100).toFixed(2)))));
      input.setCustomValidity(value > fees[radios.value] ? '' : 'Сумма должна превышать комиссию сети.');
      displayReward(value, radios.value);
    }
    for (const button of presets) {
      button.addEventListener('click', () => {
        input.value = (available * Number(button.dataset.myPercent) / 100).toFixed(2);
        update();
      });
    }
    withdraw.addEventListener('input',update);
    if (isFree) {
      const node = document.createElement('input');
      node.type = 'hidden';
      node.name = 'node';
      node.value = 'free';
      withdraw.append(node);
    }
    update();
    onAccountBalance(({usdt}) => {
      const previous = available;
      available = usdt;
      input.max = available;
      input.value = previous ? safeAmount(input.value) : requestedAmount();
      update();
    });
  } else if (confirm) {
    const parameters = new URLSearchParams({amount:requestedAmount(),network});
    if (isFree) parameters.set('node','free');
    const edit = page.querySelector('[data-my-edit]');
    edit.href = '/screens/25.html?' + parameters;
    document.querySelector('.top .back').href = edit.href;
    confirm.addEventListener('submit', event => {
      event.preventDefault();
      location.assign('/screens/27.html?' + parameters);
    });
    onAccountBalance(({usdt}) => {
      available = usdt;
      parameters.set('amount', requestedAmount());
      edit.href = '/screens/25.html?' + parameters;
      document.querySelector('.top .back').href = edit.href;
      displayReward(requestedAmount(),network);
    });
  } else if (Number(document.body.dataset.screen) === 27) {
    onAccountBalance(({usdt}) => {
      available = usdt;
      displayReward(requestedAmount(),network);
    });
  }
}

{
  const detail = document.querySelector('.my-node-detail');
  if (detail) {
    if (new URLSearchParams(location.search).get('node') === 'free') {
      detail.querySelectorAll('[data-node-paid-estimate]').forEach(el => { el.hidden = true; });
    }

    function copyValue(event) {
      const copy = event.target.closest('[data-node-copy]');
      if (!copy) return;
      navigator.clipboard.writeText(copy.dataset.nodeCopy).then(
        () => { copy.setAttribute('aria-label', 'Скопировано'); },
        () => showNotice('Копирование', copy.dataset.nodeCopy)
      );
    }
    detail.addEventListener('click', copyValue);
    const history = document.querySelector('#my-reward-history');
    history.addEventListener('click', copyValue);
    function historyRow(entry, date, hash) {
      const [gift, time, amount, transaction] = [...entry.children].map(el => el.cloneNode(true));
      if (date) time.textContent = date;
      if (hash) {
        transaction.firstChild.textContent = hash + ' ';
        transaction.querySelector('[data-node-copy]').dataset.nodeCopy = hash;
      }
      const row = document.createElement('tr');
      row.insertCell().append(gift, time);
      row.insertCell().append(amount);
      row.insertCell().append(transaction);
      const status = row.insertCell();
      const missed = !date && entry.lastElementChild.classList.contains('my-offline');
      status.className = missed ? 'my-rewards-received my-offline' : 'my-rewards-received';
      status.textContent = missed ? 'Не получена' : 'Получено';
      return row;
    }
    detail.querySelector('.my-history-button').addEventListener('click', () => {
      const recent = [...detail.querySelectorAll('.my-reward-log')];
      const olderExamples = [
        ['03.10.2026', '0x1e73…9b2d'],
        ['02.10.2026', '0x5a91…c7e3'],
        ['01.10.2026', '0x7d44…e1b9'],
        ['30.09.2026', '0x6f88…4ac2'],
        ['29.09.2026', '0x3b51…8d7f'],
        ['28.09.2026', '0x9c20…e4a1'],
        ['27.09.2026', '0x4ad2…1f7c'],
        ['26.09.2026', '0x88e1…56b3'],
        ['25.09.2026', '0x19c4…b0e8'],
        ['24.09.2026', '0x7e52…3ac6'],
        ['23.09.2026', '0x31f9…8d25'],
      ];
      const rows = recent.map(entry => historyRow(entry));
      if (!detail.classList.contains('my-paused-detail')) rows.push(...olderExamples.map(([date, hash]) => historyRow(recent[0], date + ' 12:34', hash)));
      history.querySelector('.my-history-list').replaceChildren(...rows);
      history.showModal();
    });
  }
  }
}


function nodeCountdown(deadline) {
  const seconds = Math.max(0,Math.ceil((deadline-Date.now())/1000));
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function renderOwnedCard(node,template) {
  const card = template.cloneNode(true);
  card.removeAttribute('data-my-node');
  card.dataset.status = node.status === 'pending' ? 'inactive' : node.status;
  card.querySelector('h2').textContent = node.name.replace(' Node ',' Nodes ');
  card.querySelector('.my-active b').textContent = ownedStatus[node.status];
  card.querySelector('.my-active').classList.toggle('my-paused',['inactive','pending'].includes(node.status));
  const metrics = card.querySelector('.my-metrics');
  const values = metrics.querySelectorAll('b');
  if (node.hourly) {
    values[0].textContent = '+' + tokenAmount(node.hourly) + ' USDT';
    values[1].textContent = paidNodePlans[node.name]?.period || node.hours + ' ч';
    values[2].textContent = tokenAmount(node.cost).replace(/\.00$/,'') + ' USDT';
    const [family,,model] = node.name.split(' ');
    card.querySelector('.my-card-art').src = '/assets/' + family.toLowerCase() + '-' + Math.min(3,Number(model.at(-1))) + '-spark.webp';
    metrics.classList.replace('my-metrics','node-gross');
    for (const tile of metrics.children) tile.classList.replace('my-metric','node-datum');
    for (const value of [values[0],values[2]]) {
      addUsdtIcon(value);
      value.classList.add('node-usdt-value');
      value.querySelector('img').className = 'node-usdt-icon';
    }
    const plan = paidNodePlans[node.name];
    const description = card.querySelector('.my-card-description');
    description.textContent = '';
    if (plan) {
      setCatalogDescription(node.name,description);
      const specs = card.querySelectorAll('[data-my-power],[data-my-ram],[data-my-storage]');
      [plan.cpu,plan.ram,plan.traffic].forEach((value,index) => { specs[index].textContent = value; });
    }
  } else {
    metrics.hidden = true;
  }
  const timer = card.querySelector('.my-reward-timer b');
  const ring = timer.closest('.my-reward-timer');
  ring.classList.add('my-owned-reward-timer');
  if (node.status === 'active') {
    const next = node.startAt ? Math.min(node.endAt,node.startAt+(node.elapsed+1)*rewardHour) : node.endAt;
    timer.dataset.nextNodeReward = next;
    timer.dataset.rewardInterval = node.startAt ? rewardHour : node.hours*rewardHour;
    updateCardReward(timer);
  } else if (node.status === 'inactive') {
    ring.querySelector('small').textContent = 'Начисление наград';
    timer.textContent = 'На паузе';
    ring.querySelector('.my-reward-ring').classList.add('my-reward-ring-paused');
    const interval = node.startAt ? rewardHour : node.hours*rewardHour;
    const start = node.startAt ?? node.endAt-node.hours*rewardHour;
    const progress = Math.max(0,node.pausedAt-start)%interval/interval;
    ring.style.setProperty('--node-reward-progress',String(progress || 0));
  } else {
    ring.style.setProperty('--node-reward-progress',node.status === 'done' ? '1' : '0');
    timer.textContent = ownedStatus[node.status];
  }
  const link = card.querySelector('.my-card-footer a');
  link.href = '/screens/24.html?instance=' + encodeURIComponent(node.id);
  link.setAttribute('aria-label','Подробнее о ' + node.name);
  return card;
}

async function rewardReference(account,instance,time,hour) {
  const key = new TextEncoder().encode(JSON.stringify([account,instance,time,hour]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',key));
  return 'NVX-' + Array.from(digest.slice(0,8),byte => byte.toString(16).padStart(2,'0')).join('').toUpperCase();
}

function renderOwnedDetail(page,id) {
  const footer = document.querySelector('.my-fixed-withdraw');
  const action = footer.querySelector('a');
  let selected;
  let renderedRewards;
  let busy = false;
  const history = document.querySelector('#my-reward-history');
  const historyBody = history.querySelector('.my-history-list');
  const historyScroll = history.querySelector('.my-rewards-scroll');
  history.querySelector('#my-rewards-title').textContent = 'История транзакций';
  historyScroll.tabIndex = 0;
  historyScroll.setAttribute('role','region');
  historyScroll.setAttribute('aria-label','Все начисления');
  const historyCount = document.createElement('p');
  historyCount.className = 'my-rewards-count';
  historyScroll.before(historyCount);
  history.querySelector('th:nth-child(3)').textContent = 'Транзакция';
  const historyButton = page.querySelector('.my-history-button');
  const list = document.createElement('div');
  list.className = 'my-owned-rewards';
  const rewardRows = page.querySelectorAll('.my-reward-log');
  rewardRows[0].before(list);
  rewardRows.forEach(row => row.remove());
  const network = [...page.querySelectorAll('.my-network-lines .my-line > b')];
  const timer = page.querySelector('small[data-my-paid-period]');
  const meter = page.querySelector('.my-meter i');
  const regionExamples = {
    'Франкфурт':[52.4,24,'192.0.2.10'],
    'Роттердам':[51.1,23,'192.0.2.20'],
    'Берлин':[53.2,23,'192.0.2.30'],
    'Барселона':[50.9,30,'192.0.2.40'],
    'США':[23,30,'198.51.100.10']
  };
  const image = page.querySelector('.my-detail-art');
  const specs = page.querySelector('.my-detail-hero .my-specs');
  const description = page.querySelector('.my-detail-hero p');
  const claimable = page.querySelector('[data-my-earned]').parentElement.nextElementSibling;
  claimable.hidden = false;
  function sizeHistory() {
    if (!history.open || !historyBody.rows.length) return;
    const lastVisible = historyBody.rows[Math.min(6,historyBody.rows.length)-1];
    const bottom = lastVisible.getBoundingClientRect().bottom;
    historyScroll.style.maxHeight = Math.ceil(bottom-historyScroll.getBoundingClientRect().top+historyScroll.scrollTop) + 'px';
  }
  window.addEventListener('resize',sizeHistory);
  historyButton.addEventListener('click',() => {
    history.showModal();
    historyScroll.scrollTop = 0;
    sizeHistory();
  });
  page.hidden = true;
  let connection;
  let render;
  if (id === 'basic') {
    fetch('/api/connection',{cache:'no-store'}).then(response => response.ok ? response.json() : null)
      .then(data => {
        connection = data;
        if (accountBalance) render(accountBalance);
      }).catch(() => {});
  }
  const actionLabel = [...action.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  footer.hidden = true;
  action.href = '#';
  action.addEventListener('click',async event => {
    if (selected?.status === 'inactive') return;
    event.preventDefault();
    if (!selected || busy || Number(selected.claimable) <= 0) return;
    busy = true;
    try {
      await paymentRequest(id === 'basic' ? '/basic/claim' : '/nodes/claim',id === 'basic' ? {} : {id});
      await refreshAccountBalance();
    } catch (error) {
      showNotice('Не удалось получить награду',error.message);
    } finally { busy = false; }
  });
  render = ({basic,paidNodes=[],responseTime,profileId}) => {
    const basicElapsed = id === 'basic' && basic?.deadline
      ? Math.max(0,Math.min(12,Math.floor(((basic.pausedAt ?? Date.now())-(basic.deadline-12*rewardHour))/rewardHour)))
      : 0;
    const node = id === 'basic' && basic?.deadline ? {
      name:'AI НОДА · Basic',status:basic.pausedAt ? 'inactive' : basicElapsed >= 12 ? 'done' : 'active',
      hours:12,startAt:basic.deadline-12*rewardHour,endAt:basic.deadline,pausedAt:basic.pausedAt,
      earned:Math.floor(basicElapsed*500/12)/100,
      claimable:basicElapsed >= 12 && !basic.claimed ? '5' : '0',elapsed:basicElapsed
    } : paidNodes.find(row => row.id === id);
    page.hidden = false;
    if (!node) {
      page.querySelector('h1').textContent = 'Нода не найдена';
      page.querySelectorAll('.my-card,.my-metrics,.my-detail-art,.my-specs,.my-detail-hero p').forEach(el => { el.hidden = true; });
      return;
    }
    selected = node;
    const paused = node.status === 'inactive';
    page.classList.toggle('my-paused-detail',paused);
    const plan = paidNodePlans[node.name];
    const [family,,model] = node.name.split(' ');
    const asset = plan ? family.toLowerCase() + '-' + Math.min(3,Number(model.at(-1))) + '-spark.webp' : 'ai-node-basic.webp';
    if (!image.src.endsWith('/' + asset)) image.src = '/assets/' + asset;
    page.querySelector('[data-my-name]').textContent = node.name.replace(' Node ',' Nodes ');
    if (paused) {
      description.textContent = 'Нода приостановлена. Свяжитесь с поддержкой, чтобы возобновить работу.';
    } else if (id === 'basic') {
      description.textContent = 'Базовая AI-нода для участия в сети NOVEX.';
    } else if (node.status === 'active') {
      description.replaceChildren('Нода работает',document.createElement('br'),'и приносит доход.');
    } else {
      description.textContent = ownedStatus[node.status];
    }
    const specValues = plan ? [plan.cpu,plan.ram,plan.traffic] : ['4 TFLOPS','4 GB RAM','200 GB SSD'];
    for (const [index,field] of [...specs.querySelectorAll('[data-my-power],[data-my-ram],[data-my-storage]')].entries()) {
      field.textContent = specValues[index];
    }
    page.querySelector('[data-my-period]').textContent = plan?.period || '12 часов';
    timer.dataset.nodeDeadline = node.status === 'active' ? node.endAt : '';
    timer.classList.toggle('my-turquoise',!paused);
    timer.classList.toggle('my-offline',paused);
    timer.textContent = paused
      ? 'Приостановлено' + (node.pausedAt ? ' ' + new Date(node.pausedAt).toLocaleDateString('ru-RU') : '')
      : node.status === 'active' ? nodeCountdown(node.endAt) : ownedStatus[node.status];

    const hourly = page.querySelector('[data-my-apr]');
    hourly.textContent = id === 'basic' ? '+0.42 USDT' : '+' + tokenAmount(node.hourly) + ' USDT';
    addUsdtIcon(hourly);
    page.querySelector('[data-my-daily-note]').hidden = true;
    const periodReward = page.querySelector('[data-my-daily]');
    periodReward.closest('b').previousElementSibling.textContent = 'Награда за период';
    periodReward.textContent = '+' + tokenAmount(node.hourly ? Math.round(Number(node.hourly)*100)*node.hours/100 : 5) + ' USDT';
    addUsdtIcon(periodReward);
    periodReward.closest('b').nextElementSibling.hidden = true;
    const earned = page.querySelector('[data-my-earned]');
    earned.textContent = tokenAmount(node.earned) + ' USDT';
    addUsdtIcon(earned);
    claimable.textContent = 'К зачислению ' + tokenAmount(node.claimable) + ' USDT';

    page.querySelector('.my-network-panel h2').textContent = 'Сетевая информация';
    const map = page.querySelector('.my-world-map');
    const pin = map.querySelector('.my-world-pin');
    const region = id === 'basic' ? connection?.region : plan?.region;
    const coordinates = connection?.point;
    const location = id === 'basic'
      ? coordinates && [(coordinates[1]+180)/3.6,(90-coordinates[0])/1.8]
      : regionExamples[region?.split(' / ').at(-1)];
    map.hidden = !location;
    pin.hidden = !location;
    if (location) {
      pin.style.left = location[0] + '%';
      pin.style.top = location[1] + '%';
      map.setAttribute('aria-label','Регион тарифа: ' + region);
    }
    const ipLabel = network[2].previousElementSibling;
    ipLabel.lastChild.textContent = 'IP-адрес';
    network[2].title = id === 'basic' ? 'Публичный IP текущего подключения' : 'Справочный адрес, не назначенный ноде';
    network[5].previousElementSibling.lastChild.textContent = 'Задержка';
    const networkText = [ownedStatus[node.status],region ?? '—',(id === 'basic' ? connection?.ip : location?.[2]) ?? '—',id === 'basic' ? 'v1.1.1' : plan?.version ?? '—','—',Number.isFinite(responseTime) ? responseTime + ' мс' : '—'];
    network.forEach((field,index) => { field.textContent = networkText[index]; });
    network[0].classList.toggle('my-offline',paused);
    if (paused) {
      network[0].textContent = '● Не подключена';
      network[2].textContent = '—';
      network[5].textContent = '—';
    }
    network[4].dataset.ownedUptime = '';
    if (node.endAt) {
      meter.dataset.farmingStart = String(node.startAt ?? node.endAt - node.hours*rewardHour);
      meter.dataset.farmingDuration = String(node.hours*rewardHour);
      meter.dataset.farmingStop = node.pausedAt ?? (node.status === 'done' ? node.endAt : '');
      updateFarmingProgress(meter);
    } else {
      delete meter.dataset.farmingStart;
      meter.style.width = '0%';
    }
    footer.hidden = false;
    action.href = paused ? '/screens/14.html' : '#';
    action.querySelector('.nx-icon').className = 'nx-icon ' + (paused ? 'nx-support' : 'nx-wallet');
    action.setAttribute('aria-disabled',String(!paused && Number(node.claimable) <= 0));
    actionLabel.textContent = paused ? 'Связаться с поддержкой' : node.status === 'done' && Number(node.claimable) <= 0 ? 'Награды получены' : 'Вывести награды';
    const rewardsState = JSON.stringify([profileId,node.startAt,node.elapsed,node.paidHours,node.status,id === 'basic' && basic.claimed]);
    if (rewardsState === renderedRewards) return;
    renderedRewards = rewardsState;
    list.replaceChildren();
    historyBody.replaceChildren();
    historyButton.hidden = !node.elapsed;
    if (!node.elapsed) {
      list.innerHTML = '<div class="my-empty my-rewards-empty"><span class="nx-icon nx-gift" aria-hidden="true"></span><strong>История пуста</strong><p>Здесь будут отображаться награды ноды.</p></div>';
      return;
    }
    for (let index = node.elapsed; index > 0; index--) {
      const timestamp = node.startAt ? node.startAt + index*3600000 : node.endAt;
      const date = new Date(timestamp).toLocaleString('ru-RU');
      const amountPerHour = id === 'basic' ? (Math.floor(index*500/12)-Math.floor((index-1)*500/12))/100 : node.hourly;
      const value = '+' + tokenAmount(amountPerHour) + ' USDT';
      const paid = node.paidHours >= index || (id === 'basic' && basic.claimed);
      const missed = paused && index === node.elapsed && !paid;
      const label = paid ? 'Зачислено' : missed ? 'Не получена' : 'Начислено';
      const historyRow = historyBody.insertRow();
      for (const text of [date,value,'—',label]) historyRow.insertCell().textContent = text;
      const reference = document.createElement('span');
      reference.className = 'my-reward-hash';
      reference.textContent = '—';
      if (missed) historyRow.cells[3].classList.add('my-offline');
      if (!missed) rewardReference(profileId,id,timestamp,index).then(fullId => {
        const shortId = 'NVX-…' + fullId.slice(-5);
        const title = 'Внутреннее начисление NOVEX — ' + fullId;
        historyRow.cells[2].textContent = shortId;
        historyRow.cells[2].title = title;
        reference.textContent = shortId;
        reference.title = title;
      }).catch(() => {});
      if (index <= node.elapsed-4) continue;
      const row = document.createElement('div');
      row.className = 'my-reward-log';
      const icon = document.createElement('span');
      icon.className = 'nx-icon nx-gift';
      icon.setAttribute('aria-hidden','true');
      const time = document.createElement('small');
      const amount = document.createElement('b');
      const status = document.createElement('span');
      time.textContent = date;
      amount.textContent = value;
      status.textContent = '● ' + label;
      status.className = missed ? 'my-offline' : 'my-turquoise';
      row.append(icon,time,amount,reference,status);
      list.append(row);
    }
    historyCount.textContent = 'Всего начислений: ' + historyBody.rows.length;
    sizeHistory();
  };
  onAccountBalance(render);
}
