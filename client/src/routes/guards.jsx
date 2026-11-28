import { useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";

export function RequireAuth({ children }) {
  const { user, status } = useSelector((state) => state.auth);
  const location = useLocation();

  if (status === "loading" || status === "idle") {
    return (
      <main className="page-content" role="status">
        Loading…
      </main>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return children;
}

export function RequireGuest({ children }) {
  const user = useSelector((state) => state.auth.user);
  if (user) {
    return <Navigate to="/" replace />;
  }
  return children;
}
