import { createRoot } from "react-dom/client";
import App from "./App";
import { tr } from "./localization";
import "./styles.css";
import "./pages/Home/styles.css";
import "./pages/Resources/styles.css";
import "./tricks/PdfPrinter/styles.css";
import "./tricks/CardPrinter/styles.css";
import "./tricks/BoardGenerator/styles.css";
import "./components/PdfPreview/pdf-preview.css";
import "./components/PdfPreview/pdf-preview.tsx";

window.tr = tr;
const container = document.getElementById("app");
if (!container) throw new Error("App container is missing");
createRoot(container).render(<App />);
