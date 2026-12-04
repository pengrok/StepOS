import type { ButtonHTMLAttributes } from "react";

export const ALG_NAME: Record<string, string> = {
  FCFS: "FCFS",
  SJF: "SJF (비선점)",
  SRTF: "SRTF (선점 SJF)",
  HRN: "HRN",
  RR: "라운드 로빈",
  PRIORITY: "우선순위",
  FIFO: "FIFO",
  LRU: "LRU",
  OPT: "OPT (최적)",
};

export const fmtNum = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

export function Btn({ primary, className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={`border-2 border-ink px-4 py-2 font-medium disabled:opacity-35 ${
        primary ? "bg-ink text-paper hover:bg-ink/90" : "bg-surface hover:bg-marker/60"
      } ${className}`}
    />
  );
}
