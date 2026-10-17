import React from 'react';

/** Wraps .toolbar / .toolbar-left / .toolbar-right from globals.css — the row above a data table. */
export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="toolbar">{children}</div>;
}

export function ToolbarLeft({ children }: { children: React.ReactNode }) {
  return <div className="toolbar-left">{children}</div>;
}

export function ToolbarRight({ children }: { children: React.ReactNode }) {
  return <div className="toolbar-right">{children}</div>;
}
