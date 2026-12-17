import { Navigate, Route, Routes } from "react-router-dom";
import ScreeningRoom from "./screening/ScreeningRoom.jsx";

export default function App({ productMode = false, authClient, meetingAi, exportClient, liveCallConfig, portfolio, signupEnabled, accountDeletionEnabled }) {
  return <Routes>
    <Route path="/screening/*" element={<ScreeningRoom productMode={productMode} authClient={authClient} meetingAi={meetingAi} exportClient={exportClient} liveCallConfig={liveCallConfig} portfolio={portfolio} signupEnabled={signupEnabled} accountDeletionEnabled={accountDeletionEnabled} />} />
    <Route path="*" element={<Navigate to="/screening" replace />} />
  </Routes>;
}
