import { useEffect, useRef } from 'react';

export default function useBarcodeScanner(onDetected, options = {}) {
  const callback = useRef(onDetected);
  const buffer = useRef('');
  const lastKeyAt = useRef(0);
  const timer = useRef(null);
  const minimumLength = options.minimumLength || 3;
  const intervalLimit = options.intervalLimit || 120;
  const enabled = options.enabled !== false;

  useEffect(() => {
    callback.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!enabled) return undefined;

    const clear = () => {
      buffer.current = '';
      lastKeyAt.current = 0;
      clearTimeout(timer.current);
    };

    const submit = () => {
      const code = buffer.current.trim();
      clear();
      if (code.length >= minimumLength) callback.current(code, 'scanner-global');
    };

    const handleKeyDown = event => {
      if (event.key === 'F2') {
        event.preventDefault();
        document.getElementById('scan-code-input')?.focus();
        return;
      }

      const target = event.target;
      const acceptsText =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (acceptsText || event.ctrlKey || event.altKey || event.metaKey) return;

      const now = performance.now();
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (buffer.current.length >= minimumLength) {
          event.preventDefault();
          submit();
        }
        return;
      }

      if (event.key.length !== 1) return;
      if (lastKeyAt.current && now - lastKeyAt.current > intervalLimit) buffer.current = '';
      buffer.current += event.key;
      lastKeyAt.current = now;
      clearTimeout(timer.current);
      timer.current = setTimeout(submit, intervalLimit + 80);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      clear();
    };
  }, [enabled, intervalLimit, minimumLength]);
}
