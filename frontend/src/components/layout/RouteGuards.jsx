import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

export function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="boot" aria-busy="true" />;
  return user ? children : <Navigate to="/signin" replace state={{ from: loc.pathname }} />;
}

export function GuestOnly({ children }) {
  const { user, ready } = useAuth();
  const from = useLocation().state?.from;
  if (!ready) return <div className="boot" aria-busy="true" />;
  return user ? <Navigate to={from || "/analyze"} replace /> : children;
}