"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

/**
 * Cloudflare Turnstile(무료, Managed 모드) 확인 위젯.
 * - 스크립트는 이 위젯이 화면에 나올 때만 한 번 불러온다(explicit render).
 * - 토큰은 한 번만 쓸 수 있으므로, 제출 후(성공·실패 모두) 부모가 reset()을 불러 새 토큰을 받는다.
 * - 만료·오류 시 onToken(null)로 알려 제출 버튼을 막는다.
 */

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("turnstile"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export type TurnstileAction = "letter" | "fan-art" | "video";

export interface TurnstileHandle {
  reset: () => void;
}

interface TurnstileWidgetProps {
  action: TurnstileAction;
  onToken: (token: string | null) => void;
  className?: string;
}

export const TurnstileWidget = forwardRef<TurnstileHandle, TurnstileWidgetProps>(function TurnstileWidget(
  { action, onToken, className },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useImperativeHandle(ref, () => ({
    reset: () => {
      onTokenRef.current(null);
      if (widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current);
    },
  }));

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: SITE_KEY,
          action,
          theme: "dark",
          // flexible은 최소 300px - 그보다 좁은 화면(320px 휴대폰 등)에서는 화면 밖으로 밀려나므로 작은(compact) 모양을 쓴다.
          size: containerRef.current.clientWidth < 300 ? "compact" : "flexible",
          language: "ko",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "timeout-callback": () => onTokenRef.current(null),
          "error-callback": () => {
            onTokenRef.current(null);
            return false; // 위젯이 스스로 다시 시도하게 둔다
          },
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, [action]);

  if (!SITE_KEY) {
    return <p className={className ?? "text-xs text-red-400"}>보안 확인을 불러올 수 없어요. 잠시 후 다시 시도해주세요.</p>;
  }
  return <div ref={containerRef} className={className} />;
});
