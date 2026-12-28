import type { Metadata } from "next";
import OperatorRedeem from "@/components/admin/OperatorRedeem";

export const metadata: Metadata = {
  title: "운영자 | WONY",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * 운영자 전용 링크(/operator#t=토큰) 교환 화면. 토큰은 # 뒤에 있어 서버로 가는 주소에 실리지 않고,
 * 이 화면이 본문으로 /api/admin/operator-redeem 에 보낸 뒤 바로 주소에서 지운다.
 */
export default function OperatorPage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-6 px-6 py-28 text-center">
      <span className="font-display text-xs tracking-[0.5em] text-star">WONY 2026</span>
      <OperatorRedeem />
    </main>
  );
}
