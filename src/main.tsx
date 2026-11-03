import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import App from "./app/App";
import "./styles/global.css";
import "./styles/overrides.css";
import { I18nProvider } from "./providers/I18nProvider";
import { ProductProvider } from "./providers/ProductProvider";
import { ExternalTradingProvider } from "./providers/ExternalTradingProvider";
import { externalAdapter } from "./lib/external-adapter";
import "./styles/markets.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider><ProductProvider><ExternalTradingProvider adapter={externalAdapter}><App /></ExternalTradingProvider></ProductProvider></I18nProvider>
  </React.StrictMode>,
);
