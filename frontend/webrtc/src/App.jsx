import { Navigate, Route, Routes } from "react-router-dom";
import ScreeningRoom from "./screening/ScreeningRoom.jsx";

export default function App({ productMode = false, authClient, exportClient, liveCallConfig, portfolio }) {
  return <Routes>
    <Route path="/screening/*" element={<ScreeningRoom productMode={productMode} authClient={authClient} exportClient={exportClient} liveCallConfig={liveCallConfig} portfolio={portfolio} />} />
    <Route path="*" element={<Navigate to="/screening" replace />} />
  </Routes>;
}
