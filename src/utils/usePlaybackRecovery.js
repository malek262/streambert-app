import { useCallback, useEffect, useRef, useState } from "react";
import i18n from "../i18n";
import { normalizeServers, resolveArabicServerFlow, resolveWebviewStream } from "./arabicSourceFlow";
import { createPlaybackRecovery, readRefreshSignal } from "./playbackRecovery.mjs";
import { isLocalPlaybackUrl } from "./embedwaveSelection.mjs";
import { sourceResolver } from "./playerSources.mjs";
import { storage } from "./storage";

export function usePlaybackRecovery({
  playing,
  playerSource,
  progressKey,
  dubMode,
  webviewRef,
  resolvedPlayerUrl,
  resolvedPlayerUrlRef,
  setResolvedPlayerUrl,
  resetPlayerState,
  setWebviewLoading,
  setUnhealthyHost,
  setResolveError,
  resolveError,
  streamHeadersRef,
  setM3u8Url,
}) {
  const [pickNonce, setPickNonce] = useState(0);
  const recovery = useRef(null);
  const pendingPage = useRef(null);
  const [selection, setSelection] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const selectionRef = useRef(null);
  selectionRef.current = selection;

  useEffect(() => {
    recovery.current = createPlaybackRecovery();
    pendingPage.current = null;
    setSelection(null);
    setPickerOpen(false);
  }, [playing, progressKey, playerSource, dubMode]);

  const restart = useCallback(() => {
    pendingPage.current = null;
    setSelection(null);
    setPickerOpen(false);
    resetPlayerState();
    setUnhealthyHost(false);
    setWebviewLoading(true);
    setPickNonce((n) => n + 1);
  }, [resetPlayerState, setUnhealthyHost, setWebviewLoading]);

  const retryPlayback = useCallback(() => {
    recovery.current = createPlaybackRecovery();
    restart();
  }, [restart]);

  const loadPage = useCallback(
    (url) => {
      pendingPage.current = url;
      resolvedPlayerUrlRef.current = url;
      setResolvedPlayerUrl(url);
    },
    [resolvedPlayerUrlRef, setResolvedPlayerUrl],
  );

  const openWebview = useCallback(
    (res) => {
      // The recovery rotates through the player URLs that are *not* playing;
      // the picker shows the same list with the names the provider gave them.
      // The playing one goes first because `open` drops the head of the list,
      // and it is not necessarily the page's first server.
      const others = normalizeServers(res)
        .map((server) => server.url)
        .filter((url) => url && url !== res.url);
      recovery.current.open([res.url, ...others]);
      loadPage(res.url);
    },
    [loadPage],
  );

  /**
   * A server the viewer picked: the current recovery budget belongs to the
   * previous choice, and a full restart would resolve the title again.
   */
  const switchPlayer = useCallback((res, { automatic = false } = {}) => {
    if (!automatic) recovery.current = createPlaybackRecovery();
    pendingPage.current = null;
    setPickerOpen(false);
    setSelection(res);
    setResolveError(null);
    setWebviewLoading(true);
    resolvedPlayerUrlRef.current = res.playerUrl;
    setResolvedPlayerUrl(res.playerUrl);
    streamHeadersRef.current = {
      url: res.streamUrl,
      headers: res.headers || {},
      followRedirects: res.followRedirects !== false,
    };
    setM3u8Url(res.streamUrl);
  }, [resolvedPlayerUrlRef, setResolvedPlayerUrl, setM3u8Url, setResolveError, setWebviewLoading, streamHeadersRef]);

  const refreshServerList = useCallback(async () => {
    const selected = selectionRef.current;
    if (!selected?.sourceId || !selected.pageUrl) return [];
    try {
      const result = await window.electron?.listArabicServers?.({
        sourceId: selected.sourceId, url: selected.pageUrl,
      });
      if (!result?.ok || selectionRef.current !== selected) return [];
      const active = result.servers?.find(item => item.label === selected.serverLabel);
      const next = { ...selected, servers: result.servers || [], serverId: active?.id ?? null };
      setSelection(next);
      return next.servers;
    } catch {
      return [];
    }
  }, [setSelection]);

  // Prefer renewing the selected internal server. An expired page, a changed
  // server list, or a provider without a list needs a full resolve instead.
  useEffect(() => {
    if (!playing || sourceResolver(playerSource) !== "arabic" || !isLocalPlaybackUrl(resolvedPlayerUrl)) return;
    const guest = webviewRef.current;
    const budget = recovery.current;
    const token = new URL(resolvedPlayerUrl).searchParams.get("t");
    let active = true;
    const current = () => active && recovery.current === budget && resolvedPlayerUrlRef.current === resolvedPlayerUrl;
    const refresh = async (eventToken, signal) => {
      if (!current()) return;
      const action = budget.expired(resolvedPlayerUrl, eventToken, signal?.reason);
      if (action === "ignore") return;
      if (signal?.position > 0) storage.set("dlTime_" + progressKey, signal.position);
      setPickerOpen(false);
      if (action === "exhausted") {
        resetPlayerState();
        setResolveError(i18n.t("sources.streamRejected"));
        return;
      }
      const selected = selectionRef.current;
      if (!selected?.sourceId || !selected.pageUrl || selected.serverId == null) return restart();
      setWebviewLoading(true);
      const result = await resolveArabicServerFlow(
        { sourceId: selected.sourceId, url: selected.pageUrl, serverId: selected.serverId },
        { startTime: storage.get("dlTime_" + progressKey) || 0, isCurrent: current },
      ).catch(() => null);
      if (!current()) return;
      if (!result?.ok) return restart();
      if (result.kind === "webview") {
        setSelection(result);
        openWebview(result);
      } else switchPlayer(result, { automatic: true });
    };
    const onMessage = (event) => {
      let url;
      try { url = guest.getURL(); } catch { return; }
      const signal = readRefreshSignal(event.message, url, resolvedPlayerUrl);
      if (signal) refresh(token, signal);
    };
    guest?.addEventListener("console-message", onMessage);
    const off = window.electron?.onArabicStreamExpired?.(event => refresh(event?.token));
    return () => {
      active = false;
      guest?.removeEventListener("console-message", onMessage);
      off?.();
    };
  }, [playing, playerSource, progressKey, resolvedPlayerUrl, webviewRef, resolvedPlayerUrlRef,
    restart, resetPlayerState, setResolveError, setWebviewLoading, openWebview, switchPlayer]);

  useEffect(() => {
    if (!playing || !resolvedPlayerUrl || pendingPage.current !== resolvedPlayerUrl)
      return;
    const guest = webviewRef.current;
    const controller = new AbortController();
    const { signal } = controller;
    let started = false;
    const extract = async () => {
      if (started || signal.aborted || pendingPage.current !== resolvedPlayerUrl) return;
      started = true;
      const res = await resolveWebviewStream(guest, {
        startTime: storage.get("dlTime_" + progressKey) || 0,
        signal,
        pageUrl: selection?.pageUrl,
      }).catch(() => ({ ok: false, error: "player-start" }));
      if (signal.aborted || pendingPage.current !== resolvedPlayerUrl) return;
      pendingPage.current = null;
      if (res.ok) {
        setSelection(previous => {
          const active = previous?.servers?.find(row => row.url === resolvedPlayerUrl);
          return active ? { ...previous, serverId: active.id, serverLabel: active.label } : previous;
        });
        resolvedPlayerUrlRef.current = res.playerUrl;
        setResolvedPlayerUrl(res.playerUrl);
        streamHeadersRef.current = {
          url: res.streamUrl,
          headers: res.headers || {},
          followRedirects: res.followRedirects !== false,
        };
        setM3u8Url(res.streamUrl);
        return;
      }
      const next = recovery.current.failed(res.error);
      if (next === "refresh") return restart();
      if (next) return loadPage(next);
      setResolveError(
        i18n.t(
          res.error === "token-expired"
            ? "tv.errors.tokenExpired"
            : "tv.errors.webviewNoStream",
        ),
      );
    };
    // Start as soon as the guest is ready, retaining a fallback for a cached
    // page that finished navigating before the listener was attached.
    const ready = () => {
      try { if (guest.getURL() === resolvedPlayerUrl) extract(); } catch { /* navigating */ }
    };
    guest?.addEventListener("dom-ready", ready);
    const timer = setTimeout(extract, 1500);
    return () => {
      guest?.removeEventListener("dom-ready", ready);
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    playing,
    progressKey,
    resolvedPlayerUrl,
    webviewRef,
    resolvedPlayerUrlRef,
    setResolvedPlayerUrl,
    setM3u8Url,
    setResolveError,
    streamHeadersRef,
    loadPage,
    restart,
    selection,
  ]);

  const canPick = playing && selection?.sourceId === playerSource &&
    selection?.servers?.length > 1 && selection.pageUrl && resolvedPlayerUrl && !pendingPage.current && !resolveError;
  const serverPicker = canPick ? {
    selection, progressKey, onReady: switchPlayer, onRefresh: refreshServerList, onClose: () => setPickerOpen(false),
    isCurrent: () => resolvedPlayerUrlRef.current === resolvedPlayerUrl,
  } : null;
  return { pickNonce, setPickNonce, openWebview, retryPlayback, setSelection, serverPicker,
    arabicPickerOpen: !!serverPicker && pickerOpen, setPickerOpen };
}
