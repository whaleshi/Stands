import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import App from "./app/App";
import "./styles/global.css";
import "./styles/overrides.css";
import { I18nProvider } from "./providers/I18nProvider";
import { ProductProvider } from "./providers/ProductProvider";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider><ProductProvider><App /></ProductProvider></I18nProvider>
  </React.StrictMode>,
);
