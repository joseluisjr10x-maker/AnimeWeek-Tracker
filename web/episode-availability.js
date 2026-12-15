(function installEpisodeAvailability(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EpisodeAvailability = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function positiveInteger(value) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
  }

  function latestAiredEpisode(media, nowSeconds) {
    const rows = [
      ...(media?.airedSchedule?.nodes || []),
      ...(media?.airingSchedule?.nodes || [])
    ];
    return rows.reduce((latest, row) => {
      const episode = positiveInteger(row?.episode);
      const airingAt = Number(row?.airingAt) || 0;
      return episode && airingAt > 0 && airingAt <= nowSeconds
        ? Math.max(latest, episode)
        : latest;
    }, 0);
  }

  function fromAniList(media, now = Date.now()) {
    if (!media || typeof media !== 'object') return null;
    const nowSeconds = Math.floor(Number(now) / 1000);
    const totalEpisodes = positiveInteger(media.episodes);
    const nextEpisode = positiveInteger(media.nextAiringEpisode?.episode);
    const scheduleLatest = latestAiredEpisode(media, nowSeconds);
    const status = String(media.status || '').toUpperCase();
    let airedEpisodes = null;

    if (status === 'NOT_YET_RELEASED') {
      airedEpisodes = 0;
    } else if (status === 'FINISHED') {
      airedEpisodes = totalEpisodes || (scheduleLatest || null);
    } else if (nextEpisode) {
      airedEpisodes = Math.max(scheduleLatest, nextEpisode - 1);
    } else if (scheduleLatest > 0) {
      airedEpisodes = scheduleLatest;
    }

    if (airedEpisodes != null && totalEpisodes != null) {
      airedEpisodes = Math.min(airedEpisodes, totalEpisodes);
    }

    return {
      source: 'AniList',
      status: status || 'UNKNOWN',
      totalEpisodes,
      airedEpisodes,
      availableEpisodes: airedEpisodes == null ? null : Math.max(0, airedEpisodes),
      nextEpisode,
      syncedAt: new Date(Number(now)).toISOString(),
      known: airedEpisodes != null
    };
  }

  function get(anime) {
    const stored = anime?.episodeAvailability;
    if (stored?.source === 'AniList' &&
        (stored.availableEpisodes === null ||
         (Number.isInteger(Number(stored.availableEpisodes)) && Number(stored.availableEpisodes) >= 0))) {
      return {
        ...stored,
        totalEpisodes: positiveInteger(stored.totalEpisodes),
        airedEpisodes: stored.airedEpisodes == null ? null : Math.max(0, Number(stored.airedEpisodes) || 0),
        availableEpisodes: stored.availableEpisodes == null ? null : Math.max(0, Number(stored.availableEpisodes) || 0),
        known: stored.availableEpisodes != null
      };
    }

    // Un anime que el usuario ya marcó como terminado puede conservar su total local
    // como límite de seguridad, aunque aún no se haya sincronizado el nuevo metadato.
    if (anime?.status === 'completed' && positiveInteger(anime.episodes)) {
      const total = positiveInteger(anime.episodes);
      return {
        source: 'local-completed',
        status: 'FINISHED',
        totalEpisodes: total,
        airedEpisodes: total,
        availableEpisodes: total,
        nextEpisode: null,
        syncedAt: null,
        known: true
      };
    }

    return {
      source: 'unknown',
      status: 'UNKNOWN',
      totalEpisodes: null,
      airedEpisodes: null,
      availableEpisodes: null,
      nextEpisode: null,
      syncedAt: null,
      known: false
    };
  }

  function merge(anime, media, now = Date.now()) {
    const info = fromAniList(media, now);
    if (!info) return null;
    const previous = get(anime);
    // If a valid AniList response is incomplete for the airing counter, retain the
    // last confirmed counter for the same AniList status. Never carry over a guessed total.
    if (info.availableEpisodes == null && previous.source === 'AniList' &&
        previous.status === info.status && previous.availableEpisodes != null) {
      info.availableEpisodes = previous.availableEpisodes;
      info.airedEpisodes = previous.airedEpisodes;
      info.known = true;
    }
    return info;
  }

  function apply(anime, media, now = Date.now()) {
    if (!anime) return null;
    const info = merge(anime, media, now);
    if (!info) return null;
    anime.episodeAvailability = info;
    // AniList is authoritative for the total. Do not retain an old guessed total
    // when AniList currently reports that the total is still unknown.
    anime.episodes = info.totalEpisodes || 0;
    return info;
  }

  function canSchedule(anime, episodeNumber, overrideInfo) {
    const info = overrideInfo || get(anime);
    const episode = positiveInteger(episodeNumber);
    return !!(info && info.availableEpisodes != null && episode &&
      episode <= Number(info.availableEpisodes));
  }

  function episodeNumber(value) {
    if (Number.isInteger(Number(value)) && Number(value) > 0) return Number(value);
    const match = String(value || '').match(/(?:episodio|episode|ep\.?)[\s:#-]*(\d+)/i);
    return match ? positiveInteger(match[1]) : null;
  }

  function nextEpisode(anime, assignedEpisodes = []) {
    const watched = Math.max(0, Number(anime?.watched) || 0);
    const assigned = (Array.isArray(assignedEpisodes) ? assignedEpisodes : [])
      .map(episodeNumber).filter(Boolean);
    return Math.max(watched, ...assigned) + 1;
  }

  return Object.freeze({
    fromAniList,
    merge,
    get,
    apply,
    canSchedule,
    episodeNumber,
    nextEpisode
  });
});
