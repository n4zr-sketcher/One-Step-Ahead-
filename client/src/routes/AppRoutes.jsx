import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes, useParams } from "react-router-dom";
import { Workspace } from "../components/Workspace.jsx";
import { roles } from "./catalogue.js";
const RoleWorkspace = lazy(() => import("../layouts/RoleWorkspace.jsx"));
function MissingPage() {
  return (
    <main className="page-content">
      <h1>Page unavailable</h1>
      <Link to="/">Return to the school workspace</Link>
    </main>
  );
}
function Preview() {
  const { role, section } = useParams();
  return Object.hasOwn(roles, role) ? (
    <Suspense
      fallback={
        <main className="page-content" role="status">
          Loading workspace…
        </main>
      }
    >
      <RoleWorkspace key={role} role={role} section={section} />
    </Suspense>
  ) : (
    <MissingPage />
  );
}
function Home() {
  useEffect(() => {
    document.title = "School workspace | One Step Ahead";
  }, []);
  return <Workspace />;
}
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/preview/:role/:section" element={<Preview />} />
      <Route path="*" element={<MissingPage />} />
    </Routes>
  );
}
