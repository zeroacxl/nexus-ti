export function registerAppServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  let reloadOnControllerChange = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadOnControllerChange) return;
    reloadOnControllerChange = true;
    window.location.reload();
  });

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(registration => {
        registration.update().catch(() => {});
        window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
      })
      .catch(() => {});
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
