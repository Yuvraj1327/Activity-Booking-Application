import { Outlet } from "react-router";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";
import { ScrollToHash } from "./ScrollToHash";

/** Shared shell for every page: skip link, navbar, page content, footer. */
export function Layout() {
  return (
    <>
      <ScrollToHash />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-primary focus:shadow-lg"
      >
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
      <Footer />
    </>
  );
}
