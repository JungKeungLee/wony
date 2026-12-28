"use client";

import { useEffect, useState } from "react";
import { callApi } from "@/lib/apiClient";
import { toErrorMessage } from "@/lib/letters";

/** 주소의 #t=토큰을 읽어 바로 주소에서 지우고, 서버에 한 번 교환한 뒤 홈으로 보낸다. 토큰은 저장하지 않는다. */
export default function OperatorRedeem() {
  const [message, setMessage] = useState("운영자 링크를 확인하는 중...");

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
    window.history.replaceState(null, "", window.location.pathname);
    (token ? callApi("/api/admin/operator-redeem", { token }) : Promise.reject(new Error("운영자 링크가 올바르지 않습니다.")))
      .then(() => {
        setMessage("확인되었습니다. 이동합니다...");
        window.location.replace("/");
      })
      .catch((err) => setMessage(toErrorMessage(err)));
  }, []);

  return <p className="break-keep font-serif-kr text-sm text-text-soft">{message}</p>;
}
