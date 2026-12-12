import { useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import Ribbons from "./components/ui/Ribbons";
import Landing from "./pages/Landing";
import ComingSoon from "./pages/ComingSoon";
import TabBar from "./components/layout/TabBar";
import About from "./pages/About";
import Technology from "./pages/Technology";

const Page = ({ children }) => (
  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
    {children}
  </motion.div>
);

const upcoming = ["faq", "history", "analyze", "result", "signin", "signup"];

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
            {upcoming.map((p) => (
              <Route key={p} path={`/${p}`} element={<Page><ComingSoon name={p} /></Page>} />
            ))}
          </Routes>
        </AnimatePresence>
      </main>
      <Footer />
      <TabBar />
    </>
  );
}