"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  unstable_retry?: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalErrorBoundary]", error);
  }, [error]);

  const handleRetry = () => {
    if (unstable_retry) {
      unstable_retry();
    } else {
      reset();
    }
  };

  return (
    <html lang="ko">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
          backgroundColor: "#f8fafc",
          color: "#1e293b",
        }}
      >
        <div
          style={{
            maxWidth: "460px",
            width: "100%",
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            backgroundColor: "#ffffff",
            padding: "32px",
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: "20px", fontWeight: 700, margin: "0 0 12px" }}>
            화면을 불러오는 중 문제가 발생했습니다
          </h1>
          <p style={{ fontSize: "14px", lineHeight: 1.6, color: "#475569", margin: "0 0 24px" }}>
            일시적인 오류일 수 있습니다. 아래 버튼을 눌러 다시 시도해 주세요.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            style={{
              height: "44px",
              padding: "0 20px",
              borderRadius: "8px",
              border: "none",
              backgroundColor: "#17748c",
              color: "#ffffff",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            다시 불러오기
          </button>
        </div>
      </body>
    </html>
  );
}
