import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ScreeningRoom from "./screening/ScreeningRoom.jsx";

const LegacyRoom = lazy(() => import("./LegacyRoom.jsx"));

export default function App({ sampleOnly = false, authClient, exportClient, liveCallConfig }) {
  return <Routes>
    <Route path="/screening/*" element={<ScreeningRoom authClient={authClient} exportClient={exportClient} liveCallConfig={liveCallConfig} />} />
    {sampleOnly ? <Route path="*" element={<Navigate to="/screening" replace />} /> : <Route path="/" element={<Suspense fallback={<p>Opening VideoMeet…</p>}><LegacyRoom /></Suspense>} />}
  </Routes>;
}
