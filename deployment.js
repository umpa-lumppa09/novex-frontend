'use strict';

const deployment = document.querySelector('.deploy-screen');
if (deployment) {
  const source = new URLSearchParams(location.search);
  const selectedNode = source.get('node') ?? '';
  const key = selectedNode.replace(' Nodes ',' Node ').replace(' С',' C');
  const name = Object.hasOwn(paidNodePlans,key) ? key : 'Compute Node C1';
  const plan = paidNodePlans[name];
  const displayName = name.replace(' Node ',' Nodes ');
  const configurations = {
    'Базовая': ['12 TFLOPS', '12 GB RAM', '500 GB SSD'],
    'Продвинутая': ['24 TFLOPS', '24 GB RAM', '1 TB SSD'],
    'Максимальная': ['48 TFLOPS', '48 GB RAM', '2 TB SSD']
  };
  const regions = { EU: 'EU / Франкфурт', 'США': 'США / Нью-Йорк', 'Азия': 'Азия / Сингапур' };
  const configuration = Object.hasOwn(configurations, source.get('configuration')) ? source.get('configuration') : 'Базовая';
  const period = plan.period;
  const region = Object.hasOwn(regions, source.get('region')) ? source.get('region') : 'EU';
  const [power, ram, storage] = configurations[configuration];
  for (const [key, value] of Object.entries({ node: displayName, config: configuration, period, region: source.get('direct') !== '1' && source.has('region') ? regions[region] : plan.region, power, ram:plan.ram, storage })) {
    deployment.querySelectorAll('[data-run-' + key + ']').forEach(element => {
      element.textContent = value;
    });
  }

  const version = document.createElement('p');
  version.className = 'deploy-node-version muted';
  version.textContent = 'Версия ноды ' + plan.version;
  const heading = deployment.querySelector('h1');
  if (heading) {
    const nodeHeading = heading.nextElementSibling?.matches('h2[data-run-node]') ? heading.nextElementSibling : heading;
    nodeHeading.after(version);
  }

  const query = new URLSearchParams({ node: name, configuration, period, region });
  const direct = source.get('direct') === '1';
  const catalog = '/screens/' + { Relay: '06', Compute: '17', Validator: '18' }[name.split(' ')[0]] + '.html';
  const artSlot = deployment.querySelector('.deploy-node-art');
  if (artSlot) loadDeploymentArt(catalog, name, artSlot);
  if (direct) query.set('direct', '1');
  document.querySelector('.top .back').href = direct
    ? catalog
    : '/screens/07.html?' + query;
  const stage = Number(deployment.dataset.stage);
  const next = {1:'20',2:'21',3:'09',4:'10'}[stage];

  function showStages() {
    deployment.hidden = false;
    if (!next) return;
    const duration = [3400,4000,6400,5800][stage-1];
    const meter = deployment.querySelector('[data-stage-meter]');
    const percent = deployment.querySelector('[data-percent]');
    const logs = [...deployment.querySelectorAll('[data-log]')];
    const checks = [...deployment.querySelectorAll('[data-check]')];
    let elapsed = 0;
    let last = performance.now();
    function advance(now) {
      if (!document.hidden && !document.querySelector('#novex-menu')?.open) elapsed += Math.min(80,now-last);
      last = now;
      const progress = Math.min(1,elapsed/duration);
      if (meter) meter.style.transform = 'scaleX(' + progress + ')';
      meter?.parentElement.setAttribute('aria-valuenow',String(Math.floor(progress*100)));
      if (percent) percent.textContent = Math.floor(progress*100) + '%';
      logs.forEach((line,index) => { line.hidden = progress < index/logs.length; });
      checks.forEach((row,index) => {
        row.classList.toggle('done',progress >= (index+1)/checks.length);
        row.classList.toggle('checking',Math.floor(progress*checks.length) === index);
      });
      if (progress === 1) location.replace('/screens/' + next + '.html?' + query);
      else requestAnimationFrame(advance);
    }
    requestAnimationFrame(advance);
  }

  function finishDeployment() {
    const result = deployment.querySelector('.deploy-success');
    result.querySelector('h1').textContent = 'Нода развернута!';
    result.querySelector('p:not(.deploy-node-version)').textContent = displayName + ' добавлена в «Мои ноды».';
    const link = deployment.querySelector('.deploy-home-button');
    link.href = '/screens/23.html';
    link.textContent = 'Перейти в «Мои ноды» →';
    deployment.hidden = false;
  }

  async function checkBeforeDeployment() {
    try {
      await initialAccountBalance;
      const existing = accountBalance?.paidNodes?.find(node => node.name === name);
      if (!existing) {
        const status = await paymentRequest('/nodes/check-balance?' + query);
        if (!status.affordable) {
          await renderInsufficient(status);
          return;
        }
        if (!accountBalance?.profileId) {
          showDeploymentBlock('Войдите для запуска', 'После входа можно активировать тариф NOVEX.');
          return;
        }
      }
      if (stage !== 5) {
        showStages();
        return;
      }
      if (!existing || existing.status === 'pending') {
        try {
          const node = await paymentRequest('/nodes/deploy',{node:name,configuration});
          if (!node.startAt) throw new Error('Сервер не подтвердил запуск ноды.');
        } catch (error) {
          if (error.code !== 'NODE_INSUFFICIENT_BALANCE') throw error;
          const status = await paymentRequest('/nodes/check-balance?' + query);
          if (status.affordable) throw error;
          await renderInsufficient(status);
          return;
        }
      }
      finishDeployment();
    } catch (error) {
      showDeploymentBlock('Не удалось запустить ноду', error.message || 'Вернитесь назад и попробуйте ещё раз.');
    }
  }

  function showDeploymentBlock(title, message) {
    const screen = document.createElement('section');
    screen.className = 'content';
    const heading = document.createElement('h1');
    heading.textContent = title;
    const details = document.createElement('p');
    details.textContent = message;
    const link = document.createElement('a');
    link.className = 'btn primary full';
    link.href = accountBalance?.profileId ? '/screens/23.html' : '/screens/34.html';
    link.textContent = accountBalance?.profileId ? 'Мои ноды' : 'Войти';
    screen.append(heading,details,link);
    deployment.after(screen);
  }

  async function renderInsufficient({cost,shortfall}) {
    const shortage = document.createElement('main');
    shortage.className = 'content deploy-shortage';
    shortage.innerHTML = `
      <header class="shortage-hero">
        <div><h1>Развернуть сервер</h1><h2 data-shortage-node></h2><p class="deploy-node-version muted"></p><p data-shortage-description></p></div>
        <div class="deploy-node-art" aria-hidden="true"></div>
      </header>
      <div class="shortage-metrics node-gross" data-shortage-metrics></div>
      <section class="shortage-warning">
        <img src="/assets/deploy-insufficient.webp" alt="">
        <div><h2>Недостаточно средств</h2>
        <p>Для развертывания ноды (<span data-shortage-node></span>) требуется <span data-shortage-cost></span>. Пополните баланс на <strong data-shortage-amount></strong>.</p></div>
      </section>
      <a class="btn primary full shortage-reopen" href="/screens/15.html">Пополнить баланс</a>
    `;
    const display = value => tokenAmount(value).replace(/(?:\.00|(\.\d)0)$/,'$1') + ' USDT';
    for (const [key,value] of Object.entries({node:displayName,cost:display(cost),amount:display(shortfall)})) {
      shortage.querySelectorAll('[data-shortage-' + key + ']').forEach(element => { element.textContent = value; });
    }
    shortage.querySelector('.deploy-node-version').textContent = version.textContent;
    const type = name.split(' ')[0];
    shortage.querySelector('[data-shortage-description]').textContent = {
      Compute:'Универсальный вычислительный сервер для AI-задач. Оптимальный баланс цены и производительности.',
      Relay:'Сервер для маршрутизации запросов в сети NOVEX.',
      Validator:'Сервер для проверки операций и поддержки сети NOVEX.'
    }[type];
    const metrics = [
      ['bars','Доходность в час','—'],
      ['clock','Период',period],
      ['storage','Стоимость',display(cost)]
    ];
    for (const [icon,label,value] of metrics) {
      const tile = document.createElement('div');
      tile.className = 'node-datum';
      tile.innerHTML = '<span class="nx-icon nx-' + icon + '" aria-hidden="true"></span><span></span>';
      const copy = tile.lastElementChild;
      const metric = document.createElement('b');
      const caption = document.createElement('small');
      caption.textContent = label;
      if (icon === 'bars' || icon === 'storage') {
        const token = document.createElement('img');
        token.className = 'node-usdt-icon';
        token.src = '/assets/token-usdt.webp';
        token.alt = '';
        token.width = token.height = 12;
        metric.className = 'node-usdt-value';
        metric.append(token);
      }
      const amount = document.createElement('span');
      amount.textContent = value;
      if (icon === 'bars') amount.dataset.shortageYield = '';
      metric.append(amount);
      copy.append(caption,metric);
      shortage.querySelector('[data-shortage-metrics]').append(tile);
    }
    deployment.after(shortage);
    const back = document.querySelector('.top .back');
    const mark = back.previousElementSibling;
    if (mark?.matches('.header-mark')) {
      back.classList.add('brand','header-brand');
      back.setAttribute('aria-label','NOVEX — вернуться к нодам');
      back.replaceChildren(mark,document.createTextNode('NOVEX'));
    }
    void loadDeploymentArt(catalog,name,shortage.querySelector('.deploy-node-art'),shortage.querySelector('[data-shortage-yield]'));
    const reopen = shortage.querySelector('.shortage-reopen');
    if (!accountBalance?.profileId) {
      reopen.href = fundsAccountGate('deposit');
      return;
    }
    const response = await fetch('/screens/15.html').catch(() => null);
    if (!response?.ok) return;
    const page = new DOMParser().parseFromString(await response.text(),'text/html');
    const sheet = page.querySelector('.funds-sheet-deposit');
    if (!sheet) return;
    sheet.classList.add('shortage-funds');
    sheet.querySelector('.funds-close')?.remove();
    sheet.querySelector('#funds-amount').value = shortfall;
    shortage.after(sheet);
    reopen.hidden = true;
    initFunds(sheet);
  }

  checkBeforeDeployment();
}

async function loadDeploymentArt(catalog, name, slot, hourlyYield) {
  try {
    const response = await fetch(catalog);
    if (!response.ok) return;
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    const card = [...page.querySelectorAll('.node-product')]
      .find(item => item.querySelector('.node-product-copy h3')?.textContent.trim() === name.replace(' Node ',' Nodes '));
    if (hourlyYield) {
      const yieldText = card?.querySelector('.node-gross .node-datum:first-child b')?.textContent.trim();
      if (yieldText) hourlyYield.textContent = yieldText;
    }
    const art = card?.querySelector('.node-product-art');
    if (!art) return;

    const illustration = document.importNode(art, true);
    const image = illustration.querySelector('img');
    if (!image) return;
    image.loading = 'eager';
    await image.decode();

    slot.replaceChildren(...illustration.childNodes);
  } catch {
    // Leave the reserved image area empty if the catalog asset cannot be loaded.
  }
}
