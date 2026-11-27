// Runs only in the Android bundle. The web application is unchanged.
window.recipeAndroidExport = payload => {
  RecipeNative.postMessage(JSON.stringify({
    action: 'export',
    filename: 'recipeapp-backup-' + new Date().toISOString().slice(0, 10) + '.json',
    payload
  }));
};
window.print = () => RecipeNative.postMessage(JSON.stringify({ action: 'print' }));
window.recipeAndroidBack = () => {
  const dialogs = Array.from(document.querySelectorAll('dialog[open]'));
  const dialog = dialogs.at(-1);
  if (dialog) {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    return true;
  }
  const back = document.querySelector('[data-shopping-back]');
  if (back) { back.click(); return true; }
  if (location.hash && !['#/home', '#home', '#/'].includes(location.hash)) {
    location.hash = '#/home';
    return true;
  }
  return false;
};
