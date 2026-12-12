import { StartPage } from "./components/StartPage";
import { TopBar } from "./components/TopBar";

export function App() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <TopBar />
      <StartPage />
    </div>
  );
}
