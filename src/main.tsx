import {QueryClientProvider} from '@tanstack/react-query';
import {queryClient} from './lib/query-client';
import React from "react";
import { useHypePrice } from "./hooks/useHypePrice";
function GlobalPrice() { useHypePrice(true); return null; }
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
import { installPageZoomLock } from "./lib/page-zoom";
const removePageZoomLock = installPageZoomLock();
if (import.meta.hot) import.meta.hot.dispose(removePageZoomLock);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}><I18nProvider><GlobalPrice/><ProductProvider><ExternalTradingProvider adapter={externalAdapter}><App /></ExternalTradingProvider></ProductProvider></I18nProvider></QueryClientProvider>
  </React.StrictMode>,
);
