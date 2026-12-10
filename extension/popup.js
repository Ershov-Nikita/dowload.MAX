(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && /^https:\/\/([a-z0-9-]+\.)?max\.ru\//i.test(tab.url)) {
    document.getElementById('state').classList.add('on');
    document.getElementById('stateText').textContent = 'Работает на этой вкладке';
  }
})();
