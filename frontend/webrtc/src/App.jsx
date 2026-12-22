import { Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./design/theme.jsx";
import ScreeningRoom from "./screening/ScreeningRoom.jsx";

export default function App({ productMode = false, authClient, exportClient, liveCallConfig, portfolio, signupEnabled, accountDeletionEnabled, accountsStatus, onRetryAccounts }) {
  return <ThemeProvider><Routes>
    <Route path="/screening/*" element={<ScreeningRoom productMode={productMode} authClient={authClient} exportClient={exportClient} liveCallConfig={liveCallConfig} portfolio={portfolio} signupEnabled={signupEnabled} accountDeletionEnabled={accountDeletionEnabled} accountsStatus={accountsStatus} onRetryAccounts={onRetryAccounts} />} />
    <Route path="*" element={<Navigate to="/screening" replace />} />
  </Routes></ThemeProvider>;
}
