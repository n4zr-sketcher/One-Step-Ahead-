import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/dm-sans";
import { createStore } from "./app/store.js";
import { AppearanceProvider } from "./theme/Appearance.jsx";
import { AppRoutes } from "./routes/AppRoutes.jsx";
import "./theme/base.css";

createRoot(document.getElementById("root")).render(
  <Provider store={createStore()}>
    <AppearanceProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppearanceProvider>
  </Provider>,
);
