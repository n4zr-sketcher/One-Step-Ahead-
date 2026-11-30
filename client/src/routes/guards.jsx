import { useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import { PageLoader } from "../components/Loading.jsx";

export function RequireAuth({ children }) {
  const { user, status } = useSelector((state) => state.auth);
  const location = useLocation();

  if (status === "loading" || status === "idle") {
    return <PageLoader />;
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
