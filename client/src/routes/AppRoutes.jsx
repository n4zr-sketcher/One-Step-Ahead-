import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Workspace } from "../components/Workspace.jsx";
import { RequireAuth, RequireGuest } from "./guards.jsx";
import { fetchMe } from "../app/store.js";
import { roles } from "./catalogue.js";

const RoleWorkspace = lazy(() => import("../layouts/RoleWorkspace.jsx"));
const LoginPage = lazy(() => import("../features/LoginPage.jsx"));
const ForgotPasswordPage = lazy(
  () => import("../features/ForgotPasswordPage.jsx"),
);
const ResetPasswordPage = lazy(
  () => import("../features/ResetPasswordPage.jsx"),
);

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
function AuthenticatedWorkspace() {
  const user = useSelector((state) => state.auth.user);
  const { section } = useParams();
  if (!user) return null;
  return (
    <Suspense
      fallback={
        <main className="page-content" role="status">
          Loading workspace…
        </main>
      }
    >
      <RoleWorkspace
        key={user.role}
        role={user.role}
        section={section || "overview"}
        authenticated
      />
    </Suspense>
  );
}
function Home() {
  const user = useSelector((state) => state.auth.user);
  useEffect(() => {
    document.title = "School workspace | One Step Ahead";
  }, []);
  if (user) return <AuthenticatedWorkspace />;
  return <Workspace />;
}

function Loading() {
  return (
    <main className="page-content" role="status">
      Loading…
    </main>
  );
}

export function AppRoutes() {
  const dispatch = useDispatch();
  const authStatus = useSelector((state) => state.auth.status);

  // On mount, try to restore the session from cookies
  useEffect(() => {
    if (authStatus === "idle") {
      dispatch(fetchMe());
    }
  }, [dispatch, authStatus]);

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route
        path="/login"
        element={
          <Suspense fallback={<Loading />}>
            <RequireGuest>
              <LoginPage />
            </RequireGuest>
          </Suspense>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <Suspense fallback={<Loading />}>
            <ForgotPasswordPage />
          </Suspense>
        }
      />
      <Route
        path="/reset-password"
        element={
          <Suspense fallback={<Loading />}>
            <ResetPasswordPage />
          </Suspense>
        }
      />
      <Route
        path="/workspace/:section"
        element={
          <RequireAuth>
            <Suspense fallback={<Loading />}>
              <AuthenticatedWorkspace />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route path="/preview/:role/:section" element={<Preview />} />
      <Route path="*" element={<MissingPage />} />
    </Routes>
  );
}
