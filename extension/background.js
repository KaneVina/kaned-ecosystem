const page = (url, auto) => chrome.runtime.getURL('app.html') + '?u=' + encodeURIComponent(url || '') + (auto ? '&auto=1' : '');
chrome.action.onClicked.addListener((tab) => { chrome.tabs.create({ url: page(tab.url), index: tab.index + 1 }); });
chrome.runtime.onMessage.addListener((m, from) => { if (m?.open && from.tab && from.url?.startsWith('https://fuexam.me/')) chrome.tabs.update(from.tab.id, { url: page(m.open, true) }); });
