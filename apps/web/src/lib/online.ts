import { useSyncExternalStore } from 'react';

const subscribe = (fn: () => void) => {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};

/** Whether the device has a network. True does not promise that Kaned's server answers. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
