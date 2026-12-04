/*
 * Kaned's developer-tools guard. Vite puts this, with the disable-devtool library before it, inline at
 * the very top of <head> (vite.config.ts), so it runs before the app and everything the app registers.
 *
 * - While the developer tools are open, the page's content is removed from the DOM (not just hidden, so
 *   the Elements panel has nothing to read) and replaced by a short message; the console is cleared
 *   over and over.
 * - When they close, the page reloads and works as usual. "Leave site?" prompts the app adds later are
 *   switched off first, so the reload never stops to ask.
 * - The usual ways in are closed: F12, Ctrl/Cmd+Shift+I/J/C/K, Cmd+Opt+I/J/C/U, Ctrl+U, and the
 *   right-click menu (except in text fields, so paste still works).
 *
 * Skipped on localhost, for admins (the app sets kaned.staff), and when VITE_DEVTOOLS_GUARD=off.
 * localStorage kaned.guard = "on" forces it on (for testing on localhost).
 * This is a deterrent, not security: the server never trusts the browser.
 */
(function () {
  var ls = function (k) {
    try {
      return window.localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  var forced = ls('kaned.guard') === 'on';
  var off = '__GUARD_SETTING__' === 'off';
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!forced && (off || local || ls('kaned.staff') === '1')) return;
  if (window.top !== window.self) return;

  var tripped = false;

  /* "Leave site?" prompts registered later go quiet once the guard has tripped. */
  var add = window.addEventListener;
  var rem = window.removeEventListener;
  var wraps = typeof WeakMap === 'function' ? new WeakMap() : null;
  if (wraps) {
    window.addEventListener = function (type, fn, opts) {
      if (type === 'beforeunload' && typeof fn === 'function') {
        var w = wraps.get(fn);
        if (!w) {
          w = function (e) {
            if (!tripped) return fn.call(this, e);
          };
          wraps.set(fn, w);
        }
        return add.call(window, type, w, opts);
      }
      return add.call(window, type, fn, opts);
    };
    window.removeEventListener = function (type, fn, opts) {
      if (type === 'beforeunload' && wraps.has(fn)) return rem.call(window, type, wraps.get(fn), opts);
      return rem.call(window, type, fn, opts);
    };
  }
  try {
    var own = null;
    Object.defineProperty(window, 'onbeforeunload', {
      configurable: true,
      get: function () {
        return own;
      },
      set: function (f) {
        own = typeof f === 'function' ? f : null;
      },
    });
    add.call(window, 'beforeunload', function (e) {
      if (!tripped && own) return own.call(window, e);
    });
  } catch (e) {}

  /* Shortcuts and the right-click menu. */
  add.call(
    window,
    'keydown',
    function (e) {
      var c = e.code || '';
      var k = (e.key || '').toLowerCase();
      var mod = e.ctrlKey || e.metaKey;
      var hit =
        c === 'F12' ||
        k === 'f12' ||
        (mod && e.shiftKey && /^(KeyI|KeyJ|KeyC|KeyK)$/.test(c)) ||
        (e.metaKey && e.altKey && /^(KeyI|KeyJ|KeyC|KeyU)$/.test(c)) ||
        (e.ctrlKey && !e.shiftKey && !e.altKey && c === 'KeyU') ||
        (e.metaKey && e.altKey && c === 'KeyU');
      if (hit) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  add.call(
    window,
    'contextmenu',
    function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return;
      e.preventDefault();
    },
    true,
  );

  /* What the page becomes while the tools are open: a formal notice with what was logged. */
  var pad = function (n) {
    return (n < 10 ? '0' : '') + n;
  };
  var stamp = function () {
    var d = new Date();
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  };
  var device = function () {
    var u = navigator.userAgent || '';
    var br = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /coc_coc|CocCoc/i.test(u) ? 'Cốc Cốc' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Trình duyệt khác';
    var os = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Mac OS X/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : 'Không rõ';
    var kind = /iPad|Tablet/.test(u) ? 'Máy tính bảng' : /Mobi|iPhone|Android/.test(u) ? 'Điện thoại' : 'Máy tính';
    return br + ' · ' + os + ' · ' + kind;
  };
  var ref = 'KND-' + Date.now().toString(36).toUpperCase().slice(-6) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  var esc = function (t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var MESSAGE =
    '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaned · Cảnh báo truy cập</title>' +
    '<style>' +
    'html,body{margin:0;min-height:100%;background:#F2F4F7;color:#101828;font-family:"Be Vietnam Pro","Segoe UI",system-ui,-apple-system,sans-serif;-webkit-user-select:none;user-select:none}' +
    'body{display:flex;align-items:center;justify-content:center;padding:40px 20px;box-sizing:border-box;min-height:100vh}' +
    '.doc{width:100%;max-width:640px;background:#fff;border:1px solid #E4E7EC;border-radius:6px;box-shadow:0 1px 2px rgba(16,24,40,.05)}' +
    '.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 28px;border-bottom:1px solid #EAECF0}' +
    '.k{font:800 17px/1 Syne,"Arial Black",sans-serif;letter-spacing:.06em;color:#101828}' +
    '.ref{font-size:12px;color:#667085}.ref b{font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#344054;margin-left:4px}' +
    '.body{padding:28px 28px 8px;border-top:3px solid #B42318;margin-top:-1px}' +
    '.lbl{margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:.08em;color:#B42318}' +
    'h1{margin:0 0 14px;font-size:22px;line-height:1.35;font-weight:700;letter-spacing:-.01em}' +
    'p{margin:0;font-size:15px;line-height:1.75;color:#344054;text-align:justify}' +
    '.log{margin:24px 28px 0;border:1px solid #EAECF0;border-radius:4px}' +
    '.log h2{margin:0;padding:10px 14px;font-size:12px;font-weight:700;letter-spacing:.06em;color:#475467;background:#F9FAFB;border-bottom:1px solid #EAECF0}' +
    'dl{margin:0;padding:6px 14px}' +
    'dl div{display:grid;grid-template-columns:120px 1fr;gap:12px;padding:8px 0;border-bottom:1px dashed #EAECF0}' +
    'dl div:last-child{border-bottom:0}' +
    'dt{font-size:13px;color:#667085}' +
    'dd{margin:0;font-size:13.5px;line-height:1.5;font-weight:500;color:#101828;word-break:break-all;font-variant-numeric:tabular-nums}' +
    '.foot{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px 28px 22px;font-size:12.5px;color:#667085}' +
    '@media(max-width:520px){.top,.body,.foot{padding-left:18px;padding-right:18px}.log{margin:20px 18px 0}dl div{grid-template-columns:1fr;gap:2px}p{text-align:left}}' +
    '</style></head><body><article class="doc">' +
    '<header class="top"><span class="k">KANED</span><span class="ref">Mã sự cố: ' + ref + '</span></header>' +
    '<section class="body"><p class="lbl">THÔNG BÁO VI PHẠM</p><h1>Phát hiện hành vi truy cập trái phép</h1>' +
    '<p>Chúng tôi xác định hành vi của bạn có dấu hiệu tấn công có chủ đích, xâm phạm hệ thống và vi phạm các quy định pháp luật hiện hành. Đề nghị bạn chấm dứt ngay hành vi này và khắc phục các vi phạm liên quan. Trường hợp không thực hiện, chúng tôi sẽ áp dụng các biện pháp kỹ thuật cần thiết, bao gồm việc chặn địa chỉ IP liên quan, đồng thời xem xét các biện pháp xử lý pháp lý theo quy định.</p></section>' +
    '<section class="log"><h2>NHẬT KÝ GHI NHẬN</h2><dl>' +
    '<div><dt>Thời điểm</dt><dd id="g-time">' + stamp() + '</dd></div>' +
    '<div><dt>Thiết bị</dt><dd>' + esc(device()) + '</dd></div>' +
    '<div><dt>Địa chỉ IP</dt><dd id="g-ip">Đang xác định…</dd></div>' +
    '<div><dt>Trang</dt><dd>' + esc(location.host + location.pathname) + '</dd></div>' +
    '</dl></section>' +
    '<footer class="foot"><span>Đóng công cụ nhà phát triển (DevTools) để tiếp tục sử dụng.</span><span>© Kaned Ecosystem</span></footer>' +
    '</article></body></html>';

  /* Fill in the IP from the API once the notice is on screen. */
  function fillIp() {
    var base = '__API_BASE__';
    try {
      fetch(base + '/api/meta/ip', { credentials: 'omit' })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (d) {
          var el = document.getElementById('g-ip');
          if (el) el.textContent = (d && d.ip) || 'Không xác định';
        })
        .catch(function () {
          var el = document.getElementById('g-ip');
          if (el) el.textContent = 'Không xác định';
        });
    } catch (e) {}
  }

  function wipe() {
    try {
      window.stop();
    } catch (e) {}
    try {
      document.open();
      document.write(MESSAGE);
      document.close();
    } catch (e) {
      document.documentElement.innerHTML = MESSAGE.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    }
  }

  function trip() {
    if (tripped) return;
    tripped = true;
    // In <head> or later: either way the page (and the app) is replaced by the notice.
    wipe();
    fillIp();
  }

  if (typeof window.DisableDevtool !== 'function') return;
  window.DisableDevtool({
    ondevtoolopen: trip,
    ondevtoolclose: function () {
      if (tripped) location.reload();
    },
    interval: 400,
    clearLog: true,
    disableMenu: false,
    clearIntervalWhenDevOpenTrigger: false,
    disableSelect: false,
    disableInputSelect: false,
    disableCopy: false,
    disableCut: false,
    disablePaste: false,
    disableIframeParents: false,
    seo: true,
  });
})();
