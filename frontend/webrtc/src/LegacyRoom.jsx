import { Lobby } from "./pages/Lobby.jsx";
import { Navbar } from "./components/Navbar.jsx";
import { SocketProvider } from "./context/SocketContext.jsx";

export default function LegacyRoom() {
  return <SocketProvider><main className="font-sans bg-zinc-800"><Navbar /><Lobby /></main></SocketProvider>;
}
