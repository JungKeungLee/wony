import type { Metadata } from "next";
import Navigation from "@/components/layout/Navigation";
import AdminLoginPanel from "@/components/admin/AdminLoginPanel";

export const metadata: Metadata = {
  title: "관리자 | WONY",
  robots: { index: false, follow: false },
};

/**
 * 관리자 로그인. 아카이브·타임라인 관리 버튼으로 저장하려면 여기서 관리자 키로 로그인해야 한다
 * (서버가 HttpOnly 서명 쿠키를 발급하고, 관리자 API는 그 쿠키로만 권한을 판단한다).
 */
export default function AdminPage() {
  return (
    <>
      <Navigation />
      <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center gap-8 px-6 py-28">
        <h1 className="font-serif-kr text-xl text-text">관리자</h1>
        <AdminLoginPanel />
      </main>
    </>
  );
}
