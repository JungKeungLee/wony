/**
 * 방송 공개용 '무대 모드'. 주소에 ?stage=1을 붙여 한 번 열면 이 탭(sessionStorage)이 닫힐 때까지 유지되고,
 * ?stage=0으로 끈다. 일반 방문자 동작에는 영향이 없다 - 켠 사람의 화면에서만:
 *  - 글자·여백을 12.5% 키운다(송출 화면 가독성).
 *  - 마우스를 2.5초 움직이지 않으면 커서를 숨긴다.
 *  - /surprise 진입 시 "소리를 켜고 시작" 화면을 먼저 보여준다(클릭으로 BGM·영상 소리 재생 허용을 확보).
 *  - /surprise에서 스페이스로 자동 스크롤을 멈추거나 다시 진행한다.
 * 사전 공개(contribute) 화면에서는 쓰지 않는다 - 호출하는 쪽에서 확인한다.
 */
const STAGE_STORAGE_KEY = "wony-stage-mode";

export function readStageMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const param = new URLSearchParams(window.location.search).get("stage");
    if (param === "1") window.sessionStorage.setItem(STAGE_STORAGE_KEY, "1");
    if (param === "0") window.sessionStorage.removeItem(STAGE_STORAGE_KEY);
    return window.sessionStorage.getItem(STAGE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
