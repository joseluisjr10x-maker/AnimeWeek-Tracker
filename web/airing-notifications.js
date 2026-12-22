/* AnimeWeek Tracker 95.31.4 — native episode notification sync and testable selectors. */
(function (root) {
  'use strict';

  function trackedAnime(anime) {
    var seen = {};
    return (Array.isArray(anime) ? anime : []).filter(function (item) {
      if (!item || String(item.status || '').toLowerCase() !== 'airing') return false;
      var id = Number(item.coverSourceId || item.anilistId || 0);
      if (!Number.isInteger(id) || id <= 0 || seen[id]) return false;
      seen[id] = true;
      return true;
    }).map(function (item) {
      return {
        id: Number(item.coverSourceId || item.anilistId),
        title: String(item.title || 'Anime').slice(0, 160)
      };
    });
  }

  function isNewEpisode(previousEpisode, latestEpisode) {
    var previous = Number(previousEpisode);
    var latest = Number(latestEpisode);
    return Number.isFinite(latest) && latest > 0 &&
      (!Number.isFinite(previous) || previous < 0 || latest > previous);
  }

  function sync(anime) {
    var bridge = root.AndroidUpdateInstaller;
    if (!bridge || typeof bridge.setTrackedAiringAnime !== 'function') return false;
    try {
      bridge.setTrackedAiringAnime(JSON.stringify(trackedAnime(anime)));
      return true;
    } catch (error) {
      console.warn('No se pudo sincronizar la lista de animes en emisión para notificaciones.', error);
      return false;
    }
  }

  var api = { trackedAnime: trackedAnime, isNewEpisode: isNewEpisode, sync: sync };
  root.AiringNotifications = api;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  root.addEventListener && root.addEventListener('load', function () {
    root.setTimeout(function () {
      try { if (typeof data !== 'undefined' && data && Array.isArray(data.anime)) sync(data.anime); } catch (_) { }
    }, 1200);
  }, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
