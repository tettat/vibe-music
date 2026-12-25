import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { oxTelemetry } from "./telemetry/oxTelemetry";
import "./app/App.css";
import "./app/NativeMobile.css";

oxTelemetry.init();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
