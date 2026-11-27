'use strict';

{
  const names = document.querySelectorAll('[data-profile-name]');
  const avatars = document.querySelectorAll('[data-profile-avatar]');
  function renderIdentity() {
    const identity = readProfileIdentity();
    names.forEach(name => { name.textContent = identity.nickname; });
    avatars.forEach(image => {
      if (image.getAttribute('src') !== identity.avatar) image.src = identity.avatar;
    });
  }
  renderIdentity();
  onAccountBalance(renderIdentity);
  const basicDetails = document.querySelector('.home-node-detail[href="/screens/24.html?node=free"]');
  if (basicDetails) onAccountBalance(({basic}) => {
    basicDetails.href = basic?.deadline ? '/screens/24.html?instance=basic' : '/screens/24.html?node=free';
  });

  const editor = document.querySelector('#profile-edit-dialog');
  if (editor) {
    const form = editor.querySelector('form');
    const status = editor.querySelector('[data-profile-edit-status]');
    const save = form.querySelector('[type="submit"]');
    const fileName = form.querySelector('[data-profile-file-name]');
    const editButton = document.querySelector('[data-profile-edit]');
    const page = document.body;
    const content = document.querySelector('.profile-overview');
    let scrollBeforeEdit = 0;
    history.scrollRestoration = 'manual';

    function closeEditor() {
      if (editor.contains(document.activeElement)) document.activeElement.blur();
      editor.close();
    }

    editor.addEventListener('cancel', event => {
      event.preventDefault();
      closeEditor();
    });
    editor.addEventListener('close', () => {
      page.classList.remove('profile-edit-open');
      content.scrollTop = scrollBeforeEdit;
      window.scrollTo({ top:0, behavior:'instant' });
      editButton.focus({ preventScroll:true });
    });
    form.elements.avatar.addEventListener('change', () => {
      fileName.textContent = form.elements.avatar.files[0]?.name || 'Файл не выбран';
    });
    editButton.addEventListener('click', () => {
      form.reset();
      fileName.textContent = 'Файл не выбран';
      form.elements.nickname.value = names[0].textContent;
      status.textContent = '';
      scrollBeforeEdit = content.scrollTop;
      page.classList.add('profile-edit-open');
      editor.showModal();
    });
    form.querySelector('[data-edit-cancel]').addEventListener('click', closeEditor);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const nickname = form.elements.nickname.value.trim();
      const file = form.elements.avatar.files[0];
      if (!nickname) {
        status.textContent = 'Введите никнейм.';
        return;
      }
      save.disabled = true;
      try {
        await initialAccountBalance;
        const identity = { ...readProfileIdentity(), nickname };
        if (file) {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 256;
          const side = Math.min(bitmap.width, bitmap.height);
          canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
          bitmap.close();
          identity.avatar = canvas.toDataURL('image/jpeg', .86);
        }
        identity.nickname = (await paymentRequest('/profile/nickname',{nickname})).nickname;
        accountBalance = {...accountBalance,profileNickname:identity.nickname,profileNicknameSaved:true};
        localStorage.setItem(profileStorageKey(), JSON.stringify(identity));
        document.dispatchEvent(new Event('novex:profile'));
        renderIdentity();
        closeEditor();
      } catch {
        status.textContent = 'Не удалось сохранить профиль. Проверьте файл изображения и попробуйте ещё раз.';
      } finally {
        save.disabled = false;
      }
    });
  }

  const fundsDialog = document.querySelector('#profile-funds-dialog');
  if (fundsDialog) {
    let request;
    fundsDialog.addEventListener('close', () => {
      request?.abort();
      fundsDialog.replaceChildren();
    });
    document.querySelectorAll('[data-profile-funds]').forEach(link => {
      link.addEventListener('click', async event => {
        event.preventDefault();
        if (fundsDialog.open) return;
        await initialAccountBalance;
        if (accountBalance && !accountBalance.profileId) {
          const action = link.href.includes('/15.html') ? 'deposit' : 'withdraw';
          location.assign(fundsAccountGate(action,true));
          return;
        }
        const currentRequest = new AbortController();
        request = currentRequest;
        fundsDialog.textContent = 'Загрузка…';
        fundsDialog.showModal();
        try {
          const response = await fetch(link.href, { signal:currentRequest.signal });
          if (!response.ok) throw new Error('Funds screen unavailable');
          const page = new DOMParser().parseFromString(await response.text(), 'text/html');
          if (currentRequest.signal.aborted || !fundsDialog.open) return;
          const sheet = page.querySelector('.funds-sheet');
          if (!sheet) throw new Error('Funds sheet missing');
          fundsDialog.setAttribute('aria-label', sheet.getAttribute('aria-label'));
          const close = sheet.querySelector('.funds-close');
          close.href = '/screens/35.html';
          close.addEventListener('click', click => {
            click.preventDefault();
            fundsDialog.close();
          });
          fundsDialog.replaceChildren(sheet);
          initFunds(sheet);
          close.focus();
        } catch (error) {
          if (error.name === 'AbortError') return;
          fundsDialog.close();
          showNotice('Не удалось открыть форму', 'Попробуйте ещё раз.');
        }
      });
    });
    const query = new URLSearchParams(location.search);
    const page = {deposit:'15',withdraw:'03'}[query.get('funds')];
    if (page) {
      query.delete('funds');
      history.replaceState(history.state,'',location.pathname + (query.size ? '?' + query : '') + location.hash);
      document.querySelector('[data-profile-funds][href="/screens/' + page + '.html"]')?.click();
    }
  }
}
