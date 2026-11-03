import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import App from "./App";
import "./styles.css";
import "./release.css";
import { I18nProvider } from "./i18n";
import { ProductProvider } from "./product";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider><ProductProvider><App /></ProductProvider></I18nProvider>
  </React.StrictMode>,
);
