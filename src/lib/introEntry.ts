/**
 * 첫 방문 인트로로 들어가는 순간의 화면 처리(공용).
 *
 * - 첫 방문 덮개: 메인 첫 화면은 정적 HTML이라, 첫 방문인지(localStorage)는 화면이 그려진 뒤에야 알 수 있다.
 *   그 사이 메인 화면이 잠깐 비쳤다가 인트로 영상의 검은 화면으로 바뀌지 않도록, 페이지를 그리기 전에 도는 아주 작은
 *   스크립트(INTRO_PENDING_SCRIPT)가 첫 방문이면 <html data-intro-pending>을 붙여 검은 덮개(globals.css)를 씌운다.
 *   Hero가 인트로 화면을 띄운 직후(또는 띄울 필요가 없다고 정한 직후) 떼고, 혹시 스크립트가 멈춰도 8초 뒤에는 저절로 떨어진다.
 * - 공개 연출 표시: 공개 예고 화면이 정각 연출을 마치고 메인으로 넘어갈 때 이 탭(sessionStorage)에 남긴다.
 *   인트로 영상은 이 표시가 있으면 별빛 전환을 다시 하지 않고 바로 재생을 시도한다(메인이 읽은 뒤 지운다).
 *
 * 화면 연출만 다룬다 - 공개 여부와 접근 권한은 서버(proxy.ts, /api/launch-status, /api/intro-video)가 정한다.
 */

export const INTRO_VIDEO_SEEN_KEY = "wony-intro-video-seen";
export const STAR_INTRO_SEEN_KEY = "wony-star-intro-seen";
export const INTRO_PENDING_ATTR = "data-intro-pending";
const LAUNCH_REVEAL_KEY = "wony-launch-reveal";

/** 메인(/) 첫 방문이면 그리기 전에 검은 덮개를 씌운다. 모션 줄이기에서는 별 인트로가 없으므로 영상을 아직 안 봤을 때만. */
export const INTRO_PENDING_SCRIPT = `(function(){try{if(location.pathname!=="/")return;var s=localStorage,v=s.getItem("${INTRO_VIDEO_SEEN_KEY}")==="true",t=s.getItem("${STAR_INTRO_SEEN_KEY}")==="true",r=matchMedia("(prefers-reduced-motion: reduce)").matches;if(v&&(t||r))return;var d=document.documentElement;d.setAttribute("${INTRO_PENDING_ATTR}","");setTimeout(function(){d.removeAttribute("${INTRO_PENDING_ATTR}")},8000)}catch(e){}})();`;

export function isIntroPending(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute(INTRO_PENDING_ATTR);
}

export function clearIntroPending() {
  if (typeof document !== "undefined") document.documentElement.removeAttribute(INTRO_PENDING_ATTR);
}

/** 덮개가 걷히면(또는 처음부터 없으면) 한 번 부른다. 돌려준 함수로 기다리기를 취소한다. */
export function whenIntroPendingCleared(callback: () => void): () => void {
  if (!isIntroPending()) {
    callback();
    return () => {};
  }
  const root = document.documentElement;
  const observer = new MutationObserver(() => {
    if (root.hasAttribute(INTRO_PENDING_ATTR)) return;
    observer.disconnect();
    callback();
  });
  observer.observe(root, { attributes: true, attributeFilter: [INTRO_PENDING_ATTR] });
  return () => observer.disconnect();
}

export function markLaunchReveal() {
  try {
    window.sessionStorage.setItem(LAUNCH_REVEAL_KEY, "1");
  } catch {
    // 저장할 수 없으면 메인에서 짧은 별빛 전환을 한 번 더 보여줄 뿐이다.
  }
}

/** 공개 연출을 거쳐 들어왔는지(읽기만 한다 - 지우기는 clearLaunchReveal). */
export function peekLaunchReveal(): boolean {
  try {
    return window.sessionStorage.getItem(LAUNCH_REVEAL_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearLaunchReveal() {
  try {
    window.sessionStorage.removeItem(LAUNCH_REVEAL_KEY);
  } catch {
    // 무시
  }
}
