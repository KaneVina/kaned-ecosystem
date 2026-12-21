// Kaned mở link đề kèm "#kaned-md": chuyển tab này sang trang đọc ảnh của tiện ích.
if (location.hash === '#kaned-md') chrome.runtime.sendMessage({ open: location.href.split('#')[0] });
