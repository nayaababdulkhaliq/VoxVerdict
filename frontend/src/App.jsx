import { useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import TabBar from "./components/layout/TabBar";
import { RequireAuth, GuestOnly } from "./components/layout/RouteGuards";
import Ribbons from "./components/ui/Ribbons";
import Landing from "./pages/Landing";
import About from "./pages/About";
import Technology from "./pages/Technology";
import Faq from "./pages/Faq";
import Privacy from "./pages/Privacy";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import Analyze from "./pages/Analyze";
import Result from "./pages/Result";
import HistoryPage from "./pages/History";

const Page = ({ children }) => (
  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
    {children}
  </motion.div>
);


export default function App() {
  const location = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  return (
    <>
      <Ribbons />
      <Navbar />
      <main id="main">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Page><Landing /></Page>} />
            <Route path="/about" element={<Page><About /></Page>} />
            <Route path="/technology" element={<Page><Technology /></Page>} />
            <Route path="/faq" element={<Page><Faq /></Page>} />
            <Route path="/privacy" element={<Page><Privacy /></Page>} />
            <Route path="/signin" element={<Page><GuestOnly><Auth mode="in" /></GuestOnly></Page>} />
            <Route path="/signup" element={<Page><GuestOnly><Auth mode="up" /></GuestOnly></Page>} />
            <Route path="/analyze" element={<Page><Analyze /></Page>} />
            <Route path="/result" element={<Page><Result /></Page>} />   
            <Route path="/history" element={<Page><RequireAuth><HistoryPage /></RequireAuth></Page>} />
            <Route path="*" element={<Page><NotFound /></Page>} />
          </Routes>
        </AnimatePresence>
      </main>
      <Footer />
      <TabBar />
    </>
  );
}