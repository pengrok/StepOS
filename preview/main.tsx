import { useState } from "react";
import { createRoot } from "react-dom/client";
import InputPage from "@/app/page";
import Simulator from "@/app/simulate/Simulator";
import { ProblemSpecSchema, type ProblemSpec } from "@/lib/schema";
import type { SimulateMode } from "@/lib/samples";
import { setNavigate } from "./shims/navigation";

// 앱의 두 화면을 한 페이지 안에서 상태로 전환한다 (주소 이동 없음)
function App() {
  const [view, setView] = useState<{ spec: ProblemSpec; mode: SimulateMode; key: string } | null>(null);
  setNavigate((url) => {
    const u = new URL(url, "https://stepos.local");
    const raw = u.searchParams.get("spec");
    const parsed = u.pathname === "/simulate" && raw ? ProblemSpecSchema.safeParse(JSON.parse(raw)) : null;
    const mode = u.searchParams.get("mode") === "check" ? "check" : "view";
    setView(parsed?.success ? { spec: parsed.data, mode, key: url } : null);
    window.scrollTo(0, 0);
  });
  return view ? <Simulator key={view.key} spec={view.spec} mode={view.mode} /> : <InputPage />;
}

createRoot(document.getElementById("root")!).render(<App />);
