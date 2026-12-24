import { Toaster } from "react-hot-toast";

import Footer from "../sharedComponents/Footer";
import Navbar from "../sharedComponents/Navbar";
import AuthContext from "../context/AuthContext";
import { NavbarProvider } from "../context/NavContext";
import NotificationContextProvider from "../context/NotificationContext";
import PublicAssistantWidget from "../sharedComponents/publicAssistant/PublicAssistantWidget";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthContext>
      <NavbarProvider>
        <NotificationContextProvider>
          <main>
            <Navbar />
            {children}
            <Footer />
            <Toaster />
            <PublicAssistantWidget />
          </main>
        </NotificationContextProvider>
      </NavbarProvider>
    </AuthContext>
  );
}
