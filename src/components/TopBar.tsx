"use client";

import React from "react";

export default function TopBar({
  title,
  sub,
  backLabel,
  onBack,
  children,
}: {
  title: string;
  sub?: string;
  backLabel?: string;
  onBack?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <header className="topbar">
      <div className="topbar__left">
        {onBack && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onBack}>
            ← {backLabel ?? "Back"}
          </button>
        )}
        <div>
          <div className="topbar__title">{title}</div>
          {sub && <div className="topbar__sub">{sub}</div>}
        </div>
      </div>
      {children && <div className="btn-row">{children}</div>}
    </header>
  );
}
