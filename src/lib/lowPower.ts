/**
 * 저사양·저대역 판단. 브라우저가 알려주는 값만 쓰고(지원하지 않으면 보통 기기로 본다),
 * 연출의 양(입자 수·해상도)을 줄이는 데만 쓴다 - 연출 자체를 빼거나 흐름을 바꾸지 않는다.
 */
type NavigatorWithHints = Navigator & {
  connection?: { saveData?: boolean; effectiveType?: string };
  deviceMemory?: number;
};

/** 데이터 절약 모드이거나 회선이 3G 이하로 보고되는 경우. */
export function isConstrainedNetwork(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as NavigatorWithHints).connection;
  if (!connection) return false;
  return connection.saveData === true || ["slow-2g", "2g", "3g"].includes(connection.effectiveType ?? "");
}

/** 코어·메모리가 적은 기기이거나 회선이 느린 경우. */
export function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as NavigatorWithHints;
  const fewCores = typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2;
  const lowMemory = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;
  return fewCores || lowMemory || isConstrainedNetwork();
}
